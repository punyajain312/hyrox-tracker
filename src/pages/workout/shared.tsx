// Helpers shared by the workout and running pages (Workouts, WorkoutSession,
// WorkoutHistory, WorkoutPlan, Running, RunEditor).
import { Dumbbell, Footprints, PersonStanding, Zap, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { formatDuration, fromISO, toISO } from '../../lib/dates'
import { longRunKm, runsOn, sessionsFor, type SessionState } from '../../lib/logic'
import type { AppData, ExerciseTemplate, ISODate, RunLog, RunType, SessionKind, SessionTemplate, Settings, WorkoutLog } from '../../lib/types'
import { distance } from '../../lib/units'
import { Badge, cx, EmptyState, PageHeader, type Tone } from '../../ui'

export type RepsUnit = ExerciseTemplate['repsUnit']

// ------------------------------------------------------------------ dates

export function isISODate(s: string | null | undefined): s is string {
  return Boolean(s && /^\d{4}-\d{2}-\d{2}$/.test(s) && toISO(fromISO(s)) === s)
}

// ----------------------------------------------------------------- states

export const STATE_LABEL: Record<SessionState, string> = {
  done: 'Done',
  'in-progress': 'In progress',
  missed: 'Missed',
  upcoming: 'Upcoming',
  todo: 'To do',
}
export const STATE_TONE: Record<SessionState, Tone> = {
  done: 'done',
  'in-progress': 'remind',
  missed: 'miss',
  upcoming: 'text',
  todo: 'text',
}

export function StateBadge({ state }: { state: SessionState }) {
  return <Badge tone={STATE_TONE[state]}>{STATE_LABEL[state]}</Badge>
}

// Anything recorded in a workout log beyond the prefilled plan.
export function hasActivity(w: WorkoutLog): boolean {
  return Boolean(
    w.completed ||
      w.startedAt ||
      w.durationMin ||
      w.notes.trim() ||
      w.exercises.some((e) => e.done || e.sets.some((s) => s.done)) ||
      w.rounds.some((r) => r.done || r.durationS != null || r.items.some((i) => i.done)),
  )
}

// The state of a log on its own (used when its session is no longer in the plan).
export function logState(w: WorkoutLog, now: ISODate): SessionState {
  if (w.completed) return 'done'
  if (hasActivity(w)) return 'in-progress'
  if (w.date < now) return 'missed'
  if (w.date > now) return 'upcoming'
  return 'todo'
}

// ------------------------------------------------------------- exercises

export const REPS_UNITS: { value: RepsUnit; label: string }[] = [
  { value: 'reps', label: 'Reps' },
  { value: 'reps each leg', label: 'Reps each leg' },
  { value: 'steps', label: 'Steps' },
  { value: 'm', label: 'Metres' },
  { value: 's', label: 'Seconds' },
  { value: 'min', label: 'Minutes' },
]

export const formatTarget = (sets: number, reps: number, unit: RepsUnit) => `${sets} × ${reps} ${unit}`

export function repsColumnLabel(unit: RepsUnit): string {
  switch (unit) {
    case 'reps each leg':
      return 'Reps / leg'
    case 'steps':
      return 'Steps'
    case 'm':
      return 'Metres'
    case 's':
      return 'Seconds'
    case 'min':
      return 'Minutes'
    default:
      return 'Reps'
  }
}

export const repsStep = (unit: RepsUnit) => (unit === 'm' || unit === 's' ? 5 : 1)

export function workoutProgress(w: WorkoutLog) {
  const sets = w.exercises.flatMap((e) => e.sets)
  return {
    setsDone: sets.filter((s) => s.done).length,
    setsTotal: sets.length,
    roundsDone: w.rounds.filter((r) => r.done).length,
    roundsTotal: w.rounds.length,
  }
}

export function progressText(w: WorkoutLog): string {
  const p = workoutProgress(w)
  if (w.kind === 'hyrox' || (p.roundsTotal && !p.setsTotal)) return `${p.roundsDone} of ${p.roundsTotal} rounds`
  return `${p.setsDone} of ${p.setsTotal} sets`
}

// Heaviest weight lifted in a log: sets ticked done, or every set once the
// workout is marked complete (weights are prefilled, so untouched sets of an
// unfinished workout do not count).
export function heaviestKg(w: WorkoutLog): number | null {
  let best: number | null = null
  for (const e of w.exercises) {
    for (const s of e.sets) {
      if ((s.done || w.completed) && s.weightKg != null && (best == null || s.weightKg > best)) best = s.weightKg
    }
  }
  return best
}

// ---------------------------------------------------------------- sessions

const KIND_ICON: Record<SessionKind, LucideIcon> = { gym: Dumbbell, run: Footprints, hyrox: Zap, mobility: PersonStanding }
export const KIND_LABEL: Record<SessionKind, string> = { gym: 'Gym', run: 'Run', hyrox: 'HYROX', mobility: 'Mobility' }

export function KindIcon({ kind, className = 'size-[18px]' }: { kind: SessionKind; className?: string }) {
  const Icon = KIND_ICON[kind] ?? Dumbbell
  return <Icon className={className} strokeWidth={2} aria-hidden />
}

// A tinted square holding a session icon.
export function KindTile({ kind, tone = 'workout', className }: { kind: SessionKind; tone?: Tone; className?: string }) {
  const tint: Partial<Record<Tone, string>> = {
    done: 'bg-done/15 text-done',
    workout: 'bg-workout/15 text-workout',
    remind: 'bg-remind/15 text-remind',
    miss: 'bg-miss/10 text-miss',
    rest: 'bg-rest/20 text-faint',
  }
  return (
    <span className={cx('flex size-10 shrink-0 items-center justify-center rounded-xl', tint[tone] ?? 'bg-surface2 text-muted', className)}>
      <KindIcon kind={kind} />
    </span>
  )
}

export const RUN_TYPES: { value: RunType; label: string }[] = [
  { value: 'interval', label: 'Interval' },
  { value: 'easy', label: 'Easy' },
  { value: 'long', label: 'Long' },
  { value: 'other', label: 'Other' },
]
export const RUN_TYPE_LABEL: Record<RunType, string> = { interval: 'Interval', easy: 'Easy', long: 'Long', other: 'Other' }

// The run that fulfils a planned run session: one logged for it, or else a
// run that day logged without naming a session, when that day has only one
// run session (the same rule as isSessionDone in logic.ts).
export function runForSession(data: AppData, date: ISODate, t: SessionTemplate): RunLog | undefined {
  const runs = runsOn(data, date)
  const own = runs.find((r) => r.templateId === t.id)
  if (own) return own
  if (sessionsFor(data, date).filter((x) => x.kind === 'run').length !== 1) return undefined
  return runs.find((r) => r.templateId === null)
}

export function sessionHref(data: AppData, date: ISODate, t: SessionTemplate): string {
  if (t.kind === 'run') {
    const run = runForSession(data, date, t)
    return run ? `#/running/${encodeURIComponent(run.id)}` : `#/running/new?date=${date}&template=${encodeURIComponent(t.id)}`
  }
  return `#/workouts/${date}/${encodeURIComponent(t.id)}`
}

// One plain line describing what a session asks for on a date.
export function planLine(data: AppData, t: SessionTemplate, date: ISODate, s: Pick<Settings, 'distanceUnit'>): string {
  if (t.kind === 'run') {
    const km = longRunKm(data, t, date)
    if (t.runType === 'long' && km != null) return `${distance(km, s)} this week`
    if (t.runType === 'interval' && t.intervals) return `${t.intervals.count} × ${t.intervals.distanceM} m · ${formatDuration(t.intervals.recoveryS)} recovery`
    if (t.targetMinutes) return `${t.targetMinutes[0]}–${t.targetMinutes[1]} min at an easy pace`
    if (km != null) return `${distance(km, s)} this week`
    return t.runType ? `${RUN_TYPE_LABEL[t.runType]} run` : 'Run'
  }
  if (t.kind === 'hyrox') return `${t.rounds ?? 3} rounds · ${t.exercises.length} stations`
  return `${t.exercises.length} ${t.exercises.length === 1 ? 'exercise' : 'exercises'}`
}

// --------------------------------------------------------------- numbers

export const trimNum = (n: number, digits = 2) => String(Math.round(n * 10 ** digits) / 10 ** digits)

// Split times: "3:20" or "1:03:20", or plain seconds ("200").
export function parseSplitTime(text: string): number | null {
  const t = text.trim()
  if (!t) return null
  if (/^\d+(\.\d+)?$/.test(t)) return Math.round(Number(t))
  if (!/^\d+(:\d{1,2}){1,2}(\.\d+)?$/.test(t)) return null
  const parts = t.split(':').map(Number)
  if (parts.some((p) => !Number.isFinite(p))) return null
  return Math.round(parts.length === 2 ? parts[0] * 60 + parts[1] : parts[0] * 3600 + parts[1] * 60 + parts[2])
}

// ------------------------------------------------------------------ links

export type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'workout' | 'done'

// The same look as <Button>, for <a> links.
export function btnClass(variant: BtnVariant = 'secondary', size: 'sm' | 'md' | 'lg' = 'md') {
  return cx(
    'inline-flex select-none items-center justify-center gap-2 rounded-xl font-medium transition active:scale-[.97]',
    size === 'sm' && 'h-9 px-3 text-sm',
    size === 'md' && 'h-11 px-4 text-[15px]',
    size === 'lg' && 'h-12 px-5 text-base',
    variant === 'primary' && 'bg-text text-bg hover:opacity-90',
    variant === 'secondary' && 'border border-line bg-surface2 text-text hover:border-faint/60',
    variant === 'ghost' && 'text-muted hover:bg-surface2 hover:text-text',
    variant === 'danger' && 'bg-miss/15 text-miss hover:bg-miss/25',
    variant === 'workout' && 'bg-workout text-[#06131f] hover:opacity-90',
    variant === 'done' && 'bg-done text-[#04170f] hover:opacity-90',
  )
}

export function LinkButton({ href, variant, size, icon, children, className, label }: { href: string; variant?: BtnVariant; size?: 'sm' | 'md' | 'lg'; icon?: ReactNode; children?: ReactNode; className?: string; label?: string }) {
  return (
    <a href={href} aria-label={label} title={label} className={cx(btnClass(variant, size), className)}>
      {icon}
      {children}
    </a>
  )
}

export function NotFound({ title, text, backTo, backLabel }: { title: string; text: string; backTo: string; backLabel: string }) {
  return (
    <>
      <PageHeader title={title} backTo={backTo} />
      <EmptyState title={title} text={text} action={<LinkButton href={'#' + backTo}>{backLabel}</LinkButton>} />
    </>
  )
}

// A small number tile that fits three across on a phone.
export function MiniStat({ label, value, hint, tone, className }: { label: string; value: ReactNode; hint?: ReactNode; tone?: 'done' | 'workout' | 'remind'; className?: string }) {
  return (
    <div className={cx('card min-w-0 px-3.5 py-3', className)}>
      <div className="truncate text-xs text-muted">{label}</div>
      <div className={cx('mt-0.5 truncate text-lg font-semibold tabular-nums tracking-tight', tone === 'done' ? 'text-done' : tone === 'workout' ? 'text-workout' : tone === 'remind' ? 'text-remind' : 'text-text')}>{value}</div>
      {hint && <div className="truncate text-[11.5px] text-faint">{hint}</div>}
    </div>
  )
}

// ------------------------------------------------------------------ hooks

// Date.now(), refreshed every `ms` while `active`.
export function useNow(active: boolean, ms = 1000): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return
    setNow(Date.now())
    const id = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(id)
  }, [active, ms])
  return now
}

// Text that is typed locally and saved a moment after typing stops (and on
// blur or unmount), so each keystroke does not rewrite the whole store.
export function useCommittedText(value: string, commit: (v: string) => void, delay = 600) {
  const [text, setText] = useState(value)
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null)
  const latest = useRef({ text: value, commit })
  latest.current.commit = commit
  useEffect(() => {
    if (!pending.current) {
      setText(value)
      latest.current.text = value
    }
  }, [value])
  const flush = () => {
    if (!pending.current) return
    clearTimeout(pending.current)
    pending.current = null
    latest.current.commit(latest.current.text)
  }
  useEffect(
    () => () => {
      if (pending.current) {
        clearTimeout(pending.current)
        pending.current = null
        latest.current.commit(latest.current.text)
      }
    },
    [],
  )
  const onChange = (v: string) => {
    setText(v)
    latest.current.text = v
    if (pending.current) clearTimeout(pending.current)
    pending.current = setTimeout(() => {
      pending.current = null
      latest.current.commit(latest.current.text)
    }, delay)
  }
  return { text, onChange, flush }
}
