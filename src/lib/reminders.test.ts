import { describe, expect, it } from 'vitest'
import { withBuiltIns } from './testData'
import { workoutKey } from './logic'
import { dueReminders, parseTime } from './reminders'
import type { AppData } from './types'

// Tuesday 10 November 2026, local time.
const at = (h: number, m: number) => new Date(2026, 10, 10, h, m)
const ids = (d: AppData, now: Date) => dueReminders(d, now).map((r) => r.id)

describe('reminders', () => {
  it('reads times', () => {
    expect(parseTime('06:30')).toBe(390)
    expect(parseTime('7:05')).toBe(425)
    expect(parseTime('25:00')).toBeNull()
    expect(parseTime('noon')).toBeNull()
  })
  it('fires from its time until an hour later', () => {
    const d = withBuiltIns()
    expect(ids(d, at(10, 59))).toEqual([])
    expect(ids(d, at(11, 0))).toEqual(['r-water1'])
    expect(ids(d, at(12, 0))).toEqual(['r-water1'])
    expect(ids(d, at(12, 1))).toEqual([])
  })
  it('fires once a day', () => {
    const d = withBuiltIns()
    d.reminderFired['r-water1'] = '2026-11-10'
    expect(ids(d, at(11, 5))).toEqual([])
  })
  it('respects the on/off switch and the days', () => {
    const d = withBuiltIns()
    d.reminders.find((r) => r.id === 'r-water1')!.enabled = false
    expect(ids(d, at(11, 5))).toEqual([])
    // The run reminder is set for Wed, Fri and Sun only.
    expect(ids(withBuiltIns(), at(6, 50))).toEqual(['r-morning'])
  })
  it('stays quiet once the job is done', () => {
    const d = withBuiltIns()
    d.days['2026-11-10'] = { date: '2026-11-10', waterMl: 3000, sleepHours: null }
    expect(ids(d, at(11, 5))).toEqual([])

    const g = withBuiltIns()
    expect(ids(g, at(17, 40))).toEqual(['r-gym'])
    g.workouts[workoutKey('2026-11-10', 'lower')] = {
      id: workoutKey('2026-11-10', 'lower'),
      date: '2026-11-10',
      templateId: 'lower',
      kind: 'gym',
      title: 'Lower',
      startedAt: null,
      durationMin: 50,
      completed: true,
      notes: '',
      exercises: [],
      rounds: [],
      updatedAt: 0,
    }
    expect(ids(structuredClone(g), at(17, 40))).toEqual([])
  })
})
