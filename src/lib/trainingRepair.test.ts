import { describe, expect, it } from 'vitest'
import { trainingWronglyHidden } from './logic'
import { withBuiltIns } from './testData'

describe('trainingWronglyHidden', () => {
  const data = (patch: (d: ReturnType<typeof withBuiltIns>) => void) => {
    const d = withBuiltIns()
    patch(d)
    return d
  }
  const history = (d: ReturnType<typeof withBuiltIns>) =>
    d.runs.push({ id: 'r', date: '2026-12-10', type: 'easy', distanceKm: 5, durationS: 1800, intervals: [], notes: '', templateId: null, createdAt: 1 })

  it('is true for an account with training history that got switched off', () => {
    expect(trainingWronglyHidden(data((d) => { d.settings.training = false; history(d) }))).toBe(true)
  })
  it('respects a deliberate off', () => {
    expect(trainingWronglyHidden(data((d) => { d.settings.training = false; d.settings.trainingChosen = true; history(d) }))).toBe(false)
  })
  it('leaves a new habit-only user alone', () => {
    expect(trainingWronglyHidden(data((d) => { d.settings.training = false }))).toBe(false)
  })
  it('does nothing when training is on', () => {
    expect(trainingWronglyHidden(data(history))).toBe(false)
  })
})
