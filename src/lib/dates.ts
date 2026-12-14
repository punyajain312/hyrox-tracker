// Local-calendar date helpers. Never use toISOString() for a date key: it is
// UTC, so in India a late-evening check-in would land on the wrong day.
import type { ISODate, Weekday } from './types'

export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const
export const WEEKDAYS_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] as const

const pad = (n: number) => String(n).padStart(2, '0')

export function toISO(d: Date): ISODate {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function fromISO(iso: ISODate): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d, 12) // noon: safe from DST edges
}

export function today(): ISODate {
  return toISO(new Date())
}

export function addDays(iso: ISODate, n: number): ISODate {
  const d = fromISO(iso)
  d.setDate(d.getDate() + n)
  return toISO(d)
}

// 0 = Monday ... 6 = Sunday
export function weekdayOf(iso: ISODate): Weekday {
  return ((fromISO(iso).getDay() + 6) % 7) as Weekday
}

export function startOfWeek(iso: ISODate): ISODate {
  return addDays(iso, -weekdayOf(iso))
}

export function weekDates(iso: ISODate): ISODate[] {
  const start = startOfWeek(iso)
  return Array.from({ length: 7 }, (_, i) => addDays(start, i))
}

export function startOfMonth(iso: ISODate): ISODate {
  return iso.slice(0, 8) + '01'
}

export function daysInMonth(iso: ISODate): number {
  const d = fromISO(iso)
  return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
}

export function monthDates(iso: ISODate): ISODate[] {
  const first = startOfMonth(iso)
  return Array.from({ length: daysInMonth(iso) }, (_, i) => addDays(first, i))
}

export function addMonths(iso: ISODate, n: number): ISODate {
  const d = fromISO(startOfMonth(iso))
  d.setMonth(d.getMonth() + n)
  return toISO(d)
}

export function daysBetween(a: ISODate, b: ISODate): number {
  return Math.round((fromISO(b).getTime() - fromISO(a).getTime()) / 86_400_000)
}

export function range(from: ISODate, to: ISODate): ISODate[] {
  const out: ISODate[] = []
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d)
  return out
}

export function formatLong(iso: ISODate): string {
  const d = fromISO(iso)
  return `${WEEKDAYS[weekdayOf(iso)]}, ${d.getDate()} ${MONTHS[d.getMonth()]}`
}

export function formatShort(iso: ISODate): string {
  const d = fromISO(iso)
  return `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`
}

export function monthLabel(iso: ISODate): string {
  const d = fromISO(iso)
  return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`
}

export function greeting(now = new Date()): string {
  const h = now.getHours()
  if (h < 5) return 'Good night'
  if (h < 12) return 'Good morning'
  if (h < 17) return 'Good afternoon'
  return 'Good evening'
}

export function formatDuration(totalS: number): string {
  const s = Math.max(0, Math.round(totalS))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  return h ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`
}

// "25:30", "1:05:00" or "90" (minutes) -> seconds. null when unreadable.
export function parseDuration(text: string): number | null {
  const t = text.trim()
  if (!t) return null
  if (/^\d+(\.\d+)?$/.test(t)) return Math.round(parseFloat(t) * 60)
  const parts = t.split(':').map((p) => Number(p))
  if (parts.some((p) => !Number.isFinite(p) || p < 0)) return null
  if (parts.length === 2) return parts[0] * 60 + parts[1]
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2]
  return null
}
