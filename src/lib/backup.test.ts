import { describe, expect, it } from 'vitest'
import { parseBackup, csvCell, habitHistoryRows, runRows, toCSV, validateBackup } from './backup'
import { withBuiltIns } from './testData'
import { migrate } from './store'

describe('CSV', () => {
  it('quotes only when needed', () => {
    expect(csvCell('plain')).toBe('plain')
    expect(csvCell('a,b')).toBe('"a,b"')
    expect(csvCell('say "hi"')).toBe('"say ""hi"""')
    expect(csvCell('two\nlines')).toBe('"two\nlines"')
    expect(csvCell(' padded')).toBe('" padded"')
    expect(csvCell(null)).toBe('')
    expect(csvCell(undefined)).toBe('')
    expect(csvCell(true)).toBe('true')
    expect(csvCell(3.5)).toBe('3.5')
    expect(csvCell(NaN)).toBe('')
  })
  it('joins rows with CRLF', () => {
    expect(toCSV(['a', 'b'], [[1, 'x,y']])).toBe('a,b\r\n1,"x,y"\r\n')
  })
  it('writes one row per scheduled habit per day', () => {
    const d = withBuiltIns()
    for (const h of d.habits) h.createdAt = '2026-11-01' // a Sunday
    d.habitLogs['read|2026-11-02'] = { habitId: 'read', date: '2026-11-02', value: 20, done: true, note: 'Atomic Habits, "ch. 3"' }
    const rows = habitHistoryRows(d, '2026-11-02')
    expect(rows).toHaveLength(10 + 8) // Sunday has the run and workout habits too
    expect(rows.find((r) => r[0] === '2026-11-02' && r[1] === 'Read for 20 minutes')).toEqual(['2026-11-02', 'Read for 20 minutes', true, 20, 'Atomic Habits, "ch. 3"'])
  })
  it('writes pace in seconds per km', () => {
    const d = withBuiltIns()
    d.runs.push({ id: 'r', date: '2026-11-02', type: 'easy', distanceKm: 5, durationS: 1500, intervals: [], notes: '', templateId: null, createdAt: 0 })
    expect(runRows(d)).toEqual([['2026-11-02', 'easy', 5, 1500, 300, '']])
  })
})

describe('backup import', () => {
  it('round-trips a backup', () => {
    const d = withBuiltIns()
    d.settings.name = 'Punya'
    expect(parseBackup(JSON.stringify(d))).toEqual(migrate(d))
  })
  it('accepts a backup with a byte-order mark', () => {
    expect(parseBackup('﻿' + JSON.stringify(withBuiltIns())).version).toBe(1)
  })
  it('rejects files that are not backups', () => {
    expect(() => parseBackup('not json')).toThrow(/not valid JSON/)
    expect(() => parseBackup('{"foo":1}')).toThrow(/not a Stride backup/)
    expect(() => parseBackup('[]')).toThrow(/not a Stride backup/)
    expect(() => validateBackup({ ...withBuiltIns(), version: 2 })).toThrow(/newer version/)
  })
  it('rejects damaged backups', () => {
    const d = withBuiltIns() as unknown as Record<string, unknown>
    expect(() => validateBackup({ ...d, runs: [{ id: 'x', date: 'yesterday', distanceKm: 5, intervals: [] }] })).toThrow(/damaged: a run/)
    expect(() => validateBackup({ ...d, workouts: undefined })).toThrow(/damaged/)
  })
})
