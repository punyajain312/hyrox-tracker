import { describe, expect, it } from 'vitest'
import { addDays, parseDuration, startOfWeek, toISO, weekdayOf } from './dates'
import { defaultData } from './defaults'
import {
  completion,
  currentStreak,
  habitDone,
  habitKey,
  habitStreak,
  habitsFor,
  isScheduled,
  lastPerformance,
  longRunKm,
  longestStreak,
  personalBests,
  sessionsFor,
  sessionState,
  workoutKey,
} from './logic'
import type { AppData, Habit } from './types'

const MON = '2026-12-14' // a Monday

function fresh(): AppData {
  const d = defaultData()
  d.settings.planStart = MON
  for (const h of d.habits) h.createdAt = '2026-11-01'
  return d
}
const tick = (d: AppData, habitId: string, date: string) => {
  d.habitLogs[habitKey(habitId, date)] = { habitId, date, value: 1, done: true, note: '' }
}
// The app replaces data on every change (results are cached per data object),
// so tests take a fresh copy after editing in place.
const snap = (d: AppData) => structuredClone(d)
const tickAll = (d: AppData, date: string) => {
  for (const { habit } of habitsFor(d, date)) tick(d, habit.id, date)
}

describe('dates', () => {
  it('uses the local calendar date, not UTC', () => {
    const lateEvening = new Date(2026, 11, 14, 23, 30)
    expect(toISO(lateEvening)).toBe('2026-12-14')
  })
  it('counts weekdays from Monday', () => {
    expect(weekdayOf(MON)).toBe(0)
    expect(weekdayOf('2026-12-20')).toBe(6)
    expect(startOfWeek('2026-12-20')).toBe(MON)
  })
  it('reads durations', () => {
    expect(parseDuration('25:30')).toBe(1530)
    expect(parseDuration('1:05:00')).toBe(3900)
    expect(parseDuration('30')).toBe(1800)
    expect(parseDuration('abc')).toBeNull()
  })
})

describe('the preloaded week', () => {
  const d = fresh()
  it('rests on Monday and doubles up on Sunday', () => {
    expect(sessionsFor(d, MON)).toHaveLength(0)
    expect(sessionsFor(d, '2026-12-15').map((t) => t.id)).toEqual(['lower'])
    expect(sessionsFor(d, '2026-12-20').map((t) => t.id)).toEqual(['longrun', 'easygym'])
  })
  it('follows the 8-week long-run progression', () => {
    const t = d.templates.find((x) => x.id === 'longrun')!
    const sundays = Array.from({ length: 9 }, (_, i) => addDays('2026-12-20', i * 7))
    expect(sundays.map((s) => longRunKm(d, t, s))).toEqual([5, 6, 7, 5, 7, 8, 9, 6, 5])
  })
  it('only shows habits scheduled that day', () => {
    const monday = habitsFor(d, MON).map((x) => x.habit.id)
    expect(monday).not.toContain('workout')
    expect(monday).not.toContain('run')
    expect(habitsFor(d, '2026-12-16').map((x) => x.habit.id)).toContain('run')
    expect(habitsFor(d, MON)).toHaveLength(8)
  })
})

describe('linked habits complete themselves', () => {
  it('water, journal, workout and run', () => {
    const d = fresh()
    const h = (id: string) => d.habits.find((x) => x.id === id)!
    d.days[MON] = { date: MON, waterMl: 3000, sleepHours: null }
    expect(habitDone(d, h('water'), MON)).toBe(true)
    d.journal[MON] = { date: MON, mood: 4, day: 'Good', accomplished: '', workout: '', energy: '', improve: '', notes: '', updatedAt: 1 }
    expect(habitDone(d, h('journal'), MON)).toBe(true)

    const tue = '2026-12-15'
    expect(habitDone(d, h('workout'), tue)).toBe(false)
    d.workouts[workoutKey(tue, 'lower')] = {
      id: workoutKey(tue, 'lower'), date: tue, templateId: 'lower', kind: 'gym', title: '', startedAt: null, durationMin: 50,
      completed: true, notes: '', exercises: [], rounds: [], updatedAt: 1,
    }
    expect(habitDone(d, h('workout'), tue)).toBe(true)

    const wed = '2026-12-16'
    expect(habitDone(d, h('run'), wed)).toBe(false)
    d.runs.push({ id: 'r1', date: wed, type: 'interval', distanceKm: 6, durationS: 1800, intervals: [], notes: '', templateId: 'intervals', createdAt: 1 })
    const after = snap(d)
    expect(habitDone(after, h('run'), wed)).toBe(true)
    expect(sessionState(after, wed, after.templates.find((t) => t.id === 'intervals')!, '2026-12-17')).toBe('done')
  })
})

describe('streaks', () => {
  it('runs to yesterday until today reaches the target', () => {
    const d = fresh()
    const t = '2026-12-17'
    for (let i = 1; i <= 3; i++) tickAll(d, addDays(t, -i))
    expect(currentStreak(snap(d), t)).toBe(3)
    tickAll(d, t)
    expect(currentStreak(snap(d), t)).toBe(4)
  })
  it('a day below the target breaks it; the longest is kept', () => {
    const d = fresh()
    const t = '2026-12-20'
    for (let i = 1; i <= 5; i++) tickAll(d, addDays(t, -i - 3)) // 5 good days
    // the 3 days before t are left empty -> broken
    expect(currentStreak(d, t)).toBe(0)
    expect(longestStreak(d, t)).toBeGreaterThanOrEqual(5)
  })
  it('days with nothing scheduled are skipped, not broken', () => {
    const d = fresh()
    // Only a Tue/Thu habit exists.
    const only: Habit = { ...d.habits[0], id: 'tt', schedule: { type: 'days', days: [1, 3] } }
    d.habits = [only]
    tick(d, 'tt', '2026-12-15')
    tick(d, 'tt', '2026-12-17')
    expect(completion(d, '2026-12-16').total).toBe(0)
    expect(currentStreak(d, '2026-12-18')).toBe(2)
    expect(habitStreak(d, only, '2026-12-18')).toBe(2)
  })
  it('weekly habits stop showing once done enough that week', () => {
    const d = fresh()
    const w: Habit = { ...d.habits[0], id: 'w', schedule: { type: 'weekly', timesPerWeek: 2 } }
    d.habits = [w]
    tick(d, 'w', MON)
    tick(d, 'w', '2026-12-15')
    expect(isScheduled(d, w, '2026-12-16')).toBe(false)
    expect(isScheduled(d, w, MON)).toBe(true)
    expect(isScheduled(d, w, '2026-12-21')).toBe(true) // next week
  })
})

describe('workouts and runs', () => {
  it('remembers the last weight used for an exercise', () => {
    const d = fresh()
    d.workouts[workoutKey('2026-12-08', 'lower')] = {
      id: 'a', date: '2026-12-08', templateId: 'lower', kind: 'gym', title: '', startedAt: null, durationMin: 50, completed: true, notes: '',
      exercises: [{ exerciseId: 'squat', name: 'Barbell squats', targetSets: 4, targetReps: 8, repsUnit: 'reps', done: true, note: '',
        sets: [{ reps: 8, weightKg: 60, done: true }, { reps: 8, weightKg: 62.5, done: true }] }],
      rounds: [], updatedAt: 1,
    }
    const last = lastPerformance(d, 'squat', 'Barbell squats', '2026-12-15')
    expect(last).toMatchObject({ date: '2026-12-08', weightKg: 62.5, reps: 8 })
    expect(lastPerformance(d, 'squat', 'Barbell squats', '2026-12-08')).toBeNull()
  })
  it('finds personal bests', () => {
    const d = fresh()
    d.runs = [
      { id: 'a', date: '2026-12-13', type: 'long', distanceKm: 7, durationS: 7 * 360, intervals: [], notes: '', templateId: null, createdAt: 1 },
      { id: 'b', date: '2026-12-16', type: 'interval', distanceKm: 5.5, durationS: 5.5 * 300, intervals: [{ distanceM: 800, timeS: 200 }, { distanceM: 800, timeS: 195 }], notes: '', templateId: null, createdAt: 2 },
    ]
    const pbs = personalBests(d, (k) => `${k} km`, (s) => `${s}s`, (s) => `${s}/km`)
    expect(pbs.find((p) => p.id === 'longest')?.runId).toBe('a')
    expect(pbs.find((p) => p.id === 'pace')?.runId).toBe('b')
    expect(pbs.find((p) => p.id === '800')?.value).toBe('195s')
    expect(pbs.find((p) => p.id === '5k')?.value).toBe('1500s')
  })
})

describe('fixes', () => {
  it('a skipped weekly habit does not lower the day', () => {
    const d = fresh()
    const w: Habit = { ...d.habits[0], id: 'w', schedule: { type: 'weekly', timesPerWeek: 3 } }
    const daily: Habit = { ...d.habits[0], id: 'dd' }
    d.habits = [w, daily]
    tick(d, 'dd', MON)
    expect(completion(snap(d), MON).pct).toBe(100)
    tick(d, 'w', MON)
    expect(completion(snap(d), MON)).toMatchObject({ done: 2, total: 2 })
  })
  it('an unassigned run fills only a single run session', () => {
    const d = fresh()
    d.week[2] = { ...d.week[2], sessionIds: ['intervals', 'easyrun'] }
    d.runs.push({ id: 'x', date: '2026-12-16', type: 'easy', distanceKm: 5, durationS: 1800, intervals: [], notes: '', templateId: null, createdAt: 1 })
    const s = snap(d)
    expect(sessionState(s, '2026-12-16', s.templates.find((t) => t.id === 'easyrun')!, '2026-12-17')).toBe('missed')
  })
})
