// The app's data as small records for syncing (see server/PROTOCOL.md).
// Pure functions only: split data into records, apply incoming changes, and
// fingerprint records so the sync engine can tell what changed.
import type { AppData, DayPlan, Habit, Reminder, RunLog, SessionTemplate, Settings } from './types'

export type Collection =
  | 'settings'
  | 'habit'
  | 'habitLog'
  | 'template'
  | 'dayplan'
  | 'workout'
  | 'run'
  | 'day'
  | 'journal'
  | 'reminder'
  | 'achievement'

export const COLLECTIONS: Collection[] = ['settings', 'habit', 'habitLog', 'template', 'dayplan', 'workout', 'run', 'day', 'journal', 'reminder', 'achievement']

export interface Rec {
  c: Collection
  id: string
  data: unknown
}

// A change as sent to and received from the server.
export interface Change {
  c: Collection
  id: string
  data: unknown | null
  t: number
  d: boolean
}

export const recKey = (c: Collection, id: string) => `${c}:${id}`
export function splitKey(key: string): { c: Collection; id: string } {
  const i = key.indexOf(':')
  return { c: key.slice(0, i) as Collection, id: key.slice(i + 1) }
}

// Settings that belong to this device only: notification permission is
// granted per browser.
const DEVICE_ONLY: (keyof Settings)[] = ['notificationsEnabled']

// Settings where "missing" has a meaning (training on, setup done). A record
// without them must clear them here too; otherwise a new device's first-run
// values (training off, setup pending) would survive the merge and be synced
// back into an existing account.
const ABSENT_MEANS_DEFAULT: (keyof Settings)[] = ['training', 'onboarding']

export function toRecords(data: AppData): Map<string, Rec> {
  const out = new Map<string, Rec>()
  const put = (c: Collection, id: string, value: unknown) => out.set(recKey(c, id), { c, id, data: value })
  const settings: Partial<Settings> = { ...data.settings }
  for (const k of DEVICE_ONLY) delete settings[k]
  put('settings', 'settings', settings)
  for (const h of data.habits) put('habit', h.id, h)
  for (const [k, v] of Object.entries(data.habitLogs)) put('habitLog', k, v)
  for (const t of data.templates) put('template', t.id, t)
  data.week.forEach((p, i) => put('dayplan', String(i), p))
  for (const [k, v] of Object.entries(data.workouts)) put('workout', k, v)
  for (const r of data.runs) put('run', r.id, r)
  for (const [k, v] of Object.entries(data.days)) put('day', k, v)
  for (const [k, v] of Object.entries(data.journal)) put('journal', k, v)
  for (const r of data.reminders) put('reminder', r.id, r)
  for (const [k, v] of Object.entries(data.achievements)) put('achievement', k, { date: v })
  return out
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

function upsertById<T extends { id: string }>(list: T[], item: T): void {
  const i = list.findIndex((x) => x.id === item.id)
  if (i >= 0) list[i] = item
  else list.push(item)
}

function removeById<T extends { id: string }>(list: T[], id: string): T[] {
  return list.filter((x) => x.id !== id)
}

// Apply changes from the server to a draft of the data. Changes that do not
// have the shape their collection needs are skipped rather than allowed to
// corrupt the data.
export function applyChanges(draft: AppData, changes: Change[]): void {
  let runsTouched = false
  for (const ch of changes) {
    const del = ch.d || ch.data == null
    const v = ch.data
    switch (ch.c) {
      case 'settings':
        if (!del && isObj(v)) {
          const keep: Partial<Settings> = {}
          for (const k of DEVICE_ONLY) (keep as Record<string, unknown>)[k] = draft.settings[k]
          const next: Settings = { ...draft.settings, ...(v as Partial<Settings>), ...keep }
          for (const k of ABSENT_MEANS_DEFAULT) if (!(k in v)) delete next[k]
          draft.settings = next
        }
        break
      case 'habit':
        if (del) draft.habits = removeById(draft.habits, ch.id)
        else if (isObj(v) && v.id === ch.id) upsertById(draft.habits, v as unknown as Habit)
        break
      case 'template':
        if (del) draft.templates = removeById(draft.templates, ch.id)
        else if (isObj(v) && v.id === ch.id) upsertById(draft.templates, v as unknown as SessionTemplate)
        break
      case 'run':
        runsTouched = true
        if (del) draft.runs = removeById(draft.runs, ch.id)
        else if (isObj(v) && v.id === ch.id) upsertById(draft.runs, v as unknown as RunLog)
        break
      case 'reminder':
        if (del) draft.reminders = removeById(draft.reminders, ch.id)
        else if (isObj(v) && v.id === ch.id) upsertById(draft.reminders, v as unknown as Reminder)
        break
      case 'dayplan': {
        const i = Number(ch.id)
        if (!del && Number.isInteger(i) && i >= 0 && i < 7 && isObj(v)) draft.week[i] = v as unknown as DayPlan
        break
      }
      case 'habitLog':
      case 'workout':
      case 'day':
      case 'journal': {
        const map = (ch.c === 'habitLog' ? draft.habitLogs : ch.c === 'workout' ? draft.workouts : ch.c === 'day' ? draft.days : draft.journal) as Record<string, unknown>
        if (del) delete map[ch.id]
        else if (isObj(v)) map[ch.id] = v
        break
      }
      case 'achievement':
        if (del) delete draft.achievements[ch.id]
        else if (isObj(v) && typeof v.date === 'string') draft.achievements[ch.id] = v.date
        break
    }
  }
  if (runsTouched) draft.runs.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.createdAt - a.createdAt))
}

// JSON with object keys sorted, so the same record always gives the same
// text whatever order its keys arrived in (Postgres jsonb reorders them).
export function stableStringify(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v) ?? 'null'
  if (Array.isArray(v)) return '[' + v.map(stableStringify).join(',') + ']'
  const o = v as Record<string, unknown>
  return (
    '{' +
    Object.keys(o)
      .filter((k) => o[k] !== undefined)
      .sort()
      .map((k) => JSON.stringify(k) + ':' + stableStringify(o[k]))
      .join(',') +
    '}'
  )
}

// cyrb53: a fast 53-bit string hash. Used only to notice changes.
export function hash(text: string): number {
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return 4294967296 * (2097151 & h2) + (h1 >>> 0)
}

export const fingerprint = (data: unknown) => hash(stableStringify(data))

// Records that differ from the last known fingerprints (`shadow`), as
// changes stamped `t`. Updates `shadow` to match.
export function diffAgainst(records: Map<string, Rec>, shadow: Record<string, number>, t: number): Change[] {
  const out: Change[] = []
  for (const [key, r] of records) {
    const f = fingerprint(r.data)
    if (shadow[key] !== f) {
      out.push({ c: r.c, id: r.id, data: r.data, t, d: false })
      shadow[key] = f
    }
  }
  for (const key of Object.keys(shadow)) {
    if (!records.has(key)) {
      const { c, id } = splitKey(key)
      out.push({ c, id, data: null, t, d: true })
      delete shadow[key]
    }
  }
  return out
}
