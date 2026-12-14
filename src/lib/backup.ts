// Backups and exports. A JSON backup holds everything and can be restored;
// the CSV files are for spreadsheets and cannot be imported back.
import { range, today } from './dates'
import { firstDay, habitKey, habitsFor, paceSecPerKm } from './logic'
import { migrate } from './store'
import type { AppData, HabitLog } from './types'

// --------------------------------------------------------------- downloads

function download(fileName: string, text: string, type: string) {
  const blob = new Blob([text], { type })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

const LAST_BACKUP_KEY = 'stride-last-backup'

// When a JSON backup was last downloaded on this device (null if never).
export function lastBackupDate(): string | null {
  try {
    return localStorage.getItem(LAST_BACKUP_KEY)
  } catch {
    return null
  }
}

export function backupJSON(data: AppData): string {
  return JSON.stringify(data, null, 2)
}

export function exportJSON(data: AppData): void {
  download(`stride-backup-${today()}.json`, backupJSON(data), 'application/json')
  try {
    localStorage.setItem(LAST_BACKUP_KEY, today())
  } catch {
    /* private mode: nothing to remember */
  }
}

// --------------------------------------------------------------------- CSV

export type Cell = string | number | boolean | null | undefined

// RFC 4180: quote a cell when it holds a comma, quote or line break (or
// leading/trailing spaces a spreadsheet would trim), doubling inner quotes.
export function csvCell(v: Cell): string {
  if (v == null) return ''
  if (typeof v === 'boolean') return v ? 'true' : 'false'
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : ''
  return /[",\r\n]|^\s|\s$/.test(v) ? `"${v.replace(/"/g, '""')}"` : v
}

export function toCSV(header: string[], rows: Cell[][]): string {
  return [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n'
}

const round = (n: number, digits: number) => {
  const f = 10 ** digits
  return Math.round(n * f) / f
}

// One row per habit per day it was scheduled (done or not, including habits
// that complete themselves from water, runs or the journal), plus any other
// saved record such as a note on an unscheduled day.
export function habitHistoryRows(data: AppData, now = today()): Cell[][] {
  const names = new Map(data.habits.map((h) => [h.id, h.name]))
  const order = new Map(data.habits.map((h) => [h.id, h.order]))
  const logsByDate = new Map<string, HabitLog[]>()
  let last = now
  for (const log of Object.values(data.habitLogs)) {
    logsByDate.set(log.date, [...(logsByDate.get(log.date) ?? []), log])
    if (log.date > last) last = log.date
  }
  const rows: Cell[][] = []
  for (const d of range(firstDay(data), last)) {
    const seen = new Set<string>()
    if (d <= now) {
      for (const x of habitsFor(data, d)) {
        seen.add(x.habit.id)
        rows.push([d, x.habit.name, x.done, x.value, data.habitLogs[habitKey(x.habit.id, d)]?.note ?? ''])
      }
    }
    const extra = (logsByDate.get(d) ?? []).filter((l) => !seen.has(l.habitId) && (l.done || l.value > 0 || l.note.trim()))
    extra.sort((a, b) => (order.get(a.habitId) ?? 0) - (order.get(b.habitId) ?? 0))
    for (const l of extra) rows.push([d, names.get(l.habitId) ?? l.habitId, l.done, l.value, l.note])
  }
  return rows
}

const byDate = <T extends { date: string }>(list: T[]) => [...list].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))

export function workoutSetRows(data: AppData): Cell[][] {
  const rows: Cell[][] = []
  for (const w of byDate(Object.values(data.workouts))) {
    for (const e of w.exercises) {
      e.sets.forEach((s, i) => rows.push([w.date, w.title, e.name, i + 1, s.reps, s.weightKg, s.done]))
    }
  }
  return rows
}

export function hyroxRoundRows(data: AppData): Cell[][] {
  const rows: Cell[][] = []
  for (const w of byDate(Object.values(data.workouts))) {
    for (const r of w.rounds) {
      for (const item of r.items) rows.push([w.date, r.index, item.name, item.done, r.durationS, r.restS])
    }
  }
  return rows
}

export function runRows(data: AppData): Cell[][] {
  return byDate(data.runs).map((r) => {
    const p = paceSecPerKm(r)
    return [r.date, r.type, round(r.distanceKm, 3), r.durationS, p == null ? null : Math.round(p), r.notes]
  })
}

export function journalRows(data: AppData): Cell[][] {
  return byDate(Object.values(data.journal)).map((j) => [j.date, j.mood, j.day, j.accomplished, j.workout, j.energy, j.improve, j.notes])
}

export interface CsvExport {
  id: 'habits' | 'sets' | 'hyrox' | 'runs' | 'journal'
  label: string
  description: string
  file: string
  header: string[]
  rows: (data: AppData) => Cell[][]
  // Quick count for the Settings list (no need to build every row).
  count: (data: AppData) => number
}

export const CSV_EXPORTS: CsvExport[] = [
  {
    id: 'habits',
    label: 'Habit history',
    description: 'Every scheduled habit by day, done or not, with notes.',
    file: 'habit-history',
    header: ['date', 'habit', 'done', 'value', 'note'],
    rows: (d) => habitHistoryRows(d),
    count: (d) => d.habits.length,
  },
  {
    id: 'sets',
    label: 'Workout sets',
    description: 'Each set of each gym exercise: reps, weight and whether it was done.',
    file: 'workout-sets',
    header: ['date', 'session', 'exercise', 'set', 'reps', 'weight_kg', 'done'],
    rows: workoutSetRows,
    count: (d) => Object.values(d.workouts).filter((w) => w.exercises.length > 0).length,
  },
  {
    id: 'hyrox',
    label: 'HYROX rounds',
    description: 'Each station of each round, with round time and rest.',
    file: 'hyrox-rounds',
    header: ['date', 'round', 'station', 'done', 'duration_s', 'rest_s'],
    rows: hyroxRoundRows,
    count: (d) => Object.values(d.workouts).filter((w) => w.rounds.length > 0).length,
  },
  {
    id: 'runs',
    label: 'Runs',
    description: 'Date, type, distance, time, pace and notes.',
    file: 'runs',
    header: ['date', 'type', 'distance_km', 'duration_s', 'pace_s_per_km', 'notes'],
    rows: runRows,
    count: (d) => d.runs.length,
  },
  {
    id: 'journal',
    label: 'Journal',
    description: 'Mood, the five answers and notes for each day.',
    file: 'journal',
    header: ['date', 'mood', 'how_was_my_day', 'what_i_accomplished', 'how_was_my_workout', 'how_was_my_energy', 'what_to_improve', 'notes'],
    rows: journalRows,
    count: (d) => Object.keys(d.journal).length,
  },
]

// Downloads one CSV file and returns how many rows it holds. The leading
// byte-order mark makes Excel read the file as UTF-8.
export function exportCSV(id: CsvExport['id'], data: AppData): number {
  const spec = CSV_EXPORTS.find((x) => x.id === id)
  if (!spec) return 0
  const rows = spec.rows(data)
  download(`stride-${spec.file}-${today()}.csv`, '﻿' + toCSV(spec.header, rows), 'text/csv;charset=utf-8')
  return rows.length
}

export const exportHabitHistoryCSV = (data: AppData) => exportCSV('habits', data)
export const exportWorkoutSetsCSV = (data: AppData) => exportCSV('sets', data)
export const exportHyroxRoundsCSV = (data: AppData) => exportCSV('hyrox', data)
export const exportRunsCSV = (data: AppData) => exportCSV('runs', data)
export const exportJournalCSV = (data: AppData) => exportCSV('journal', data)

// ------------------------------------------------------------------ import

const MAX_BACKUP_BYTES = 50 * 1024 * 1024

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const isDate = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)

function damaged(what: string): never {
  throw new Error(`This backup looks damaged: ${what}. Nothing was changed.`)
}

// Checks that parsed JSON is a backup from this app, then fills in anything
// an older backup lacks. Throws an Error with a message fit for the screen.
export function validateBackup(raw: unknown): AppData {
  const notOurs = 'This file is not a Stride backup. Choose a file named like stride-backup-2026-12-14.json.'
  if (!isObj(raw)) throw new Error(notOurs)
  if (raw.version !== 1) {
    if (typeof raw.version === 'number' && raw.version > 1) throw new Error('This backup was made by a newer version of the app. Update the app, then try again.')
    throw new Error(notOurs)
  }
  if (!isObj(raw.settings) || !Array.isArray(raw.habits) || !isObj(raw.habitLogs)) throw new Error(notOurs)

  for (const key of ['templates', 'week', 'runs', 'reminders'] as const) if (!Array.isArray(raw[key])) damaged(`the ${key} list is missing`)
  for (const key of ['workouts', 'days', 'journal'] as const) if (!isObj(raw[key])) damaged(`the ${key} records are missing`)
  for (const key of ['achievements', 'reminderFired'] as const) if (raw[key] !== undefined && !isObj(raw[key])) damaged(`the ${key} records are unreadable`)

  if (!(raw.habits as unknown[]).every((h) => isObj(h) && typeof h.id === 'string' && typeof h.name === 'string' && isObj(h.schedule))) damaged('a habit is unreadable')
  if (!Object.values(raw.habitLogs).every((l) => isObj(l) && typeof l.habitId === 'string' && isDate(l.date))) damaged('a habit record is unreadable')
  if (!(raw.templates as unknown[]).every((t) => isObj(t) && typeof t.id === 'string' && Array.isArray(t.exercises))) damaged('a session template is unreadable')
  if (!(raw.week as unknown[]).every((d) => isObj(d) && Array.isArray(d.sessionIds))) damaged('the weekly schedule is unreadable')
  if (!Object.values(raw.workouts as Obj).every((w) => isObj(w) && isDate(w.date) && typeof w.templateId === 'string' && Array.isArray(w.exercises) && Array.isArray(w.rounds))) damaged('a workout is unreadable')
  if (!(raw.runs as unknown[]).every((r) => isObj(r) && typeof r.id === 'string' && isDate(r.date) && typeof r.distanceKm === 'number' && Array.isArray(r.intervals))) damaged('a run is unreadable')
  if (!Object.values(raw.days as Obj).every((d) => isObj(d) && isDate(d.date))) damaged('a water or sleep record is unreadable')
  if (!Object.values(raw.journal as Obj).every((j) => isObj(j) && isDate(j.date))) damaged('a journal entry is unreadable')
  if (!(raw.reminders as unknown[]).every((r) => isObj(r) && typeof r.id === 'string' && typeof r.time === 'string' && Array.isArray(r.days))) damaged('a reminder is unreadable')

  return migrate(raw)
}

export function parseBackup(text: string): AppData {
  let raw: unknown
  try {
    raw = JSON.parse(text.replace(/^﻿/, ''))
  } catch {
    throw new Error('This file is not a Stride backup: it is not valid JSON.')
  }
  return validateBackup(raw)
}

export async function importJSON(file: File): Promise<AppData> {
  if (file.size > MAX_BACKUP_BYTES) throw new Error('This file is too large to be a Stride backup.')
  let text: string
  try {
    text = await file.text()
  } catch {
    throw new Error('The file could not be read. Try choosing it again.')
  }
  return parseBackup(text)
}
