// Small display helpers shared by the Analytics and Calendar pages.
import { Dumbbell, Footprints, PersonStanding, Zap } from 'lucide-react'
import { formatShort, fromISO, today } from '../../lib/dates'
import type { SessionState } from '../../lib/logic'
import type { ISODate, SessionKind } from '../../lib/types'
import type { Tone } from '../../ui'

export function KindIcon({ kind, className = 'size-[18px]' }: { kind: SessionKind; className?: string }) {
  const Icon = kind === 'run' ? Footprints : kind === 'hyrox' ? Zap : kind === 'mobility' ? PersonStanding : Dumbbell
  return <Icon className={className} aria-hidden strokeWidth={1.9} />
}

// "Gym 1: Lower body strength" -> "Lower body strength".
export function shortTitle(title: string): string {
  const i = title.indexOf(': ')
  return i >= 0 ? title.slice(i + 2) : title
}

export const SESSION_LABEL: Record<SessionState, string> = {
  done: 'Done',
  'in-progress': 'In progress',
  todo: 'To do',
  missed: 'Missed',
  upcoming: 'Planned',
}

export const SESSION_TONE: Record<SessionState, Tone> = {
  done: 'done',
  'in-progress': 'remind',
  todo: 'text',
  missed: 'miss',
  upcoming: 'rest',
}

// "14 Dec", or "14 Dec 2025" for another year.
export function shortDate(iso: ISODate, now = today()): string {
  return iso.slice(0, 4) === now.slice(0, 4) ? formatShort(iso) : `${formatShort(iso)} ${fromISO(iso).getFullYear()}`
}

export const MOOD_LABEL: Record<1 | 2 | 3 | 4 | 5, string> = { 1: 'Very low', 2: 'Low', 3: 'Okay', 4: 'Good', 5: 'Great' }

export const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`
