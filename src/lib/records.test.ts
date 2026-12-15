import { describe, expect, it } from 'vitest'
import { defaultData } from './defaults'
import { withBuiltIns } from './testData'
import { applyChanges, diffAgainst, fingerprint, stableStringify, toRecords, type Change } from './records'
import type { AppData } from './types'

function sample(): AppData {
  const d = defaultData()
  d.settings.name = 'Punya'
  d.settings.notificationsEnabled = true
  d.habitLogs['wake|2026-12-14'] = { habitId: 'wake', date: '2026-12-14', value: 1, done: true, note: 'early' }
  d.workouts['2026-12-15|lower'] = {
    id: '2026-12-15|lower', date: '2026-12-15', templateId: 'lower', kind: 'gym', title: 'Lower', startedAt: null, durationMin: 55, completed: true, notes: '',
    exercises: [{ exerciseId: 'squat', name: 'Barbell squats', targetSets: 4, targetReps: 8, repsUnit: 'reps', done: true, note: '', sets: [{ reps: 8, weightKg: 60, done: true }] }],
    rounds: [], updatedAt: 1,
  }
  d.runs = [
    { id: 'r2', date: '2026-12-16', type: 'interval', distanceKm: 6, durationS: 1800, intervals: [{ distanceM: 800, timeS: 200 }], notes: '', templateId: 'intervals', createdAt: 2 },
    { id: 'r1', date: '2026-12-13', type: 'long', distanceKm: 5, durationS: 1900, intervals: [], notes: '', templateId: null, createdAt: 1 },
  ]
  d.days['2026-12-14'] = { date: '2026-12-14', waterMl: 2500, sleepHours: 7.5 }
  d.journal['2026-12-14'] = { date: '2026-12-14', mood: 4, day: 'good', accomplished: '', workout: '', energy: '', improve: '', notes: '', updatedAt: 1 }
  d.achievements.run5k = '2026-12-13'
  d.week[0] = { ...d.week[0], note: 'Walk only' }
  return d
}

const asChanges = (d: AppData): Change[] => [...toRecords(d).values()].map((r) => ({ c: r.c, id: r.id, data: structuredClone(r.data), t: 1, d: false }))

describe('records', () => {
  it('round-trips the whole data set through records', () => {
    const src = sample()
    const target = defaultData()
    target.habits = []
    target.templates = []
    target.reminders = []
    applyChanges(target, asChanges(src))
    const a = toRecords(src)
    const b = toRecords(target)
    expect([...b.keys()].sort()).toEqual([...a.keys()].sort())
    for (const [k, r] of a) expect(fingerprint(b.get(k)!.data)).toBe(fingerprint(r.data))
  })

  it('keeps device-only settings on the device', () => {
    const local = defaultData()
    local.settings.notificationsEnabled = true
    applyChanges(local, [{ c: 'settings', id: 'settings', data: { ...defaultData().settings, name: 'From phone', notificationsEnabled: false }, t: 1, d: false }])
    expect(local.settings.name).toBe('From phone')
    expect(local.settings.notificationsEnabled).toBe(true)
    expect(toRecords(local).get('settings:settings')!.data).not.toHaveProperty('notificationsEnabled')
  })

  it('applies deletions and skips malformed changes', () => {
    const d = sample()
    applyChanges(d, [
      { c: 'run', id: 'r1', data: null, t: 2, d: true },
      { c: 'habitLog', id: 'wake|2026-12-14', data: null, t: 2, d: true },
      { c: 'habit', id: 'x', data: { id: 'not-x' }, t: 2, d: false }, // id mismatch
      { c: 'dayplan', id: '9', data: { weekday: 9 }, t: 2, d: false }, // out of range
      { c: 'achievement', id: 'km50', data: { nope: 1 }, t: 2, d: false },
    ])
    expect(d.runs.map((r) => r.id)).toEqual(['r2'])
    expect(d.habitLogs['wake|2026-12-14']).toBeUndefined()
    expect(d.habits.find((h) => h.id === 'x')).toBeUndefined()
    expect(d.week).toHaveLength(7)
    expect(d.achievements.km50).toBeUndefined()
  })

  it('keeps runs newest first after a change', () => {
    const d = sample()
    applyChanges(d, [{ c: 'run', id: 'r3', data: { id: 'r3', date: '2026-12-20', type: 'easy', distanceKm: 4, durationS: 1500, intervals: [], notes: '', templateId: null, createdAt: 3 }, t: 1, d: false }])
    expect(d.runs.map((r) => r.id)).toEqual(['r3', 'r2', 'r1'])
  })
})

describe('change detection', () => {
  it('fingerprints ignore key order', () => {
    expect(stableStringify({ b: 1, a: { d: [1, { y: 2, x: 1 }], c: null } })).toBe(stableStringify({ a: { c: null, d: [1, { x: 1, y: 2 }] }, b: 1 }))
    expect(fingerprint({ a: 1, b: 2 })).toBe(fingerprint({ b: 2, a: 1 }))
    expect(fingerprint({ a: 1 })).not.toBe(fingerprint({ a: 2 }))
  })

  it('finds edits and deletions, and nothing when unchanged', () => {
    const d = sample()
    const shadow: Record<string, number> = {}
    const first = diffAgainst(toRecords(d), shadow, 10)
    expect(first.length).toBe(toRecords(d).size)
    expect(diffAgainst(toRecords(d), shadow, 11)).toEqual([])

    const e = structuredClone(d)
    e.runs[0].notes = 'windy'
    delete e.journal['2026-12-14']
    const changes = diffAgainst(toRecords(e), shadow, 12)
    expect(changes.map((c) => `${c.c}:${c.id}:${c.d}`).sort()).toEqual(['journal:2026-12-14:true', 'run:r2:false'])
    expect(changes.every((c) => c.t === 12)).toBe(true)
    expect(diffAgainst(toRecords(e), shadow, 13)).toEqual([])
  })
})

describe('settings merge: fields where missing has a meaning', () => {
  it('an older account record turns a new device back to training on and setup done', () => {
    const local = withBuiltIns()
    local.settings.training = false // a brand-new device
    local.settings.onboarding = 'start'
    const old = { ...withBuiltIns().settings, name: 'Punya' } as Record<string, unknown>
    delete old.training
    delete old.onboarding
    applyChanges(local, [{ c: 'settings', id: 'settings', data: old, t: 2, d: false }])
    expect(local.settings.name).toBe('Punya')
    expect('training' in local.settings).toBe(false) // missing = on
    expect('onboarding' in local.settings).toBe(false) // missing = done
  })

  it('an explicit value still wins', () => {
    const local = withBuiltIns()
    applyChanges(local, [{ c: 'settings', id: 'settings', data: { ...local.settings, training: false, trainingChosen: true }, t: 2, d: false }])
    expect(local.settings.training).toBe(false)
  })
})
