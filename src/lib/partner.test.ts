import { describe, expect, it } from 'vitest'
import { workoutKey } from './logic'
import { buildShare } from './partner'
import { withBuiltIns } from './testData'

const TUE = '2026-12-15' // week of Mon 14 Dec
const SAT = '2026-12-19'

describe('partner summary', () => {
  it('summarises the week and shares nothing private', () => {
    const d = withBuiltIns()
    d.settings.name = 'Punya'
    d.settings.planStart = '2026-12-14'
    for (const h of d.habits) h.createdAt = '2026-12-01' // existed before the test week, whatever today is
    d.habitLogs[`wake|${TUE}`] = { habitId: 'wake', date: TUE, value: 1, done: true, note: 'SECRET-NOTE' }
    d.journal[TUE] = { date: TUE, text: 'SECRET-JOURNAL', mood: null, updatedAt: 1 } as never
    d.workouts[workoutKey('2026-12-13', 'hyrox')] = {
      id: workoutKey('2026-12-13', 'hyrox'), date: '2026-12-13', templateId: 'hyrox', kind: 'hyrox', title: '', startedAt: null, durationMin: 40, completed: true, rpe: 7, notes: 'SECRET-WORKOUT', exercises: [], updatedAt: 1,
      rounds: [1, 2, 3].map((i) => ({ index: i, items: [], durationS: 600, restS: 120, done: i < 3 })),
    }
    d.runs.push({ id: 'r1', date: TUE, type: 'easy', distanceKm: 5.2, durationS: 1800, intervals: [], notes: 'SECRET-RUN', templateId: null, createdAt: 1 })

    const s = buildShare(d, TUE)
    expect(s.name).toBe('Punya')
    expect(s.week.map((x) => x.date)).toEqual(['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20'])
    expect(s.week[0].sessions).toEqual([]) // Monday rest
    expect(s.week[5].sessions.map((x) => x.kind)).toEqual(['hyrox'])
    expect(s.week[5].habitPct).toBeNull() // future
    expect(s.sessions.planned).toBe(s.week.reduce((n, x) => n + x.sessions.length, 0))
    expect(s.runKm).toBe(5.2)
    expect(s.lastRun).toEqual({ date: TUE, km: 5.2, durationS: 1800 })
    expect(s.hyrox).toEqual({ date: '2026-12-13', rounds: 3, roundsDone: 2, workS: 1800, rpe: 7 })
    expect(s.habitsToday.done).toBe(1)

    const json = JSON.stringify(s)
    expect(json).not.toMatch(/SECRET/)
    for (const h of d.habits) expect(json).not.toContain(h.name)
    expect(json.length).toBeLessThan(16 * 1024)
  })

  it('works with an empty new account', () => {
    const s = buildShare({ ...withBuiltIns(), habits: [] }, SAT)
    expect(s.habitsToday).toEqual({ done: 0, total: 0 })
    expect(s.hyrox).toBeNull()
    expect(s.lastRun).toBeNull()
  })
})
