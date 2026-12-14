// Every saved workout, newest first, plus the heaviest weight per session for
// any exercise over time.
import { ChevronRight, History, TrendingUp } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { PageProps } from '../App'
import { formatShort, fromISO, monthLabel, startOfMonth, today, weekdayOf, WEEKDAYS_SHORT } from '../lib/dates'
import { useData } from '../lib/store'
import type { AppData, ExerciseLog, ISODate, WorkoutLog } from '../lib/types'
import { minutes, weight, weightValue } from '../lib/units'
import { LineChart } from '../ui/charts'
import { Badge, cx, EmptyState, PageHeader, Segmented, Select } from '../ui'
import { hasActivity, heaviestKg, KindTile, LinkButton, logState, MiniStat, progressText, StateBadge, type RepsUnit } from './workout/shared'

interface ExercisePoint {
  date: ISODate
  workoutId: string
  templateId: string
  bestKg: number | null
  bestReps: number | null // reps of the heaviest set (or the most reps when no weight)
  sets: number
  unit: RepsUnit
}

interface ExerciseSeries {
  key: string
  name: string
  points: ExercisePoint[] // oldest first
  hasWeight: boolean
}

// Sets that count: ticked done, or all of them once the workout is complete.
function countedSets(w: WorkoutLog, e: ExerciseLog) {
  return e.sets.filter((s) => s.done || w.completed)
}

function buildSeries(logs: WorkoutLog[]): ExerciseSeries[] {
  const map = new Map<string, ExerciseSeries>()
  const ordered = [...logs].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.updatedAt - b.updatedAt))
  for (const w of ordered) {
    for (const e of w.exercises) {
      const sets = countedSets(w, e)
      if (!sets.length) continue
      const key = e.name.trim().toLowerCase()
      if (!key) continue
      let series = map.get(key)
      if (!series) {
        series = { key, name: e.name.trim(), points: [], hasWeight: false }
        map.set(key, series)
      }
      series.name = e.name.trim() // latest spelling
      const weighted = sets.filter((s) => s.weightKg != null)
      let bestKg: number | null = null
      let bestReps: number | null = null
      if (weighted.length) {
        const top = weighted.reduce((a, b) => ((b.weightKg ?? 0) > (a.weightKg ?? 0) || ((b.weightKg ?? 0) === (a.weightKg ?? 0) && (b.reps ?? 0) > (a.reps ?? 0)) ? b : a))
        bestKg = top.weightKg
        bestReps = top.reps
        series.hasWeight = true
      } else {
        bestReps = sets.reduce<number | null>((m, s) => (s.reps != null && (m == null || s.reps > m) ? s.reps : m), null)
      }
      series.points.push({ date: w.date, workoutId: w.id, templateId: w.templateId, bestKg, bestReps, sets: sets.length, unit: e.repsUnit })
    }
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name))
}

export default function WorkoutHistory(_props: PageProps) {
  const data = useData()
  const now = today()
  const [filter, setFilter] = useState('all')
  const [tab, setTab] = useState<'sessions' | 'progress'>('sessions')

  // Untouched logs for future days are only placeholders, so they are left out.
  const logs = useMemo(
    () =>
      Object.values(data.workouts)
        .filter((w) => w.kind !== 'run' && (w.date <= now || hasActivity(w)))
        .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.updatedAt - a.updatedAt)),
    [data, now],
  )

  const sessionOptions = useMemo(() => {
    const seen = new Map<string, string>()
    for (const w of logs) if (!seen.has(w.templateId)) seen.set(w.templateId, w.title)
    return [{ value: 'all', label: 'All sessions' }, ...[...seen].map(([value, label]) => ({ value, label }))]
  }, [logs])
  const activeFilter = sessionOptions.some((o) => o.value === filter) ? filter : 'all'
  const shown = activeFilter === 'all' ? logs : logs.filter((w) => w.templateId === activeFilter)

  const groups = useMemo(() => {
    const out: { month: string; logs: WorkoutLog[] }[] = []
    for (const w of shown) {
      const m = monthLabel(w.date)
      if (out[out.length - 1]?.month !== m) out.push({ month: m, logs: [] })
      out[out.length - 1].logs.push(w)
    }
    return out
  }, [shown])

  const stats = useMemo(() => {
    const done = logs.filter((w) => w.completed)
    const monthStart = startOfMonth(now)
    return {
      done: done.length,
      minutes: done.reduce((t, w) => t + (w.durationMin ?? 0), 0),
      month: done.filter((w) => w.date >= monthStart && w.date <= now).length,
    }
  }, [logs, now])

  if (!logs.length) {
    return (
      <>
        <PageHeader title="Workout history" backTo="/workouts" />
        <EmptyState
          icon={<History className="size-6" />}
          title="No workouts yet"
          text="Sessions you start or finish show up here with their sets, weights and time."
          action={<LinkButton href="#/workouts">Open this week</LinkButton>}
        />
      </>
    )
  }

  return (
    <>
      <PageHeader title="Workout history" subtitle="Gym, HYROX and mobility sessions" backTo="/workouts" />

      <div className="mb-5 grid grid-cols-3 gap-2.5">
        <MiniStat label="Completed" value={stats.done} hint="sessions" />
        <MiniStat label="This month" value={stats.month} hint="sessions" />
        <MiniStat label="Time" value={stats.minutes ? minutes(stats.minutes) : '–'} hint="completed" />
      </div>

      <Segmented
        label="Show"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'sessions', label: 'Sessions' },
          { value: 'progress', label: 'Exercise progress' },
        ]}
        className="mb-5 w-full lg:hidden"
      />

      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start lg:gap-6">
        <section className={cx(tab !== 'sessions' && 'hidden lg:block')} aria-label="Sessions">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="hidden text-[15px] font-semibold sm:block">Sessions</h2>
            <Select label="Filter by session" value={activeFilter} onChange={setFilter} options={sessionOptions} className="sm:w-64" />
          </div>
          {groups.length === 0 ? (
            <EmptyState title="Nothing logged for this session" text="Pick another session or show all." />
          ) : (
            groups.map((g) => (
              <div key={g.month} className="mb-5">
                <h3 className="mb-2 text-[13px] font-medium text-muted">{g.month}</h3>
                <ul className="flex flex-col gap-2">
                  {g.logs.map((w) => (
                    <li key={w.id}>
                      <LogRow w={w} data={data} now={now} />
                    </li>
                  ))}
                </ul>
              </div>
            ))
          )}
        </section>

        <section className={cx('lg:sticky lg:top-6', tab !== 'progress' && 'hidden lg:block')} aria-label="Exercise progress">
          <ExerciseProgress logs={logs} data={data} />
        </section>
      </div>
    </>
  )
}

function LogRow({ w, data, now }: { w: WorkoutLog; data: AppData; now: ISODate }) {
  const s = data.settings
  const top = heaviestKg(w)
  const state = logState(w, now)
  const meta = [w.durationMin ? minutes(w.durationMin) : null, progressText(w), top != null ? `top ${weight(top, s)}` : null].filter(Boolean).join(' · ')
  return (
    <a href={`#/workouts/${w.date}/${encodeURIComponent(w.templateId)}`} className="card flex items-center gap-3 p-3 transition-colors hover:border-faint/60 active:scale-[.995]">
      <div className="flex w-11 shrink-0 flex-col items-center">
        <span className="text-[11px] font-medium text-muted">{WEEKDAYS_SHORT[weekdayOf(w.date)]}</span>
        <span className="text-lg font-semibold leading-tight tabular-nums">{fromISO(w.date).getDate()}</span>
      </div>
      <KindTile kind={w.kind} tone={state === 'done' ? 'done' : 'workout'} className="hidden sm:flex" />
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <span className="text-[15px] font-medium leading-snug">{w.title}</span>
          <span className="shrink-0 pt-px">
            <StateBadge state={state} />
          </span>
        </div>
        <div className="mt-0.5 text-[13px] tabular-nums text-muted">{meta}</div>
      </div>
      <ChevronRight className="size-4 shrink-0 text-faint" aria-hidden />
    </a>
  )
}

function ExerciseProgress({ logs, data }: { logs: WorkoutLog[]; data: AppData }) {
  const s = data.settings
  const series = useMemo(() => buildSeries(logs), [logs])
  // Default: the most recently logged exercise that has weights.
  const fallback = useMemo(() => {
    let best: ExerciseSeries | undefined
    for (const x of series) {
      if (!x.hasWeight) continue
      if (!best || x.points[x.points.length - 1].date > best.points[best.points.length - 1].date) best = x
    }
    return (best ?? series[0])?.key ?? ''
  }, [series])
  const [picked, setPicked] = useState('')
  const current = series.find((x) => x.key === picked) ?? series.find((x) => x.key === fallback)

  if (!current) {
    return (
      <div className="card p-4">
        <h2 className="text-[15px] font-semibold">Exercise progress</h2>
        <p className="mt-1 text-sm text-muted">Tick off sets in a gym session to see your weights over time.</p>
      </div>
    )
  }

  const unitLabel = current.hasWeight ? s.weightUnit : current.points[current.points.length - 1].unit
  const points = current.hasWeight ? current.points.filter((p) => p.bestKg != null) : current.points.filter((p) => p.bestReps != null)
  const value = (p: ExercisePoint) => (current.hasWeight ? (weightValue(p.bestKg, s) ?? 0) : (p.bestReps ?? 0))
  const chart = points.slice(-20).map((p) => ({ label: formatShort(p.date), value: value(p) }))
  const best = points.length ? Math.max(...points.map(value)) : null
  const first = points[0]
  const last = points[points.length - 1]
  const change = first && last && points.length > 1 ? value(last) - value(first) : null
  const recent = [...current.points].reverse().slice(0, 6)
  const fmt = (v: number) => `${Math.round(v * 10) / 10} ${unitLabel}`
  const bestSet = (p: ExercisePoint) =>
    p.bestKg != null ? `${weight(p.bestKg, s)}${p.bestReps != null ? ` × ${p.bestReps}` : ''}` : p.bestReps != null ? `${p.bestReps} ${p.unit}` : '–'

  return (
    <div className="card p-4">
      <div className="flex items-center gap-2">
        <TrendingUp className="size-[18px] text-workout" aria-hidden />
        <h2 className="text-[15px] font-semibold">Exercise progress</h2>
      </div>
      <div className="mt-3">
        <Select label="Exercise" value={current.key} onChange={setPicked} options={series.map((x) => ({ value: x.key, label: x.name }))} />
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {best != null && <Badge tone="workout">Best {fmt(best)}</Badge>}
        {change != null && first && (
          <Badge tone={change > 0 ? 'done' : change < 0 ? 'miss' : 'text'}>
            {change > 0 ? '+' : ''}
            {fmt(change)} since {formatShort(first.date)}
          </Badge>
        )}
        <Badge>
          {current.points.length} {current.points.length === 1 ? 'session' : 'sessions'}
        </Badge>
      </div>

      <div className="mt-4">
        {chart.length >= 2 ? (
          <LineChart data={chart} tone="workout" height={150} format={fmt} label={current.hasWeight ? `Heaviest weight per session for ${current.name}` : `Best per session for ${current.name}`} />
        ) : (
          <p className="rounded-xl bg-surface2/60 px-3 py-4 text-center text-sm text-muted">Log {current.name.toLowerCase()} once more to see a trend.</p>
        )}
        <p className="mt-2 text-xs text-faint">{current.hasWeight ? 'Heaviest weight in each session.' : `Most ${unitLabel} in a set, per session.`}</p>
      </div>

      <h3 className="mb-1 mt-5 text-[13px] font-medium text-muted">Recent sessions</h3>
      <table className="w-full text-sm">
        <thead className="sr-only">
          <tr>
            <th>Date</th>
            <th>Best set</th>
            <th>Sets</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line/60">
          {recent.map((p) => (
            <tr key={p.workoutId + p.date}>
              <td className="py-2.5">
                <a href={`#/workouts/${p.date}/${encodeURIComponent(p.templateId)}`} className="text-text hover:text-workout">
                  {formatShort(p.date)}
                </a>
              </td>
              <td className="py-2.5 text-right font-medium tabular-nums">{bestSet(p)}</td>
              <td className="w-20 py-2.5 text-right tabular-nums text-muted">
                {p.sets} {p.sets === 1 ? 'set' : 'sets'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
