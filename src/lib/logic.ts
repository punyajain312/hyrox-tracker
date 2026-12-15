// Pure functions over AppData: what is scheduled, what is done, streaks,
// progress and records. Nothing here changes data, so every number on screen
// is recomputed from the saved records and can never drift out of sync.
import { addDays, daysBetween, range, startOfMonth, startOfWeek, today, weekDates, weekdayOf } from './dates'
import type { AppData, Habit, ISODate, RunLog, SessionTemplate, WorkoutLog } from './types'

export const habitKey = (habitId: string, date: ISODate) => `${habitId}|${date}`

// Saved data is replaced (never edited in place) on every change, so results
// can be cached per data object and are dropped with it.
interface Memo {
  firstDay: ISODate | null
  completion: Map<ISODate, Completion>
  runsByDate: Map<ISODate, RunLog[]>
  workoutsByDate: Map<ISODate, WorkoutLog[]>
}
const memos = new WeakMap<AppData, Memo>()
function memo(data: AppData): Memo {
  let m = memos.get(data)
  if (!m) {
    const runsByDate = new Map<ISODate, RunLog[]>()
    for (const r of data.runs) runsByDate.set(r.date, [...(runsByDate.get(r.date) ?? []), r])
    const workoutsByDate = new Map<ISODate, WorkoutLog[]>()
    for (const w of Object.values(data.workouts)) workoutsByDate.set(w.date, [...(workoutsByDate.get(w.date) ?? []), w])
    m = { firstDay: null, completion: new Map(), runsByDate, workoutsByDate }
    memos.set(data, m)
  }
  return m
}

export function workoutsOn(data: AppData, date: ISODate): WorkoutLog[] {
  return memo(data).workoutsByDate.get(date) ?? []
}
export const workoutKey = (date: ISODate, templateId: string) => `${date}|${templateId}`

// ---------------------------------------------------------------- sessions

// Workouts and running are switched on (Settings). When off, no day has any
// sessions, so every training feature quietly drops out.
export const trainingOn = (data: AppData) => data.settings.training !== false

// Training is hidden although there is training history and nobody switched
// it off on purpose (see actions.restoreTrainingIfHidden).
export function trainingWronglyHidden(data: AppData): boolean {
  const s = data.settings
  if (s.training !== false || s.trainingChosen) return false
  return Object.keys(data.workouts).length > 0 || data.runs.length > 0
}

export function sessionsFor(data: AppData, date: ISODate): SessionTemplate[] {
  if (!trainingOn(data)) return []
  const plan = data.week[weekdayOf(date)]
  return (plan?.sessionIds ?? [])
    .map((id) => data.templates.find((t) => t.id === id))
    .filter((t): t is SessionTemplate => Boolean(t))
}

export function isRestDay(data: AppData, date: ISODate): boolean {
  return sessionsFor(data, date).length === 0
}

export function workoutFor(data: AppData, date: ISODate, templateId: string): WorkoutLog | undefined {
  return data.workouts[workoutKey(date, templateId)]
}

export function runsOn(data: AppData, date: ISODate): RunLog[] {
  return memo(data).runsByDate.get(date) ?? []
}

// A run session is done when a run is logged that day for it (or, if the run
// was logged without naming the session, any run that day). A gym, HYROX or
// mobility session is done when its workout is marked complete.
export function isSessionDone(data: AppData, date: ISODate, t: SessionTemplate): boolean {
  if (t.kind === 'run') {
    const runs = runsOn(data, date)
    if (runs.some((r) => r.templateId === t.id) || workoutFor(data, date, t.id)?.completed) return true
    // A run logged without naming a session fills the day's run session only
    // when there is exactly one, so it can't tick off two sessions at once.
    const runSessions = sessionsFor(data, date).filter((x) => x.kind === 'run')
    return runSessions.length === 1 && runs.some((r) => r.templateId === null)
  }
  return Boolean(workoutFor(data, date, t.id)?.completed)
}

export type SessionState = 'done' | 'in-progress' | 'todo' | 'missed' | 'upcoming'

export function sessionState(data: AppData, date: ISODate, t: SessionTemplate, now = today()): SessionState {
  if (isSessionDone(data, date, t)) return 'done'
  const log = workoutFor(data, date, t.id)
  if (log && (log.startedAt || log.exercises.some((e) => e.sets.some((s) => s.done)) || log.rounds.some((r) => r.items.some((i) => i.done)))) {
    return 'in-progress'
  }
  if (date < now) return 'missed'
  if (date > now) return 'upcoming'
  return 'todo'
}

// Week number of the training plan (1-based) and the long-run distance for a date.
export function planWeek(data: AppData, date: ISODate): number {
  const weeks = Math.floor(daysBetween(data.settings.planStart, startOfWeek(date)) / 7)
  return Math.max(0, weeks) + 1
}

export function longRunKm(data: AppData, t: SessionTemplate, date: ISODate): number | null {
  const prog = t.progressionKm
  if (!prog?.length) return null
  return prog[(planWeek(data, date) - 1) % prog.length]
}

// ------------------------------------------------------------------ habits

export function activeHabits(data: AppData): Habit[] {
  return data.habits.filter((h) => !h.archived).sort((a, b) => a.order - b.order)
}

function linkedDone(data: AppData, habit: Habit, date: ISODate): boolean {
  switch (habit.link) {
    case 'water':
      return (data.days[date]?.waterMl ?? 0) >= data.settings.waterTargetMl
    case 'sleep': {
      const h = data.days[date]?.sleepHours
      return h != null && h >= data.settings.sleepTargetHours
    }
    case 'journal': {
      const j = data.journal[date]
      return Boolean(j && (j.mood || j.day || j.accomplished || j.workout || j.energy || j.improve || j.notes))
    }
    case 'workout': {
      const gym = sessionsFor(data, date).filter((t) => t.kind !== 'run')
      if (gym.length) return gym.every((t) => isSessionDone(data, date, t))
      return workoutsOn(data, date).some((w) => w.completed && w.kind !== 'run')
    }
    case 'run': {
      const runs = sessionsFor(data, date).filter((t) => t.kind === 'run')
      if (runs.length) return runs.every((t) => isSessionDone(data, date, t))
      return runsOn(data, date).length > 0
    }
    default:
      return false
  }
}

export function habitDone(data: AppData, habit: Habit, date: ISODate): boolean {
  const log = data.habitLogs[habitKey(habit.id, date)]
  if (log?.done) return true
  if (habit.target > 1 && (log?.value ?? 0) >= habit.target) return true
  return linkedDone(data, habit, date)
}

export function habitValue(data: AppData, habit: Habit, date: ISODate): number {
  return data.habitLogs[habitKey(habit.id, date)]?.value ?? 0
}

function doneCountInWeek(data: AppData, habit: Habit, date: ISODate, includeDate: boolean): number {
  return weekDates(date).filter((d) => (includeDate ? d <= date : d < date) && habitDone(data, habit, d)).length
}

// Whether a habit is due on a date. A weekly habit ("3 times a week") shows
// every day until it has been done enough times that week; a day it is done
// on always counts.
export function isScheduled(data: AppData, habit: Habit, date: ISODate): boolean {
  if (habit.archived || date < habit.createdAt) return false
  const s = habit.schedule
  if (s.type === 'daily') return true
  if (s.type === 'days') return s.days.includes(weekdayOf(date))
  if (habitDone(data, habit, date)) return true
  return doneCountInWeek(data, habit, date, false) < s.timesPerWeek
}

export interface DayHabit {
  habit: Habit
  done: boolean
  value: number
  // A "times per week" habit: shown until it is done enough that week, but a
  // day it is skipped does not count against that day.
  flexible: boolean
}

export function habitsFor(data: AppData, date: ISODate): DayHabit[] {
  return activeHabits(data)
    .filter((h) => isScheduled(data, h, date))
    .map((h) => ({ habit: h, done: habitDone(data, h, date), value: habitValue(data, h, date), flexible: h.schedule.type === 'weekly' }))
}

export interface Completion {
  done: number
  total: number
  pct: number // 0..100; 0 when nothing is scheduled
}

export function completion(data: AppData, date: ISODate): Completion {
  const cache = memo(data).completion
  const hit = cache.get(date)
  if (hit) return hit
  const list = habitsFor(data, date).filter((x) => !x.flexible || x.done)
  const done = list.filter((x) => x.done).length
  const c = { done, total: list.length, pct: list.length ? Math.round((done / list.length) * 100) : 0 }
  cache.set(date, c)
  return c
}

export function completionOver(data: AppData, dates: ISODate[]): Completion {
  let done = 0
  let total = 0
  for (const d of dates) {
    const c = completion(data, d)
    done += c.done
    total += c.total
  }
  return { done, total, pct: total ? Math.round((done / total) * 100) : 0 }
}

// Mon..today of the current week.
export function weekSoFar(date = today()): ISODate[] {
  return weekDates(date).filter((d) => d <= date)
}

// The first day anything can be judged: the oldest habit, log or workout.
export function firstDay(data: AppData): ISODate {
  const m = memo(data)
  if (m.firstDay) return m.firstDay
  let first = today()
  for (const h of data.habits) if (h.createdAt < first) first = h.createdAt
  for (const k of Object.keys(data.habitLogs)) {
    const d = k.split('|')[1]
    if (d < first) first = d
  }
  for (const w of Object.values(data.workouts)) if (w.date < first) first = w.date
  for (const r of data.runs) if (r.date < first) first = r.date
  m.firstDay = first
  return first
}

// A day "counts" when it reaches the daily target. Days with nothing
// scheduled are skipped, never broken. Today only extends the streak once it
// is reached; until then the streak runs to yesterday.
export function dayMeetsTarget(data: AppData, date: ISODate): boolean | null {
  const c = completion(data, date)
  if (!c.total) return null
  return c.pct >= data.settings.dailyTargetPct
}

export function currentStreak(data: AppData, now = today()): number {
  const start = firstDay(data)
  let streak = 0
  let d = now
  if (dayMeetsTarget(data, d) !== true) d = addDays(d, -1)
  for (; d >= start; d = addDays(d, -1)) {
    const met = dayMeetsTarget(data, d)
    if (met === null) continue
    if (!met) break
    streak++
  }
  return streak
}

export function longestStreak(data: AppData, now = today()): number {
  let best = 0
  let run = 0
  for (const d of range(firstDay(data), now)) {
    const met = dayMeetsTarget(data, d)
    if (met === null) continue
    if (met) best = Math.max(best, ++run)
    else if (d !== now) run = 0
  }
  return best
}

// Consecutive scheduled days a habit was done (weeks, for weekly habits).
export function habitStreak(data: AppData, habit: Habit, now = today()): number {
  const start = habit.createdAt
  if (habit.schedule.type === 'weekly') {
    const need = habit.schedule.timesPerWeek
    let streak = 0
    let wk = startOfWeek(now)
    if (doneCountInWeek(data, habit, now, true) >= need) streak++
    for (wk = addDays(wk, -7); wk >= startOfWeek(start); wk = addDays(wk, -7)) {
      if (doneCountInWeek(data, habit, addDays(wk, 6), true) >= need) streak++
      else break
    }
    return streak
  }
  let streak = 0
  let d = now
  if (!habitDone(data, habit, d)) d = addDays(d, -1)
  for (; d >= start; d = addDays(d, -1)) {
    if (!isScheduled(data, habit, d)) continue
    if (!habitDone(data, habit, d)) break
    streak++
  }
  return streak
}

export function habitBestStreak(data: AppData, habit: Habit, now = today()): number {
  if (habit.schedule.type === 'weekly') {
    const need = habit.schedule.timesPerWeek
    let best = 0
    let run = 0
    for (let wk = startOfWeek(habit.createdAt); wk <= now; wk = addDays(wk, 7)) {
      const met = doneCountInWeek(data, habit, addDays(wk, 6) < now ? addDays(wk, 6) : now, true) >= need
      if (met) best = Math.max(best, ++run)
      else if (addDays(wk, 6) < now) run = 0
    }
    return best
  }
  let best = 0
  let run = 0
  for (const d of range(habit.createdAt, now)) {
    if (!isScheduled(data, habit, d)) continue
    if (habitDone(data, habit, d)) best = Math.max(best, ++run)
    else if (d !== now) run = 0
  }
  return best
}

export function habitRate(data: AppData, habit: Habit, days = 30, now = today()): Completion {
  const from = addDays(now, -(days - 1))
  if (habit.schedule.type === 'weekly') {
    // Weekly habits: times done (capped at the goal) out of the goal, per
    // week in range; the current week counts only what is due so far.
    const need = habit.schedule.timesPerWeek
    let done = 0
    let total = 0
    const first = from > habit.createdAt ? from : habit.createdAt
    for (let wk = startOfWeek(first); wk <= now; wk = addDays(wk, 7)) {
      const end = addDays(wk, 6) < now ? addDays(wk, 6) : now
      const count = doneCountInWeek(data, habit, end, true)
      const finished = addDays(wk, 6) < now
      done += Math.min(count, need)
      total += finished ? need : Math.min(need, Math.max(count, 0))
    }
    return { done, total, pct: total ? Math.round((done / total) * 100) : 0 }
  }
  let done = 0
  let total = 0
  for (const d of range(from > habit.createdAt ? from : habit.createdAt, now)) {
    if (!isScheduled(data, habit, d)) continue
    total++
    if (habitDone(data, habit, d)) done++
  }
  return { done, total, pct: total ? Math.round((done / total) * 100) : 0 }
}

// ---------------------------------------------------------------- workouts

export function completedWorkouts(data: AppData): WorkoutLog[] {
  return Object.values(data.workouts)
    .filter((w) => w.completed)
    .sort((a, b) => (a.date < b.date ? 1 : -1))
}

export function gymSessionsDone(data: AppData, from?: ISODate, to?: ISODate): WorkoutLog[] {
  return completedWorkouts(data).filter((w) => w.kind !== 'run' && (!from || w.date >= from) && (!to || w.date <= to))
}

export interface LastPerformance {
  date: ISODate
  weightKg: number | null
  reps: number | null
  sets: number
}

// The most recent earlier session of an exercise, matched by exercise id and
// falling back to the name, so a renamed template still finds its history.
export function lastPerformance(data: AppData, exerciseId: string, name: string, before: ISODate): LastPerformance | null {
  const logs = Object.values(data.workouts)
    .filter((w) => w.date < before)
    .sort((a, b) => (a.date < b.date ? 1 : -1))
  const lname = name.trim().toLowerCase()
  for (const w of logs) {
    const e = w.exercises.find((x) => x.exerciseId === exerciseId) ?? w.exercises.find((x) => x.name.trim().toLowerCase() === lname)
    if (!e) continue
    const done = e.sets.filter((s) => s.done || s.weightKg != null || s.reps != null)
    if (!done.length) continue
    const heaviest = done.reduce((best, s) => ((s.weightKg ?? -1) > (best.weightKg ?? -1) ? s : best), done[0])
    return { date: w.date, weightKg: heaviest.weightKg, reps: heaviest.reps, sets: done.length }
  }
  return null
}

// Scheduled sessions from `from` to `to` (only up to today) and how many were done.
export function sessionsSummary(data: AppData, from0: ISODate, to: ISODate, now = today()) {
  const start = firstDay(data)
  const from = from0 > start ? from0 : start
  let scheduled = 0
  let done = 0
  let gymScheduled = 0
  let gymDone = 0
  let runScheduled = 0
  let runDone = 0
  for (const d of range(from, to < now ? to : now)) {
    for (const t of sessionsFor(data, d)) {
      const ok = isSessionDone(data, d, t)
      scheduled++
      if (ok) done++
      if (t.kind === 'run') {
        runScheduled++
        if (ok) runDone++
      } else {
        gymScheduled++
        if (ok) gymDone++
      }
    }
  }
  return { scheduled, done, pct: scheduled ? Math.round((done / scheduled) * 100) : 0, gymScheduled, gymDone, runScheduled, runDone }
}

export function gymMinutes(data: AppData, from?: ISODate, to?: ISODate): number {
  return gymSessionsDone(data, from, to).reduce((s, w) => s + (w.durationMin ?? 0), 0)
}

// ------------------------------------------------------------------ running

export function paceSecPerKm(run: { distanceKm: number; durationS: number }): number | null {
  return run.distanceKm > 0 && run.durationS > 0 ? run.durationS / run.distanceKm : null
}

export function runsBetween(data: AppData, from: ISODate, to: ISODate): RunLog[] {
  return data.runs.filter((r) => r.date >= from && r.date <= to)
}

export function kmBetween(data: AppData, from: ISODate, to: ISODate): number {
  return runsBetween(data, from, to).reduce((s, r) => s + r.distanceKm, 0)
}

export function weekKm(data: AppData, date = today()): number {
  const start = startOfWeek(date)
  return kmBetween(data, start, addDays(start, 6))
}

export function monthKm(data: AppData, date = today()): number {
  const start = startOfMonth(date)
  return kmBetween(data, start, start.slice(0, 8) + '31')
}

export function totalKm(data: AppData): number {
  return data.runs.reduce((s, r) => s + r.distanceKm, 0)
}

export interface PersonalBest {
  id: string
  label: string
  value: string
  date: ISODate
  runId: string
}

// Personal bests from manually logged runs. Times for 5 km and 10 km use the
// average pace of a run at least that long, so they are labelled "pace-based".
export function personalBests(data: AppData, fmtDist: (km: number) => string, fmtTime: (s: number) => string, fmtPace: (s: number) => string): PersonalBest[] {
  const out: PersonalBest[] = []
  const runs = data.runs.filter((r) => r.distanceKm > 0)
  if (!runs.length) return out
  const longest = runs.reduce((a, b) => (b.distanceKm > a.distanceKm ? b : a))
  out.push({ id: 'longest', label: 'Longest run', value: fmtDist(longest.distanceKm), date: longest.date, runId: longest.id })
  const timed = runs.filter((r) => paceSecPerKm(r) !== null)
  const fastest = timed.filter((r) => r.distanceKm >= 3)
  if (fastest.length) {
    const best = fastest.reduce((a, b) => (paceSecPerKm(b)! < paceSecPerKm(a)! ? b : a))
    out.push({ id: 'pace', label: 'Fastest pace (3 km+)', value: fmtPace(paceSecPerKm(best)!), date: best.date, runId: best.id })
  }
  for (const km of [5, 10]) {
    const pool = timed.filter((r) => r.distanceKm >= km)
    if (!pool.length) continue
    const best = pool.reduce((a, b) => (paceSecPerKm(b)! < paceSecPerKm(a)! ? b : a))
    out.push({ id: `${km}k`, label: `Fastest ${km} km (pace-based)`, value: fmtTime(paceSecPerKm(best)! * km), date: best.date, runId: best.id })
  }
  let split: { timeS: number; date: ISODate; runId: string } | null = null
  for (const r of runs) {
    for (const i of r.intervals) {
      if (i.distanceM === 800 && i.timeS > 0 && (!split || i.timeS < split.timeS)) split = { timeS: i.timeS, date: r.date, runId: r.id }
    }
  }
  if (split) out.push({ id: '800', label: 'Fastest 800 m interval', value: fmtTime(split.timeS), date: split.date, runId: split.runId })
  return out
}

// ------------------------------------------------------------- achievements

export interface Achievement {
  id: string
  title: string
  description: string
  icon: string // a key of HABIT_ICONS
  earned: (data: AppData) => boolean
  training?: true // shown only with workouts and running on
}

function hasCompleteTrainingWeek(data: AppData): boolean {
  const now = today()
  // Only whole weeks after the first day count.
  const first = firstDay(data)
  let wk = startOfWeek(first) === first ? first : addDays(startOfWeek(first), 7)
  for (; addDays(wk, 6) < now; wk = addDays(wk, 7)) {
    const s = sessionsSummary(data, wk, addDays(wk, 6), now)
    if (s.scheduled > 0 && s.done === s.scheduled) return true
  }
  return false
}

export const ACHIEVEMENTS: Achievement[] = [
  { id: 'streak3', title: '3-day streak', description: 'Hit your daily target 3 days in a row.', icon: 'flame', earned: (d) => longestStreak(d) >= 3 },
  { id: 'streak7', title: '7-day streak', description: 'A full week of consistency.', icon: 'flame', earned: (d) => longestStreak(d) >= 7 },
  { id: 'streak30', title: '30-day streak', description: 'A month without breaking the chain.', icon: 'trophy', earned: (d) => longestStreak(d) >= 30 },
  { id: 'ticks100', title: '100 check-offs', description: 'Complete habits 100 times.', icon: 'sparkles', earned: (d) => Object.values(d.habitLogs).filter((l) => l.done).length >= 100 },
  { id: 'run5k', title: 'First 5 km', description: 'Log a run of 5 km or more.', icon: 'footprints', earned: (d) => d.runs.some((r) => r.distanceKm >= 5), training: true },
  { id: 'run10k', title: 'First 10 km', description: 'Log a run of 10 km or more.', icon: 'footprints', earned: (d) => d.runs.some((r) => r.distanceKm >= 10), training: true },
  { id: 'gym10', title: '10 gym sessions', description: 'Complete 10 gym, HYROX or mobility sessions.', icon: 'dumbbell', earned: (d) => gymSessionsDone(d).length >= 10, training: true },
  { id: 'km50', title: '50 km total', description: 'Run 50 km in all.', icon: 'route', earned: (d) => totalKm(d) >= 50, training: true },
  { id: 'km100', title: '100 km total', description: 'Run 100 km in all.', icon: 'route', earned: (d) => totalKm(d) >= 100, training: true },
  { id: 'hyrox1', title: 'First HYROX conditioning', description: 'Finish a HYROX conditioning session.', icon: 'zap', earned: (d) => completedWorkouts(d).some((w) => w.kind === 'hyrox'), training: true },
  { id: 'week', title: 'Complete training week', description: 'Finish every scheduled session in one Monday-to-Sunday week.', icon: 'calendar-check', earned: hasCompleteTrainingWeek, training: true },
  { id: 'journal7', title: 'Reflective week', description: 'Write 7 journal entries.', icon: 'pen', earned: (d) => Object.keys(d.journal).length >= 7 },
]

// Achievements earned now that are not yet recorded.
export function newlyEarned(data: AppData): string[] {
  return ACHIEVEMENTS.filter((a) => !data.achievements[a.id] && a.earned(data)).map((a) => a.id)
}

// ----------------------------------------------------------------- calendar

export type DayStatus = 'complete' | 'partial' | 'missed' | 'none'

export interface CalendarDay {
  date: ISODate
  future: boolean
  rest: boolean
  habits: DayStatus
  workoutDone: boolean
  sessionMissed: boolean
  completion: Completion
}

export function calendarDay(data: AppData, date: ISODate, now = today()): CalendarDay {
  const future = date > now
  const c = completion(data, date)
  const sessions = sessionsFor(data, date)
  const sessionsDone = sessions.filter((t) => isSessionDone(data, date, t)).length
  const anyWorkout = sessionsDone > 0 || workoutsOn(data, date).some((w) => w.completed) || runsOn(data, date).length > 0
  // Green once the day reaches the daily target (Settings; 100% = every
  // habit), orange when something was done, red when nothing was.
  let habits: DayStatus = 'none'
  if (!future && c.total) {
    if (c.pct >= data.settings.dailyTargetPct) habits = 'complete'
    else if (c.done > 0) habits = 'partial'
    else if (date < now) habits = 'missed'
  }
  return {
    date,
    future,
    rest: sessions.length === 0,
    habits,
    workoutDone: anyWorkout,
    sessionMissed: !future && date < now && date >= firstDay(data) && sessionsDone < sessions.length,
    completion: c,
  }
}


// ------------------------------------------------------- HYROX progression

// The weight last used at a HYROX station (any round of an earlier session).
export function lastRoundWeight(data: AppData, exerciseId: string, before: ISODate): number | null {
  const logs = Object.values(data.workouts)
    .filter((w) => w.kind === 'hyrox' && w.date < before)
    .sort((a, b) => (a.date < b.date ? 1 : -1))
  for (const w of logs) {
    for (let i = w.rounds.length - 1; i >= 0; i--) {
      const it = w.rounds[i].items.find((x) => x.exerciseId === exerciseId && x.weightKg != null)
      if (it) return it.weightKg ?? null
    }
  }
  return null
}

export type Progression =
  | { kind: 'rate'; text: string }
  | { kind: 'hold'; text: string }
  | { kind: 'rounds'; text: string; rounds: number }
  | { kind: 'distance'; text: string; exerciseId: string; metres: number }
  | { kind: 'weight'; text: string }

// What to change in the HYROX conditioning session next, from the last two
// finished sessions. Harder only when every round was finished and the
// session felt manageable (rating 6 or less) twice in a row; easier days and
// hard ratings hold the load, so recovery comes first.
export function hyroxProgression(data: AppData, t: SessionTemplate, before: ISODate): Progression | null {
  const done = Object.values(data.workouts)
    .filter((w) => w.templateId === t.id && w.completed && w.date < before)
    .sort((a, b) => (a.date < b.date ? 1 : -1))
  if (!done.length) return null
  const last = done[0]
  const planned = t.rounds ?? 3
  const finished = (w: WorkoutLog) => w.rounds.length >= planned && w.rounds.every((r) => r.done)
  if (last.rpe == null) return { kind: 'rate', text: 'Rate how hard your last session felt, and the app will tell you when to step up.' }
  if (!finished(last)) return { kind: 'hold', text: `Keep ${planned} rounds until you finish all of them.` }
  if (last.rpe >= 8) return { kind: 'hold', text: 'Last session was hard. Keep the same load and let your body catch up.' }
  const prev = done[1]
  const readyTwice = last.rpe <= 6 && prev != null && prev.rpe != null && prev.rpe <= 6 && finished(prev)
  if (!readyTwice) return { kind: 'hold', text: 'Good session. Repeat it once more at this load before stepping up.' }
  if (planned < 4) return { kind: 'rounds', text: `Ready to step up: try ${planned + 1} rounds next time.`, rounds: planned + 1 }
  const run = t.exercises.find((e) => e.station === 'run' && e.repsUnit === 'm')
  if (run && run.reps < 1000) return { kind: 'distance', text: `Ready to step up: run ${run.reps + 100} m per round next time.`, exerciseId: run.id, metres: run.reps + 100 }
  return { kind: 'weight', text: 'Ready to step up: go one dumbbell size heavier (about 2.5 kg) on thrusters and the farmer carry.' }
}
