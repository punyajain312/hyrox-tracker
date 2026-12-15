import { describe, expect, it } from 'vitest'
import { addDays } from '../../lib/dates'
import { withBuiltIns } from '../../lib/testData'
import { habitKey, habitsFor, workoutKey } from '../../lib/logic'
import type { AppData, RunLog, WorkoutLog } from '../../lib/types'
import { achievementProgress, consistency, habitRateSoFar, monthRows, periodStats, sessionTally, trackedDates, weekReport } from './stats'

// Dates well in the past, so firstDay() (which also looks at the real today)
// is always the habits' creation date.
const MON = '2026-11-02' // a Monday
const START = '2026-11-01'

function fresh(start = START): AppData {
  const d = withBuiltIns()
  d.settings.planStart = MON
  for (const h of d.habits) h.createdAt = start
  return d
}
const snap = (d: AppData) => structuredClone(d)
const tickAll = (d: AppData, date: string) => {
  for (const { habit } of habitsFor(d, date)) d.habitLogs[habitKey(habit.id, date)] = { habitId: habit.id, date, value: habit.target, done: true, note: '' }
}
const workout = (date: string, templateId: string, kind: WorkoutLog['kind'], completed = true, durationMin = 60): WorkoutLog => ({
  id: workoutKey(date, templateId),
  date,
  templateId,
  kind,
  title: templateId,
  startedAt: null,
  durationMin,
  completed,
  notes: '',
  exercises: [],
  rounds: [],
  updatedAt: 0,
})
const run = (date: string, distanceKm: number, durationS = distanceKm * 330): RunLog => ({
  id: `run-${date}-${distanceKm}`,
  date,
  type: 'easy',
  distanceKm,
  durationS,
  intervals: [],
  notes: '',
  templateId: null,
  createdAt: 0,
})
// Completes every planned session of the week starting `monday`.
function completeWeek(d: AppData, monday: string) {
  const at = (i: number) => addDays(monday, i)
  d.workouts[workoutKey(at(1), 'lower')] = workout(at(1), 'lower', 'gym')
  d.runs.push(run(at(2), 4))
  d.workouts[workoutKey(at(3), 'upper')] = workout(at(3), 'upper', 'gym')
  d.runs.push(run(at(4), 5))
  d.workouts[workoutKey(at(5), 'hyrox')] = workout(at(5), 'hyrox', 'hyrox')
  d.runs.push(run(at(6), 6))
  d.workouts[workoutKey(at(6), 'easygym')] = workout(at(6), 'easygym', 'mobility')
}

describe('consistency', () => {
  it('counts days on target and leaves an unfinished today out', () => {
    const d = fresh()
    tickAll(d, '2026-11-09')
    tickAll(d, '2026-11-10')
    const s = snap(d)
    const c = consistency(s, ['2026-11-09', '2026-11-10', '2026-11-11'], '2026-11-11')
    expect(c).toEqual({ on: 2, judged: 2, pct: 100 })
  })
  it('counts a missed past day', () => {
    const d = fresh()
    tickAll(d, '2026-11-09')
    const c = consistency(snap(d), ['2026-11-09', '2026-11-10', '2026-11-11'], '2026-11-11')
    expect(c).toEqual({ on: 1, judged: 2, pct: 50 })
  })
  it('has no value before anything can be judged', () => {
    expect(consistency(fresh(), ['2026-11-09'], '2026-11-09').pct).toBeNull()
  })
})

describe('sessionTally', () => {
  it('counts missed past sessions and keeps today pending', () => {
    // Week of 9 Nov, now Wednesday: Tuesday lower body missed, Wednesday intervals pending.
    const t = sessionTally(fresh(), '2026-11-09', '2026-11-15', '2026-11-11')
    expect(t).toEqual({ scheduled: 1, done: 0, pending: 1, pct: 0 })
  })
  it('ignores days before tracking started', () => {
    const d = fresh('2026-11-11')
    expect(trackedDates(d, '2026-11-09', '2026-11-15', '2026-11-13')).toEqual(['2026-11-11', '2026-11-12', '2026-11-13'])
    // Tuesday is before the start; Wednesday and Thursday are missed; Friday is today.
    expect(sessionTally(d, '2026-11-09', '2026-11-15', '2026-11-13')).toEqual({ scheduled: 2, done: 0, pending: 1, pct: 0 })
  })
})

describe('weekReport', () => {
  it('reports a complete week', () => {
    const d = fresh()
    completeWeek(d, MON)
    for (let i = 0; i < 7; i++) tickAll(d, addDays(MON, i))
    const r = weekReport(snap(d), MON, '2026-11-20')
    expect(r.missed).toEqual([])
    expect(r.completed.filter((x) => x.kind === 'session')).toHaveLength(7)
    expect(r.summary).toBe('You finished 7 of 7 sessions and 100% of habits.')
    expect(r.days[0].rest).toBe(true)
  })
  it('lists what was missed with counts', () => {
    const r = weekReport(fresh(), '2026-11-09', '2026-11-20')
    expect(r.missed.filter((x) => x.kind === 'session')).toHaveLength(7)
    expect(r.missed.find((x) => x.key === 'wake')?.detail).toBe('missed 7 days')
    expect(r.missed.find((x) => x.key === 'run')?.detail).toBe('missed 3 days')
    expect(r.summary).toBe('You finished 0 of 7 sessions and 0% of habits.')
  })
  it('speaks of the current week as so far', () => {
    const d = fresh()
    d.workouts[workoutKey('2026-11-10', 'lower')] = workout('2026-11-10', 'lower', 'gym')
    const r = weekReport(snap(d), '2026-11-09', '2026-11-11')
    expect(r.current).toBe(true)
    expect(r.days[3].future).toBe(true)
    expect(r.summary).toMatch(/^So far this week you finished 1 of 1 session and \d+% of habits\. 1 session still to do today\.$/)
  })
})

describe('periodStats and months', () => {
  it('sums the period', () => {
    const d = fresh(MON)
    completeWeek(d, MON)
    const s = periodStats(snap(d), 'all', '2026-11-08')
    expect(s.gymSessions).toBe(4)
    expect(s.gymMinutes).toBe(240)
    expect(s.runs).toBe(3)
    expect(s.km).toBe(15)
    expect(s.avgPace).toBeCloseTo(330)
    expect(s.sessions).toEqual({ scheduled: 7, done: 7, pending: 0, pct: 100 })
  })
  it('marks months before tracking as untracked', () => {
    const d = fresh()
    d.runs.push(run('2026-11-05', 8))
    const rows = monthRows(snap(d), 2, '2026-11-20')
    expect(rows.map((r) => [r.label, r.tracked, r.km])).toEqual([
      ['Nov 2026', true, 8],
      ['Oct 2026', false, 0],
    ])
  })
  it('counts today in a habit rate only once it is done', () => {
    const d = fresh('2026-11-09')
    const wake = d.habits.find((h) => h.id === 'wake')!
    d.habitLogs[`wake|2026-11-09`] = { habitId: 'wake', date: '2026-11-09', value: 1, done: true, note: '' }
    expect(habitRateSoFar(snap(d), wake, 30, '2026-11-10')).toEqual({ done: 1, total: 1, pct: 100 })
    d.habitLogs[`wake|2026-11-10`] = { habitId: 'wake', date: '2026-11-10', value: 1, done: true, note: '' }
    expect(habitRateSoFar(snap(d), wake, 30, '2026-11-10')).toEqual({ done: 2, total: 2, pct: 100 })
  })
  it('gives progress hints for locked achievements', () => {
    const d = fresh()
    d.runs.push(run('2026-11-05', 12.5))
    const fmt = (km: number) => `${km} km`
    expect(achievementProgress(snap(d), 'km50', fmt, '2026-11-20')).toEqual({ text: '12.5 km of 50 km', pct: 25 })
    expect(achievementProgress(snap(d), 'gym10', fmt, '2026-11-20')?.text).toBe('0 of 10 sessions')
    expect(achievementProgress(snap(d), 'hyrox1', fmt, '2026-11-20')).toBeNull()
  })
})
