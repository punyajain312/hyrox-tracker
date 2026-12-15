// The app's single store. Data lives in IndexedDB on this device (with a
// localStorage fallback), is loaded once at start, and every change is saved
// a moment later. Each change replaces the data object, so React re-renders
// and the cached calculations in logic.ts start fresh.
import { useSyncExternalStore } from 'react'
import { today } from './dates'
import { defaultData, upgradePlan } from './defaults'
import { trainingWronglyHidden, habitKey, lastPerformance, lastRoundWeight, newlyEarned, workoutKey, ACHIEVEMENTS } from './logic'
import type {
  AppData,
  DayPlan,
  Habit,
  HabitLog,
  ISODate,
  JournalEntry,
  Onboarding,
  Reminder,
  RunLog,
  SessionTemplate,
  Settings,
  WorkoutLog,
} from './types'
import { addTemplates, cleanStart, isUntouched } from './habitTemplates'
import { report } from './telemetry'

// ------------------------------------------------------------------ storage

const DB_NAME = 'stride'
const STORE = 'kv'
const KEY = 'data'
const LS_KEY = 'stride-data'

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB is not available'))
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function idbGet(key = KEY): Promise<unknown> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(key)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function idbSet(value: unknown, key = KEY): Promise<void> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).put(value, key)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}

// Fill in anything a saved file from an older version (or an import) lacks.
export function migrate(raw: unknown): AppData {
  const base = defaultData()
  if (!raw || typeof raw !== 'object') return base
  const d = raw as Partial<AppData>
  return upgradePlan({
    ...base,
    ...d,
    version: 1,
    settings: { ...base.settings, ...(d.settings ?? {}) },
    habits: Array.isArray(d.habits) ? d.habits : base.habits,
    templates: Array.isArray(d.templates) ? d.templates : base.templates,
    week: Array.isArray(d.week) && d.week.length === 7 ? d.week : base.week,
    runs: Array.isArray(d.runs) ? d.runs : [],
    reminders: Array.isArray(d.reminders) ? d.reminders : base.reminders,
    habitLogs: d.habitLogs ?? {},
    workouts: d.workouts ?? {},
    days: d.days ?? {},
    journal: d.journal ?? {},
    achievements: d.achievements ?? {},
    reminderFired: d.reminderFired ?? {},
    planVersion: d.planVersion ?? 1,
  })
}

// ------------------------------------------------------------------- state

export type LoadState = { status: 'loading' } | { status: 'ready'; backend: 'indexeddb' | 'localstorage' } | { status: 'error'; message: string }

let data: AppData = defaultData()
let load: LoadState = { status: 'loading' }
let backend: 'indexeddb' | 'localstorage' = 'indexeddb'
let saveError: string | null = null
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

let saveTimer: ReturnType<typeof setTimeout> | null = null
async function persistNow() {
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = null
  try {
    if (backend === 'indexeddb') await idbSet(data)
    else localStorage.setItem(LS_KEY, JSON.stringify(data))
    if (saveError) {
      saveError = null
      emit()
    }
  } catch (e) {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(data))
      backend = 'localstorage'
      saveError = null
    } catch {
      saveError = 'Your changes could not be saved on this device. Export a backup from Settings.'
    }
    emit()
  }
}
function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(persistNow, 250)
}

export async function initStore(): Promise<void> {
  try {
    let raw: unknown
    try {
      raw = await idbGet()
      backend = 'indexeddb'
      if (raw == null) {
        // First run with IndexedDB: pick up a localStorage copy if one exists.
        const ls = localStorage.getItem(LS_KEY)
        if (ls) raw = JSON.parse(ls)
      }
    } catch {
      backend = 'localstorage'
      const ls = localStorage.getItem(LS_KEY)
      raw = ls ? JSON.parse(ls) : null
    }
    data = recordEarned(migrate(raw))
    // A brand-new install opens on the welcome screen.
    if (raw == null) {
      data.settings.onboarding = 'start'
      data.settings.training = false // a habit tracker first; training is opt-in
      report('onboarding_start')
    }
    load = { status: 'ready', backend }
    if (raw == null) scheduleSave()
    navigator.storage?.persist?.().catch(() => undefined)
  } catch (e) {
    load = { status: 'error', message: e instanceof Error ? e.message : String(e) }
  }
  applyTheme(data.settings.theme)
  emit()
  addEventListener('pagehide', () => void persistNow())
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void persistNow()
  })
}

export function getData(): AppData {
  return data
}

// Called after every change to the data (used by the sync engine).
export const subscribeData = subscribe

// Small key-value storage next to the data, for device-only state such as
// the sync cursor. Falls back to localStorage like the data does.
export async function kvGet<T>(key: string): Promise<T | undefined> {
  try {
    return (await idbGet(key)) as T | undefined
  } catch {
    const v = localStorage.getItem('stride-' + key)
    return v ? (JSON.parse(v) as T) : undefined
  }
}
export async function kvSet(key: string, value: unknown): Promise<void> {
  try {
    await idbSet(value, key)
  } catch {
    localStorage.setItem('stride-' + key, JSON.stringify(value))
  }
}

// Apply changes that came from the server: no toasts, and achievements they
// imply are recorded silently.
export function applyRemote(recipe: (draft: AppData) => void): void {
  const next = structuredClone(data)
  recipe(next)
  data = recordEarned(next)
  emit()
  scheduleSave()
}

export function useData(): AppData {
  return useSyncExternalStore(subscribe, () => data)
}

export function useLoadState(): LoadState {
  return useSyncExternalStore(subscribe, () => load)
}

export function useSaveError(): string | null {
  return useSyncExternalStore(subscribe, () => saveError)
}

// The one way to change data: edit a copy, then publish and save it. New
// achievements are recorded (and announced) on every change.
export function update(recipe: (draft: AppData) => void): void {
  const next = structuredClone(data)
  recipe(next)
  const earned = newlyEarned(next)
  for (const id of earned) next.achievements[id] = today()
  data = next
  emit()
  scheduleSave()
  // One toast however many are earned at once, so they never cover the screen.
  if (earned.length === 1) {
    const a = ACHIEVEMENTS.find((x) => x.id === earned[0])
    if (a) toast(`Achievement unlocked: ${a.title}`, 'achievement')
  } else if (earned.length > 1) {
    toast(`${earned.length} achievements unlocked. See them in Analytics.`, 'achievement', 4500)
  }
}

// Record achievements a restored or loaded file already deserves, silently.
function recordEarned(d: AppData): AppData {
  for (const id of newlyEarned(d)) d.achievements[id] = today()
  return d
}

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`)

// ----------------------------------------------------------------- actions

function habitLog(d: AppData, habitId: string, date: ISODate): HabitLog {
  const key = habitKey(habitId, date)
  d.habitLogs[key] ??= { habitId, date, value: 0, done: false, note: '' }
  return d.habitLogs[key]
}

export const actions = {
  // Habits
  setHabitDone(habitId: string, date: ISODate, done: boolean) {
    update((d) => {
      const log = habitLog(d, habitId, date)
      log.done = done
      const h = d.habits.find((x) => x.id === habitId)
      if (h && h.target > 1) log.value = done ? Math.max(log.value, h.target) : Math.min(log.value, h.target - 1)
    })
  },
  setHabitValue(habitId: string, date: ISODate, value: number) {
    update((d) => {
      const log = habitLog(d, habitId, date)
      const h = d.habits.find((x) => x.id === habitId)
      log.value = Math.max(0, value)
      log.done = Boolean(h && log.value >= h.target)
    })
  },
  setHabitNote(habitId: string, date: ISODate, note: string) {
    update((d) => {
      habitLog(d, habitId, date).note = note
    })
  },
  saveHabit(habit: Habit) {
    update((d) => {
      const i = d.habits.findIndex((x) => x.id === habit.id)
      if (i >= 0) d.habits[i] = habit
      else d.habits.push({ ...habit, order: d.habits.length ? Math.max(...d.habits.map((h) => h.order)) + 1 : 0 })
    })
  },
  newHabit(): Habit {
    return {
      id: uid(),
      name: '',
      icon: 'check',
      schedule: { type: 'daily' },
      target: 1,
      unit: '',
      link: 'none',
      note: '',
      archived: false,
      order: 0,
      createdAt: today(),
    }
  },
  archiveHabit(id: string, archived: boolean) {
    update((d) => {
      const h = d.habits.find((x) => x.id === id)
      if (h) h.archived = archived
    })
  },
  // Deletes the habit and its whole history. Archive keeps the history.
  deleteHabit(id: string) {
    update((d) => {
      d.habits = d.habits.filter((h) => h.id !== id)
      for (const k of Object.keys(d.habitLogs)) if (k.startsWith(id + '|')) delete d.habitLogs[k]
    })
  },
  moveHabit(id: string, dir: -1 | 1) {
    update((d) => {
      const list = d.habits.filter((h) => !h.archived).sort((a, b) => a.order - b.order)
      const i = list.findIndex((h) => h.id === id)
      const j = i + dir
      if (i < 0 || j < 0 || j >= list.length) return
      ;[list[i].order, list[j].order] = [list[j].order, list[i].order]
    })
  },

  // Water and sleep
  addWater(date: ISODate, ml: number) {
    update((d) => {
      d.days[date] ??= { date, waterMl: 0, sleepHours: null }
      d.days[date].waterMl = Math.max(0, d.days[date].waterMl + ml)
    })
  },
  setSleep(date: ISODate, hours: number | null) {
    update((d) => {
      d.days[date] ??= { date, waterMl: 0, sleepHours: null }
      d.days[date].sleepHours = hours
    })
  },

  // Workouts. One log per session per day: starting a session that already
  // has a log returns the existing one.
  ensureWorkout(date: ISODate, templateId: string): string {
    const key = workoutKey(date, templateId)
    if (data.workouts[key]) return key
    const t = data.templates.find((x) => x.id === templateId)
    if (!t) return key
    update((d) => {
      d.workouts[key] = {
        id: key,
        date,
        templateId,
        kind: t.kind,
        title: t.title,
        startedAt: null,
        durationMin: null,
        completed: false,
        notes: '',
        exercises:
          t.kind === 'hyrox'
            ? []
            : t.exercises.map((e) => {
                const last = lastPerformance(d, e.id, e.name, date)
                return {
                  exerciseId: e.id,
                  name: e.name,
                  targetSets: e.sets,
                  targetReps: e.reps,
                  repsUnit: e.repsUnit,
                  sets: Array.from({ length: e.sets }, () => ({ reps: e.reps, weightKg: last?.weightKg ?? null, done: false })),
                  done: false,
                  note: '',
                }
              }),
        rounds:
          t.kind === 'hyrox'
            ? Array.from({ length: t.rounds ?? 3 }, (_, i) => ({
                index: i + 1,
                items: t.exercises.map((e) => ({
                  exerciseId: e.id,
                  name: e.name,
                  target: `${e.reps} ${e.repsUnit}`,
                  done: false,
                  // Weighted stations start at the weight used last time.
                  ...(e.weighted ? { weightKg: lastRoundWeight(d, e.id, date) } : {}),
                })),
                durationS: null,
                restS: null,
                done: false,
              }))
            : [],
        updatedAt: Date.now(),
      }
    })
    return key
  },
  updateWorkout(id: string, recipe: (w: WorkoutLog) => void) {
    update((d) => {
      const w = d.workouts[id]
      if (!w) return
      recipe(w)
      w.updatedAt = Date.now()
    })
  },
  deleteWorkout(id: string) {
    update((d) => {
      delete d.workouts[id]
    })
  },

  // Runs
  newRun(date = today()): RunLog {
    return { id: uid(), date, type: 'easy', distanceKm: 0, durationS: 0, intervals: [], notes: '', templateId: null, createdAt: Date.now() }
  },
  saveRun(run: RunLog) {
    update((d) => {
      const i = d.runs.findIndex((r) => r.id === run.id)
      if (i >= 0) d.runs[i] = run
      else d.runs.push(run)
      d.runs.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.createdAt - a.createdAt))
    })
  },
  deleteRun(id: string) {
    update((d) => {
      d.runs = d.runs.filter((r) => r.id !== id)
    })
  },

  // Journal: one entry per day.
  saveJournal(entry: JournalEntry) {
    update((d) => {
      d.journal[entry.date] = { ...entry, updatedAt: Date.now() }
    })
  },
  deleteJournal(date: ISODate) {
    update((d) => {
      delete d.journal[date]
    })
  },
  emptyJournal(date: ISODate): JournalEntry {
    return { date, mood: null, day: '', accomplished: '', workout: '', energy: '', improve: '', notes: '', updatedAt: 0 }
  },

  // Plan
  saveTemplate(t: SessionTemplate) {
    update((d) => {
      const i = d.templates.findIndex((x) => x.id === t.id)
      if (i >= 0) d.templates[i] = t
      else d.templates.push(t)
    })
  },
  deleteTemplate(id: string) {
    update((d) => {
      d.templates = d.templates.filter((t) => t.id !== id)
      for (const day of d.week) day.sessionIds = day.sessionIds.filter((s) => s !== id)
    })
  },
  setDayPlan(plan: DayPlan) {
    update((d) => {
      d.week[plan.weekday] = plan
    })
  },

  // Settings
  updateSettings(patch: Partial<Settings>) {
    update((d) => {
      d.settings = { ...d.settings, ...patch }
    })
    if (patch.theme) applyTheme(patch.theme)
  },
  saveReminder(r: Reminder) {
    update((d) => {
      const i = d.reminders.findIndex((x) => x.id === r.id)
      if (i >= 0) d.reminders[i] = r
      else d.reminders.push(r)
    })
  },
  deleteReminder(id: string) {
    update((d) => {
      d.reminders = d.reminders.filter((r) => r.id !== id)
    })
  },
  markReminderFired(id: string, date: ISODate) {
    update((d) => {
      d.reminderFired[id] = date
    })
  },

  // Backup
  // Habits from templates (onboarding and the Habits page). Returns how many
  // were added; ones that already exist are skipped.
  addHabitTemplates(ids: string[]): number {
    let added = 0
    update((d) => {
      added = addTemplates(d, ids, today(), uid)
    })
    return added
  },
  // Before creating an account: if this device holds only the old built-in
  // habits and nothing logged, start clean so the account begins empty.
  cleanStartIfUntouched() {
    if (isUntouched(data)) update((d) => cleanStart(d))
  },
  // Workouts and running hidden although this account has training history,
  // and nobody switched it off on purpose: switch it back on (repairs data hit
  // by a sync bug of 15 Dec 2026, where a new device's default leaked in).
  restoreTrainingIfHidden(): boolean {
    if (!trainingWronglyHidden(data)) return false
    update((d) => {
      d.settings.training = true
    })
    return true
  },
  setTraining(on: boolean) {
    update((d) => {
      d.settings.training = on
      d.settings.trainingChosen = true
    })
  },
  setOnboarding(step: Onboarding) {
    if (step !== 'start' && step !== data.settings.onboarding) report(`onboarding_${step}`)
    update((d) => {
      d.settings.onboarding = step
    })
  },
  replaceAll(next: AppData) {
    data = recordEarned(migrate(structuredClone(next)))
    applyTheme(data.settings.theme)
    emit()
    void persistNow()
  },
  resetAll() {
    data = defaultData()
    applyTheme(data.settings.theme)
    emit()
    void persistNow()
  },
}

export function applyTheme(theme: Settings['theme']) {
  try {
    localStorage.setItem('stride-theme', theme)
  } catch {
    /* private mode: the theme still applies for this visit */
  }
  const t = theme === 'system' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : theme
  document.documentElement.dataset.theme = t
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'light' ? '#f6f6f7' : '#0b0b0c')
}

// ------------------------------------------------------------------ toasts

export type ToastKind = 'info' | 'success' | 'error' | 'achievement' | 'reminder'
export interface Toast {
  id: number
  text: string
  kind: ToastKind
}
let toasts: Toast[] = []
let toastSeq = 0
const toastListeners = new Set<() => void>()
export function toast(text: string, kind: ToastKind = 'info', ms = 3200) {
  const t = { id: ++toastSeq, text, kind }
  toasts = [...toasts, t]
  toastListeners.forEach((l) => l())
  setTimeout(() => {
    toasts = toasts.filter((x) => x.id !== t.id)
    toastListeners.forEach((l) => l())
  }, ms)
}
export function useToasts(): Toast[] {
  return useSyncExternalStore(
    (l) => {
      toastListeners.add(l)
      return () => toastListeners.delete(l)
    },
    () => toasts,
  )
}
