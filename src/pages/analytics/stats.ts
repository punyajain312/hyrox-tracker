// Pure calculations behind the Analytics and Calendar pages. Everything is
// derived from saved records through logic.ts. Days before the first tracked
// day are never counted, so a new user is not shown weeks of "missed"
// sessions from before they started.
import { addDays, addMonths, daysInMonth, formatShort, MONTHS, range, startOfMonth, startOfWeek, today, weekDates, WEEKDAYS_SHORT, weekdayOf, fromISO } from '../../lib/dates'
import {
  completion,
  completionOver,
  currentStreak,
  dayMeetsTarget,
  firstDay,
  gymMinutes,
  gymSessionsDone,
  habitBestStreak,
  habitDone,
  habitRate,
  habitsFor,
  isScheduled,
  isSessionDone,
  kmBetween,
  longestStreak,
  paceSecPerKm,
  runsBetween,
  sessionState,
  sessionsFor,
  totalKm,
  type Completion,
  type SessionState,
} from '../../lib/logic'
import type { AppData, Habit, ISODate, SessionTemplate } from '../../lib/types'

export type Period = 'week' | 'month' | 'all'

const maxD = (a: ISODate, b: ISODate) => (a > b ? a : b)
const minD = (a: ISODate, b: ISODate) => (a < b ? a : b)

// Dates from `from` to `to`, clipped to the tracked span (first day..now).
export function trackedDates(data: AppData, from: ISODate, to: ISODate, now = today()): ISODate[] {
  const lo = maxD(from, firstDay(data))
  const hi = minD(to, now)
  return lo <= hi ? range(lo, hi) : []
}

export function periodRange(data: AppData, period: Period, now = today()): { from: ISODate; to: ISODate } {
  const start = firstDay(data)
  const raw = period === 'week' ? startOfWeek(now) : period === 'month' ? startOfMonth(now) : start
  return { from: maxD(raw, start), to: now }
}

// --------------------------------------------------------------- consistency

export interface Consistency {
  on: number // days at or above the daily target
  judged: number // days with habits scheduled (today only once it is reached)
  pct: number | null
}

// Share of days that reached the daily target. Days with nothing scheduled
// are skipped, and today only counts once it is reached, like the streak.
export function consistency(data: AppData, dates: ISODate[], now = today()): Consistency {
  let on = 0
  let judged = 0
  for (const d of dates) {
    if (d > now) continue
    const met = dayMeetsTarget(data, d)
    if (met === null || (d === now && !met)) continue
    judged++
    if (met) on++
  }
  return { on, judged, pct: judged ? Math.round((on / judged) * 100) : null }
}

// ------------------------------------------------------------------ sessions

export interface SessionTally {
  scheduled: number // up to today; today's only once done
  done: number
  pending: number // today's sessions not done yet
  pct: number | null
}

export function sessionTally(data: AppData, from: ISODate, to: ISODate, now = today()): SessionTally {
  let scheduled = 0
  let done = 0
  let pending = 0
  for (const d of trackedDates(data, from, to, now)) {
    for (const t of sessionsFor(data, d)) {
      const ok = isSessionDone(data, d, t)
      if (d === now && !ok) {
        pending++
        continue
      }
      scheduled++
      if (ok) done++
    }
  }
  return { scheduled, done, pending, pct: scheduled ? Math.round((done / scheduled) * 100) : null }
}

// ------------------------------------------------------------- period stats

export interface PeriodStats {
  from: ISODate
  to: ISODate
  habits: Completion
  daysOnTarget: Consistency
  weekConsistency: Consistency
  currentStreak: number
  longestStreak: number
  gymSessions: number
  gymMinutes: number
  runs: number
  km: number
  avgPace: number | null
  sessions: SessionTally
}

export function periodStats(data: AppData, period: Period, now = today()): PeriodStats {
  const { from, to } = periodRange(data, period, now)
  const dates = trackedDates(data, from, to, now)
  const runs = runsBetween(data, from, to)
  const timed = runs.filter((r) => paceSecPerKm(r) !== null)
  const timedKm = timed.reduce((s, r) => s + r.distanceKm, 0)
  return {
    from,
    to,
    habits: completionOver(data, dates),
    daysOnTarget: consistency(data, dates, now),
    weekConsistency: consistency(data, weekDates(now), now),
    currentStreak: currentStreak(data, now),
    longestStreak: longestStreak(data, now),
    gymSessions: gymSessionsDone(data, from, to).length,
    gymMinutes: gymMinutes(data, from, to),
    runs: runs.length,
    km: kmBetween(data, from, to),
    avgPace: timedKm > 0 ? timed.reduce((s, r) => s + r.durationS, 0) / timedKm : null,
    sessions: sessionTally(data, from, to, now),
  }
}

// -------------------------------------------------------------------- series

export interface SeriesPoint {
  label: string
  value: number
  date: ISODate
  hasData?: boolean
}

export const dayLabel = (d: ISODate) => `${WEEKDAYS_SHORT[weekdayOf(d)]} ${formatShort(d)}`
export const weekLabel = (monday: ISODate) => `Week of ${formatShort(monday)}`

// Habit completion % per day for the last `days` days (0 when nothing was scheduled).
export function dailyCompletion(data: AppData, days = 30, now = today()): SeriesPoint[] {
  return range(addDays(now, -(days - 1)), now).map((d) => ({ date: d, label: dayLabel(d), value: completion(data, d).pct }))
}

// Monday of each of the last `weeks` weeks, oldest first.
export function lastWeeks(weeks: number, now = today()): ISODate[] {
  const cur = startOfWeek(now)
  return Array.from({ length: weeks }, (_, i) => addDays(cur, -7 * (weeks - 1 - i)))
}

// While nothing in the current week can be judged yet (a Monday morning), the
// series ends with last week instead of showing this week as 0%.
export function weeklyConsistency(data: AppData, weeks = 8, now = today()): SeriesPoint[] {
  const points = lastWeeks(weeks + 1, now).map((w) => {
    const c = consistency(data, weekDates(w), now)
    return { date: w, label: weekLabel(w), value: c.pct ?? 0, hasData: c.judged > 0 }
  })
  return points[points.length - 1].hasData ? points.slice(1) : points.slice(0, -1)
}

export function weeklyKm(data: AppData, weeks = 12, now = today()): SeriesPoint[] {
  return lastWeeks(weeks, now).map((w) => ({ date: w, label: weekLabel(w), value: kmBetween(data, w, addDays(w, 6)) }))
}

export function weeklyGym(data: AppData, weeks = 8, now = today()): SeriesPoint[] {
  return lastWeeks(weeks, now).map((w) => ({ date: w, label: weekLabel(w), value: gymSessionsDone(data, w, addDays(w, 6)).length }))
}

// Gym, HYROX and mobility sessions in the weekly plan (the goal line).
export function plannedGymPerWeek(data: AppData): number {
  return data.week.reduce((n, day) => n + day.sessionIds.filter((id) => data.templates.find((t) => t.id === id && t.kind !== 'run')).length, 0)
}

// A habit's completion over the last `days` days, where today only counts
// once it is done (so a new habit does not start the day at 0%).
export function habitRateSoFar(data: AppData, habit: Habit, days = 30, now = today()): Completion {
  const r = habitRate(data, habit, days, now)
  if (!isScheduled(data, habit, now) || habitDone(data, habit, now)) return r
  const total = r.total - 1
  return { done: r.done, total, pct: total > 0 ? Math.round((r.done / total) * 100) : 0 }
}

// Best streak in the habit's own unit: weeks for "N times a week" habits
// (logic.habitBestStreak counts days for those), days otherwise.
export function habitBest(data: AppData, habit: Habit, now = today()): number {
  if (habit.schedule.type !== 'weekly') return habitBestStreak(data, habit, now)
  const need = habit.schedule.timesPerWeek
  const thisWeek = startOfWeek(now)
  let best = 0
  let run = 0
  for (let wk = startOfWeek(habit.createdAt); wk <= thisWeek; wk = addDays(wk, 7)) {
    const done = weekDates(wk).filter((d) => d <= now && habitDone(data, habit, d)).length
    if (done >= need) best = Math.max(best, ++run)
    else if (wk !== thisWeek) run = 0
  }
  return best
}

// ------------------------------------------------------------------ monthly

export interface MonthRow {
  month: ISODate // first of the month
  label: string
  tracked: boolean
  habits: Completion
  sessions: SessionTally
  km: number
}

export const monthShort = (first: ISODate) => {
  const d = fromISO(first)
  return `${MONTHS[d.getMonth()].slice(0, 3)} ${d.getFullYear()}`
}

// The last `count` months, newest first.
export function monthRows(data: AppData, count = 6, now = today()): MonthRow[] {
  const start = firstDay(data)
  return Array.from({ length: count }, (_, i) => {
    const m = addMonths(startOfMonth(now), -i)
    const end = addDays(m, daysInMonth(m) - 1)
    const tracked = end >= start
    return {
      month: m,
      label: monthShort(m),
      tracked,
      habits: completionOver(data, trackedDates(data, m, end, now)),
      sessions: sessionTally(data, m, end, now),
      km: kmBetween(data, m, end),
    }
  })
}

// ------------------------------------------------------------- weekly report

export interface ReportSession {
  template: SessionTemplate
  state: SessionState
}

export interface ReportDay {
  date: ISODate
  future: boolean
  tracked: boolean // on or after the first tracked day
  rest: boolean
  habits: Completion
  sessions: ReportSession[]
}

export interface ReportItem {
  key: string
  kind: 'session' | 'habit'
  label: string
  detail: string
}

export interface WeekReport {
  monday: ISODate
  current: boolean
  days: ReportDay[]
  completed: ReportItem[]
  missed: ReportItem[]
  sessions: SessionTally
  habits: Completion
  summary: string
}

const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`

function weekSummary(current: boolean, sessions: SessionTally, habits: Completion, anyTracked: boolean): string {
  if (!anyTracked) return current ? 'Nothing tracked yet this week.' : 'Nothing was tracked this week.'
  const lead = current ? 'So far this week you finished' : 'You finished'
  const parts: string[] = []
  if (sessions.scheduled) parts.push(`${sessions.done} of ${plural(sessions.scheduled, 'session')}`)
  if (habits.total) parts.push(`${habits.pct}% of habits`)
  let line = parts.length ? `${lead} ${parts.join(' and ')}.` : current ? 'Nothing was due yet this week.' : 'Nothing was scheduled this week.'
  if (current && sessions.pending) line += ` ${plural(sessions.pending, 'session')} still to do today.`
  return line
}

export function weekReport(data: AppData, monday: ISODate, now = today()): WeekReport {
  const start = firstDay(data)
  const dates = weekDates(monday)
  const current = startOfWeek(now) === dates[0]
  const days: ReportDay[] = dates.map((d) => {
    const tracked = d >= start
    return {
      date: d,
      future: d > now,
      tracked,
      rest: sessionsFor(data, d).length === 0,
      habits: tracked && d <= now ? completion(data, d) : { done: 0, total: 0, pct: 0 },
      sessions: sessionsFor(data, d).map((t) => ({ template: t, state: tracked ? sessionState(data, d, t, now) : 'upcoming' })),
    }
  })

  const completed: ReportItem[] = []
  const missed: ReportItem[] = []
  for (const day of days) {
    if (!day.tracked || day.future) continue
    for (const s of day.sessions) {
      const item = { key: `${day.date}|${s.template.id}`, kind: 'session' as const, label: s.template.title, detail: WEEKDAYS_SHORT[weekdayOf(day.date)] }
      if (s.state === 'done') completed.push(item)
      else if (s.state === 'missed') missed.push(item)
    }
  }

  // Habits: done days and missed (past, unfinished) days per habit.
  const tally = new Map<string, { habit: Habit; done: number; missed: number; due: number }>()
  const weekOver = dates[6] < now
  for (const day of days) {
    if (!day.tracked || day.future) continue
    for (const x of habitsFor(data, day.date)) {
      const t = tally.get(x.habit.id) ?? { habit: x.habit, done: 0, missed: 0, due: 0 }
      if (x.done) t.done++
      else if (day.date < now && x.habit.schedule.type !== 'weekly') t.missed++
      if (x.done || day.date < now) t.due++
      tally.set(x.habit.id, t)
    }
  }
  const sorted = [...tally.values()].sort((a, b) => a.habit.order - b.habit.order)
  for (const t of sorted) {
    const s = t.habit.schedule
    if (s.type === 'weekly') {
      if (t.done) completed.push({ key: t.habit.id, kind: 'habit', label: t.habit.name, detail: `${t.done} of ${s.timesPerWeek} this week` })
      if (weekOver && t.done < s.timesPerWeek) missed.push({ key: t.habit.id, kind: 'habit', label: t.habit.name, detail: `${t.done} of ${s.timesPerWeek} times` })
      continue
    }
    if (t.done) completed.push({ key: t.habit.id, kind: 'habit', label: t.habit.name, detail: `${t.done} of ${plural(t.due, 'day')}` })
    if (t.missed) missed.push({ key: t.habit.id, kind: 'habit', label: t.habit.name, detail: `missed ${plural(t.missed, 'day')}` })
  }

  const sessions = sessionTally(data, dates[0], dates[6], now)
  const habits = completionOver(data, trackedDates(data, dates[0], dates[6], now))
  const anyTracked = days.some((d) => d.tracked && !d.future)
  return { monday: dates[0], current, days, completed, missed, sessions, habits, summary: weekSummary(current, sessions, habits, anyTracked) }
}

// ------------------------------------------------------------- achievements

export interface AchievementProgress {
  text: string
  pct: number | null
}

// A hint for a locked achievement, where one is easy to state.
export function achievementProgress(data: AppData, id: string, fmtKm: (km: number) => string, now = today()): AchievementProgress | null {
  const ratio = (v: number, goal: number) => Math.max(0, Math.min(100, (v / goal) * 100))
  const streak = (goal: number) => {
    const best = longestStreak(data, now)
    return { text: `Best streak ${best} of ${goal} days`, pct: ratio(best, goal) }
  }
  const longest = () => data.runs.reduce((m, r) => Math.max(m, r.distanceKm), 0)
  switch (id) {
    case 'streak3':
      return streak(3)
    case 'streak7':
      return streak(7)
    case 'streak30':
      return streak(30)
    case 'run5k':
    case 'run10k': {
      const goal = id === 'run5k' ? 5 : 10
      const l = longest()
      return { text: l > 0 ? `Longest run: ${fmtKm(l)} of ${fmtKm(goal)}` : 'No runs logged yet', pct: ratio(l, goal) }
    }
    case 'gym10': {
      const n = gymSessionsDone(data).length
      return { text: `${n} of 10 sessions`, pct: ratio(n, 10) }
    }
    case 'km50':
    case 'km100': {
      const goal = id === 'km50' ? 50 : 100
      const t = totalKm(data)
      return { text: `${fmtKm(t)} of ${fmtKm(goal)}`, pct: ratio(t, goal) }
    }
    case 'ticks100': {
      const n = Object.values(data.habitLogs).filter((l) => l.done).length
      return { text: `${n} of 100 check-offs`, pct: ratio(n, 100) }
    }
    case 'journal7': {
      const n = Object.keys(data.journal).length
      return { text: `${n} of 7 entries`, pct: ratio(n, 7) }
    }
    case 'week': {
      // The best finished Monday-to-Sunday week so far.
      let best: SessionTally | null = null
      for (let wk = startOfWeek(firstDay(data)); addDays(wk, 6) < now; wk = addDays(wk, 7)) {
        const s = sessionTally(data, wk, addDays(wk, 6), now)
        if (s.scheduled && (!best || s.done / s.scheduled > best.done / best.scheduled)) best = s
      }
      return best ? { text: `Best week: ${best.done} of ${plural(best.scheduled, 'session')}`, pct: ratio(best.done, best.scheduled) } : { text: 'Finish one full week to qualify', pct: null }
    }
    default:
      return null
  }
}
