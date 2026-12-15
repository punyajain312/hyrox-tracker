import { describe, expect, it } from 'vitest'
import { HABIT_ICONS } from '../ui/icons'
import { defaultData } from './defaults'
import { addTemplates, cleanStart, HABIT_TEMPLATES, isUntouched, ROUTINES, templateById } from './habitTemplates'
import { migrate } from './store'
import { withBuiltIns } from './testData'

let n = 0
const id = () => `h${++n}`

describe('a new start', () => {
  it('has no habits and no reminder about habits it does not have', () => {
    const d = defaultData()
    expect(d.habits).toEqual([])
    expect(d.reminders.map((r) => r.id)).not.toContain('r-morning')
    expect(d.settings.onboarding).toBeUndefined()
  })

  it('never sends existing data into onboarding', () => {
    const old = withBuiltIns() as unknown as Record<string, unknown>
    delete (old.settings as Record<string, unknown>).onboarding
    const m = migrate(old)
    expect(m.settings.onboarding).toBeUndefined()
    expect(m.habits).toHaveLength(10) // an existing user's habits are kept
  })
})

describe('templates', () => {
  it('are well formed', () => {
    const ids = HABIT_TEMPLATES.map((t) => t.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(new Set(HABIT_TEMPLATES.map((t) => t.name.toLowerCase())).size).toBe(ids.length)
    for (const t of HABIT_TEMPLATES) expect(HABIT_ICONS[t.icon], `icon ${t.icon}`).toBeDefined()
    for (const r of ROUTINES) {
      expect(r.habits.length).toBeGreaterThanOrEqual(5)
      for (const h of r.habits) expect(templateById(h), `${r.id}: ${h}`).toBeDefined()
    }
  })

  it('adds habits in order, skips ones already there, and follows the training plan', () => {
    const d = defaultData()
    const added = addTemplates(d, ['workout-plan', 'run-plan', 'read-10', 'read-10'], '2026-12-15', id)
    expect(added).toBe(3)
    expect(d.habits.map((h) => h.name)).toEqual(['Follow my workout plan', 'Complete my running session', 'Read 10 pages'])
    expect(d.habits.map((h) => h.order)).toEqual([0, 1, 2])
    expect(d.habits[0]).toMatchObject({ link: 'workout', schedule: { type: 'days', days: [1, 3, 5, 6] }, createdAt: '2026-12-15' })
    expect(d.habits[1]).toMatchObject({ link: 'run', schedule: { type: 'days', days: [2, 4, 6] } })
    expect(d.habits[2]).toMatchObject({ target: 10, unit: 'pages', schedule: { type: 'daily' } })
    // Adding the same routine again adds nothing.
    expect(addTemplates(d, ['read-10'], '2026-12-16', id)).toBe(0)
  })

  it('raises the water and sleep goals a habit needs, never lowers them', () => {
    const d = defaultData()
    d.settings.waterTargetMl = 3000
    d.settings.sleepTargetHours = 9
    addTemplates(d, ROUTINES.find((r) => r.id === '75')!.habits.concat('sleep-8'), '2026-12-15', id)
    expect(d.settings.waterTargetMl).toBe(3800)
    expect(d.settings.sleepTargetHours).toBe(9)
    expect(d.habits).toHaveLength(8)
  })
})

describe('clean start on sign-up', () => {
  it('clears only untouched built-in data', () => {
    const d = withBuiltIns()
    expect(isUntouched(d)).toBe(true)
    cleanStart(d)
    expect(d.habits).toEqual([])
    expect(d.reminders.map((r) => r.id)).not.toContain('r-morning')

    const used = withBuiltIns()
    used.habitLogs['wake|2026-12-14'] = { habitId: 'wake', date: '2026-12-14', value: 1, done: true, note: '' }
    expect(isUntouched(used)).toBe(false)
    const renamed = withBuiltIns()
    renamed.habits[0].name = 'Wake up at 6'
    expect(isUntouched(renamed)).toBe(false)
    const own = withBuiltIns()
    own.habits.push({ ...own.habits[0], id: 'mine', name: 'Guitar' })
    expect(isUntouched(own)).toBe(false)
  })
})

describe('habits first', () => {
  it('starts new users with training off, keeps it on for existing data', async () => {
    const { trainingOn, sessionsFor } = await import('./logic')
    const { buildShare } = await import('./partner')
    const old = withBuiltIns()
    expect(trainingOn(old)).toBe(true) // no flag: data from before the switch
    expect(sessionsFor(old, '2026-12-15').length).toBeGreaterThan(0)

    const fresh = withBuiltIns()
    cleanStart(fresh)
    expect(trainingOn(fresh)).toBe(false)
    expect(sessionsFor(fresh, '2026-12-15')).toEqual([])
    const share = buildShare(fresh, '2026-12-15')
    expect(share.training).toBe(false)
    expect(share.sessions).toEqual({ done: 0, planned: 0 })
    expect(share.habitsWeek).toEqual({ done: 0, total: 0 })
  })
})
