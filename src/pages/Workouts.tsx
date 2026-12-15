// The HYROX week: every day of a Monday-to-Sunday week with its planned
// sessions and their state. Past weeks stay browsable for backfilling.
import { CalendarRange, ChevronLeft, ChevronRight, History, MapPin, Moon, Settings2, UsersRound } from 'lucide-react'
import { useMemo } from 'react'
import type { PageProps } from '../App'
import { addDays, daysBetween, formatDuration, formatShort, fromISO, startOfWeek, today, weekDates, weekdayOf, WEEKDAYS_SHORT } from '../lib/dates'
import { kmBetween, longRunKm, paceSecPerKm, planWeek, runsOn, sessionsFor, sessionState, workoutFor, workoutsOn, type SessionState } from '../lib/logic'
import { navigate, useQuery } from '../lib/router'
import { useData } from '../lib/store'
import type { AppData, ISODate, RunLog, SessionTemplate, WorkoutLog } from '../lib/types'
import { distance, minutes, pace } from '../lib/units'
import { Badge, cx, EmptyState, IconButton, PageHeader, ProgressBar } from '../ui'
import { btnClass, hasActivity, isISODate, KindTile, LinkButton, logState, planLine, progressText, RUN_TYPE_LABEL, runForSession, sessionHref, StateBadge } from './workout/shared'

interface SessionItem {
  t: SessionTemplate
  state: SessionState
  href: string
  detail: string
}

interface DayRow {
  date: ISODate
  label: string
  note: string
  items: SessionItem[]
  extraRuns: RunLog[]
  extraWorkouts: WorkoutLog[]
}

function runSummary(r: RunLog, s: AppData['settings']): string {
  return [distance(r.distanceKm, s), r.durationS ? formatDuration(r.durationS) : null, r.durationS ? pace(paceSecPerKm(r), s) : null].filter(Boolean).join(' · ')
}

function buildWeek(data: AppData, weekStart: ISODate, now: ISODate): DayRow[] {
  const s = data.settings
  return weekDates(weekStart).map((date) => {
    const plan = data.week[weekdayOf(date)]
    const sessions = sessionsFor(data, date)
    const usedRuns = new Set<string>()
    const items = sessions.map((t): SessionItem => {
      const state = sessionState(data, date, t, now)
      let detail = planLine(data, t, date, s)
      if (t.kind === 'run') {
        const run = runForSession(data, date, t)
        if (run) {
          usedRuns.add(run.id)
          detail = runSummary(run, s)
        }
      } else {
        const log = workoutFor(data, date, t.id)
        if (log && hasActivity(log)) detail = [progressText(log), log.durationMin ? minutes(log.durationMin) : null].filter(Boolean).join(' · ')
      }
      return { t, state, href: sessionHref(data, date, t), detail }
    })
    const ids = new Set(sessions.map((t) => t.id))
    return {
      date,
      label: plan?.label ?? '',
      note: plan?.note ?? '',
      items,
      extraRuns: runsOn(data, date).filter((r) => !usedRuns.has(r.id)),
      extraWorkouts: workoutsOn(data, date).filter((w) => !ids.has(w.templateId) && w.kind !== 'run' && hasActivity(w)),
    }
  })
}

export default function Workouts(_props: PageProps) {
  const data = useData()
  const query = useQuery()
  const now = today()
  const thisWeek = startOfWeek(now)
  const q = query.get('week')
  const weekStart = isISODate(q) ? startOfWeek(q) : thisWeek
  const weekEnd = addDays(weekStart, 6)
  const s = data.settings

  const days = useMemo(() => buildWeek(data, weekStart, now), [data, weekStart, now])

  const summary = useMemo(() => {
    let total = 0
    let done = 0
    let gym = 0
    let gymDone = 0
    let runs = 0
    let runsDone = 0
    let longKm: number | null = null
    for (const d of days) {
      for (const it of d.items) {
        total++
        const ok = it.state === 'done'
        if (ok) done++
        if (it.t.kind === 'run') {
          runs++
          if (ok) runsDone++
          if (it.t.runType === 'long') longKm = longRunKm(data, it.t, d.date)
        } else {
          gym++
          if (ok) gymDone++
        }
      }
    }
    return { total, done, gym, gymDone, runs, runsDone, longKm, km: kmBetween(data, weekStart, weekEnd) }
  }, [days, data, weekStart, weekEnd])

  const setWeek = (w: ISODate) => navigate(w === thisWeek ? '/workouts' : `/workouts?week=${w}`, { replace: true })
  const beforePlan = daysBetween(s.planStart, weekStart) < 0
  const weekLabel = beforePlan ? 'Before your plan started' : `Week ${planWeek(data, weekStart)} of the plan`
  const range = `${formatShort(weekStart)} – ${formatShort(weekEnd)}`
  const isThisWeek = weekStart === thisWeek

  return (
    <>
      <PageHeader
        title="Workouts"
        subtitle="Your HYROX training week"
        actions={
          <>
            <a href="#/workouts/history" className={cx(btnClass('secondary', 'sm'), 'px-3')}>
              <History className="size-4" aria-hidden />
              History
            </a>
            <a href="#/workouts/plan" className={cx(btnClass('secondary', 'sm'), 'px-3')}>
              <Settings2 className="size-4" aria-hidden />
              Plan
            </a>
          </>
        }
      />

      {/* Week navigation */}
      <div className="card mb-4 flex items-center gap-2 p-1.5">
        <IconButton label="Previous week" onClick={() => setWeek(addDays(weekStart, -7))} className="size-11">
          <ChevronLeft className="size-5" />
        </IconButton>
        <div className="min-w-0 flex-1 text-center">
          <div className="truncate text-[15px] font-semibold">{weekLabel}</div>
          <div className="text-[13px] tabular-nums text-muted">
            {range}
            {isThisWeek && <span className="text-workout"> · This week</span>}
          </div>
        </div>
        <IconButton label="Next week" onClick={() => setWeek(addDays(weekStart, 7))} className="size-11">
          <ChevronRight className="size-5" />
        </IconButton>
      </div>
      {!isThisWeek && (
        <div className="-mt-1 mb-4 flex justify-center">
          <button type="button" onClick={() => setWeek(thisWeek)} className={cx(btnClass('ghost', 'sm'), 'h-11 text-workout')}>
            <CalendarRange className="size-4" aria-hidden /> Back to this week
          </button>
        </div>
      )}

      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start lg:gap-6">
        {/* Week summary (first on phones, right column on desktop) */}
        <aside className="mb-4 lg:sticky lg:top-6 lg:order-2 lg:mb-0">
          <div className="card p-4">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-[15px] font-semibold">{isThisWeek ? 'This week' : 'That week'}</h2>
              <span className="text-sm tabular-nums text-muted">
                <span className="font-semibold text-text">{summary.done}</span> of {summary.total} sessions
              </span>
            </div>
            <ProgressBar value={summary.total ? (summary.done / summary.total) * 100 : 0} tone={summary.total && summary.done === summary.total ? 'done' : 'workout'} className="mt-3" label="Sessions done this week" />
            <dl className="mt-3 grid grid-cols-3 gap-2 text-center lg:grid-cols-1 lg:text-left">
              <div className="rounded-xl bg-surface2/60 px-2 py-2 lg:flex lg:items-center lg:justify-between lg:px-3">
                <dt className="text-xs text-muted">Gym</dt>
                <dd className="text-[15px] font-semibold tabular-nums">
                  {summary.gymDone}/{summary.gym}
                </dd>
              </div>
              <div className="rounded-xl bg-surface2/60 px-2 py-2 lg:flex lg:items-center lg:justify-between lg:px-3">
                <dt className="text-xs text-muted">Runs</dt>
                <dd className="text-[15px] font-semibold tabular-nums">
                  {summary.runsDone}/{summary.runs}
                </dd>
              </div>
              <div className="rounded-xl bg-surface2/60 px-2 py-2 lg:flex lg:items-center lg:justify-between lg:px-3">
                <dt className="text-xs text-muted">Distance</dt>
                <dd className="truncate text-[15px] font-semibold tabular-nums">{distance(summary.km, s, 1)}</dd>
              </div>
            </dl>
            {summary.longKm != null && (
              <p className="mt-3 text-[13px] text-muted">
                Long run this week: <span className="font-medium tabular-nums text-text">{distance(summary.longKm, s)}</span>
              </p>
            )}
          </div>
        </aside>

        <div className="lg:order-1">
          {summary.total === 0 && (
            <div className="mb-3">
              <EmptyState
                icon={<CalendarRange className="size-6" />}
                title="No sessions planned"
                text="Every day this week is a rest day. Add sessions to your week in the plan."
                action={<LinkButton href="#/workouts/plan">Edit plan</LinkButton>}
              />
            </div>
          )}
          <ol className="flex flex-col gap-2.5" aria-label={`Week of ${range}`}>
            {days.map((d) => (
              <DayCard key={d.date} day={d} now={now} data={data} />
            ))}
          </ol>
          <a href="#/workouts/race" className="card mt-3 flex items-center gap-3.5 p-4 transition-colors hover:border-faint/60 active:scale-[.995]">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-remind/15 text-remind">
              <MapPin className="size-5" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-medium">Race prep</span>
              <span className="block text-[13px] text-muted">The 8 stations, your gym substitutes, and what to practise elsewhere</span>
            </span>
            <ChevronRight className="size-5 shrink-0 text-faint" aria-hidden />
          </a>
          <a href="#/partner" className="card mt-3 flex items-center gap-3.5 p-4 transition-colors hover:border-faint/60 active:scale-[.995]">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-workout/15 text-workout">
              <UsersRound className="size-5" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-medium">Partner</span>
              <span className="block text-[13px] text-muted">Your HYROX Doubles partner, or any friend: see each other’s week</span>
            </span>
            <ChevronRight className="size-5 shrink-0 text-faint" aria-hidden />
          </a>
        </div>
      </div>
    </>
  )
}

function DateBlock({ date, isToday, quiet }: { date: ISODate; isToday: boolean; quiet?: boolean }) {
  return (
    <div className={cx('flex w-11 shrink-0 flex-col items-center rounded-xl py-1', isToday ? 'bg-workout/15 text-workout' : quiet ? 'text-faint' : 'text-muted')}>
      <span className="text-[11px] font-medium">{WEEKDAYS_SHORT[weekdayOf(date)]}</span>
      <span className={cx('text-lg font-semibold leading-tight tabular-nums', isToday ? 'text-workout' : quiet ? 'text-faint' : 'text-text')}>{fromISO(date).getDate()}</span>
    </div>
  )
}

function DayCard({ day, now, data }: { day: DayRow; now: ISODate; data: AppData }) {
  const isToday = day.date === now
  const rest = day.items.length === 0
  const s = data.settings
  const extras = day.extraRuns.length + day.extraWorkouts.length

  if (rest && !extras) {
    return (
      <li className={cx('flex items-center gap-3 rounded-card border px-3 py-3', isToday ? 'border-workout/40 bg-surface' : 'border-line/60 bg-surface/40')}>
        <DateBlock date={day.date} isToday={isToday} quiet />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <Moon className="size-4 shrink-0 text-faint" aria-hidden />
            <span className="text-[15px] font-medium text-muted">{day.label || 'Rest day'}</span>
            {isToday && <Badge tone="workout">Today</Badge>}
          </div>
          {day.note && <p className="mt-0.5 text-[13px] text-faint">{day.note}</p>}
        </div>
      </li>
    )
  }

  // One compact card per day: the date, then one row per session. The
  // session page has the full purpose and plan.
  const short = (title: string) => title.replace(/^(Gym|Run)\s*\d+:\s*/i, '')
  return (
    <li className={cx('card flex gap-3 p-3', isToday && 'border-workout/50 shadow-[0_0_24px_-12px_rgb(var(--workout)/0.6)]')} aria-current={isToday ? 'date' : undefined}>
      <DateBlock date={day.date} isToday={isToday} />
      <div className="min-w-0 flex-1 divide-y divide-line/60">
        {day.items.map((it) => (
          <a key={it.t.id} href={it.href} className="group flex min-h-[52px] items-center gap-3 py-2 first:pt-0.5 last:pb-0.5">
            <KindTile kind={it.t.kind} tone={it.state === 'done' ? 'done' : it.state === 'missed' ? 'miss' : 'workout'} className="size-9" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-medium">{short(it.t.title)}</span>
              {it.detail && <span className="block truncate text-[13px] tabular-nums text-faint">{it.detail}</span>}
            </span>
            {/* Upcoming and to-do are the default: only states that tell you something get a badge. */}
            {(it.state === 'done' || it.state === 'in-progress' || it.state === 'missed') && <StateBadge state={it.state} />}
            <ChevronRight className="size-4 shrink-0 text-faint transition-transform group-hover:translate-x-0.5" aria-hidden />
          </a>
        ))}
        {day.extraWorkouts.map((w) => {
          const st = logState(w, now)
          return (
            <a key={w.id} href={`#/workouts/${w.date}/${encodeURIComponent(w.templateId)}`} className="flex min-h-[52px] items-center gap-3 py-2">
              <KindTile kind={w.kind} tone={st === 'done' ? 'done' : 'workout'} className="size-9" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-medium">{short(w.title)}</span>
                <span className="block truncate text-[13px] text-faint">Extra · {progressText(w)}</span>
              </span>
              <StateBadge state={st} />
            </a>
          )
        })}
        {day.extraRuns.map((r) => (
          <a key={r.id} href={`#/running/${encodeURIComponent(r.id)}`} className="flex min-h-[52px] items-center gap-3 py-2">
            <KindTile kind="run" tone="done" className="size-9" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-medium">{RUN_TYPE_LABEL[r.type]} run</span>
              <span className="block truncate text-[13px] tabular-nums text-faint">Extra · {runSummary(r, s)}</span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-faint" aria-hidden />
          </a>
        ))}
        {day.note && <p className="pt-2 text-[12.5px] leading-snug text-faint">{day.note}</p>}
      </div>
    </li>
  )
}
