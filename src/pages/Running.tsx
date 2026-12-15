// The running dashboard: today's planned run, weekly and monthly distance
// against goals, trends, personal bests and recent runs.
import { useQuery } from '../lib/router'
import { ChevronRight, Footprints, Plus, Trophy } from 'lucide-react'
import { useMemo } from 'react'
import type { PageProps } from '../App'
import { addDays, addMonths, formatDuration, formatShort, fromISO, MONTHS, startOfMonth, startOfWeek, today, weekdayOf, WEEKDAYS, WEEKDAYS_SHORT } from '../lib/dates'
import { kmBetween, monthKm, paceSecPerKm, personalBests, planWeek, sessionsFor, sessionState, totalKm, weekKm } from '../lib/logic'
import { useData } from '../lib/store'
import type { AppData, ISODate, RunLog, SessionTemplate } from '../lib/types'
import { distance, distanceToKm, distanceValue, pace } from '../lib/units'
import { BarChart, LineChart } from '../ui/charts'
import { Badge, cx, EmptyState, PageHeader, ProgressBar, Section } from '../ui'
import { KindTile, LinkButton, MiniStat, planLine, RUN_TYPE_LABEL, runForSession, StateBadge } from './workout/shared'

export default function Running(_props: PageProps) {
  const data = useData()
  const s = data.settings
  const now = today()
  const query = useQuery()
  const tab = (['overview', 'charts', 'runs'].includes(query.get('tab') ?? '') ? query.get('tab') : 'overview') as 'overview' | 'charts' | 'runs'

  const stats = useMemo(() => {
    const runs = [...data.runs].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.createdAt - a.createdAt))
    const monthStart = startOfMonth(now)
    const monthRuns = runs.filter((r) => r.date >= monthStart && r.date <= now && r.distanceKm > 0 && r.durationS > 0)
    const monthDist = monthRuns.reduce((t, r) => t + r.distanceKm, 0)
    const monthTime = monthRuns.reduce((t, r) => t + r.durationS, 0)
    const thisWeek = startOfWeek(now)
    const weekly = Array.from({ length: 12 }, (_, i) => {
      const ws = addDays(thisWeek, -7 * (11 - i))
      return { label: formatShort(ws), value: distanceValue(kmBetween(data, ws, addDays(ws, 6)), s) }
    })
    const monthly = Array.from({ length: 6 }, (_, i) => {
      const ms = addMonths(monthStart, -(5 - i))
      return { label: `${MONTHS[fromISO(ms).getMonth()].slice(0, 3)}`, value: distanceValue(kmBetween(data, ms, ms.slice(0, 8) + '31'), s) }
    })
    // Seconds per user unit (km or mile).
    const perUnit = distanceToKm(1, s)
    const paceRuns = runs.filter((r) => paceSecPerKm(r) != null).slice(0, 15).reverse()
    const paceTrend = paceRuns.map((r) => ({ label: formatShort(r.date), value: (paceSecPerKm(r) ?? 0) * perUnit }))
    return {
      runs,
      week: weekKm(data, now),
      month: monthKm(data, now),
      total: totalKm(data),
      avgPace: monthDist > 0 ? monthTime / monthDist : null,
      weekly,
      monthly,
      paceTrend,
    }
  }, [data, now, s])

  const bests = useMemo(
    () =>
      personalBests(
        data,
        (km) => distance(km, s),
        (sec) => formatDuration(sec),
        (sec) => pace(sec, s),
      ),
    [data, s],
  )

  const todays = useMemo(() => sessionsFor(data, now).filter((t) => t.kind === 'run'), [data, now])
  const nextRun = useMemo(() => {
    if (todays.length) return null
    for (let i = 1; i <= 7; i++) {
      const d = addDays(now, i)
      const t = sessionsFor(data, d).find((x) => x.kind === 'run')
      if (t) return { date: d, t }
    }
    return null
  }, [data, now, todays.length])

  const weekGoal = s.weeklyRunGoalKm
  const monthGoal = s.monthlyRunGoalKm
  const recent = tab === 'runs' ? stats.runs : stats.runs.slice(0, 3)
  const hasRuns = stats.runs.length > 0
  const fmtDist = (v: number) => `${Math.round(v * 10) / 10} ${s.distanceUnit}`

  return (
    <>
      <PageHeader
        title="Running"
        subtitle={`${distance(stats.week, s, 1)} this week`}
        actions={
          <LinkButton href="#/running/new" variant="workout" icon={<Plus className="size-[18px]" />}>
            Log run
          </LinkButton>
        }
      />

      {/* Three short screens instead of one long one. */}
      <div role="tablist" aria-label="Running sections" className="mb-5 grid grid-cols-3 rounded-xl border border-line bg-surface2 p-1">
        {(
          [
            ['overview', 'Overview'],
            ['charts', 'Charts'],
            ['runs', `All runs${stats.runs.length ? ` (${stats.runs.length})` : ''}`],
          ] as const
        ).map(([id, label]) => (
          <a
            key={id}
            role="tab"
            aria-selected={tab === id}
            href={id === 'overview' ? '#/running' : `#/running?tab=${id}`}
            className={cx('flex h-9 items-center justify-center rounded-lg text-sm font-medium transition-colors', tab === id ? 'bg-surface text-text shadow-sm' : 'text-muted hover:text-text')}
          >
            {label}
          </a>
        ))}
      </div>

      {tab === 'overview' && (
      <>
      <div className="grid gap-3 lg:grid-cols-2 lg:items-start">
        {/* Today's planned run, or the next one */}
        {todays.length > 0 ? (
          todays.map((t) => <TodayRun key={t.id} t={t} data={data} now={now} />)
        ) : (
          <div className="card flex items-center gap-3 p-4">
            <KindTile kind="run" tone="rest" />
            <div className="min-w-0 flex-1">
              <div className="text-[15px] font-medium">No run planned today</div>
              <p className="text-[13px] text-muted">
                {nextRun ? (
                  <>
                    Next: {WEEKDAYS[weekdayOf(nextRun.date)]} · {nextRun.t.title}
                  </>
                ) : (
                  'Add run sessions to your week in the training plan.'
                )}
              </p>
            </div>
          </div>
        )}

        {/* Goals */}
        <div className="card p-4">
          <GoalRow label="This week" value={stats.week} goal={weekGoal} data={data} />
          <div className="my-4 border-t border-line" />
          <GoalRow label="This month" value={stats.month} goal={monthGoal} data={data} />
        </div>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2.5">
        <MiniStat label="Total" value={distance(stats.total, s, 1)} hint="all time" />
        <MiniStat label="Runs" value={stats.runs.length} hint="logged" />
        <MiniStat
          label="Avg pace"
          value={
            stats.avgPace != null ? (
              <>
                {formatDuration(stats.avgPace * distanceToKm(1, s))}
                <span className="text-xs font-normal text-muted"> /{s.distanceUnit}</span>
              </>
            ) : (
              '–'
            )
          }
          hint="this month"
        />
      </div>
      </>
      )}

      {!hasRuns ? (
        <div className="mt-7">
          <EmptyState
            icon={<Footprints className="size-6" />}
            title="No runs yet"
            text="Log a run to see your weekly distance, pace trend and personal bests. No GPS needed: just distance and time."
            action={
              <LinkButton href="#/running/new" variant="workout" icon={<Plus className="size-[18px]" />}>
                Log your first run
              </LinkButton>
            }
          />
        </div>
      ) : (
        <>
          {tab === 'charts' && (
          <Section title="Progress" className="mt-0">
            <div className="grid gap-3 lg:grid-cols-2">
              <div className="card p-4">
                <h3 className="mb-3 text-sm font-medium">Weekly distance</h3>
                <BarChart data={stats.weekly} tone="workout" goal={distanceValue(weekGoal, s)} format={fmtDist} height={150} label="Distance per week, last 12 weeks" />
                <p className="mt-2 text-xs text-faint">Last 12 weeks. The dashed line is your weekly goal.</p>
              </div>
              <div className="card p-4">
                <h3 className="mb-3 text-sm font-medium">Pace trend</h3>
                {stats.paceTrend.length >= 2 ? (
                  <LineChart data={stats.paceTrend} tone="workout" format={(v) => `${formatDuration(v)} /${s.distanceUnit}`} height={150} label="Average pace, last 15 runs" />
                ) : (
                  <p className="flex h-[150px] items-center justify-center rounded-xl bg-surface2/50 px-4 text-center text-sm text-muted">Log one more timed run to see your pace trend.</p>
                )}
                <p className="mt-2 text-xs text-faint">Last {Math.max(stats.paceTrend.length, 1)} runs. Lower is faster.</p>
              </div>
              <div className="card p-4 lg:col-span-2">
                <h3 className="mb-3 text-sm font-medium">Monthly distance</h3>
                <BarChart data={stats.monthly} tone="workout" goal={distanceValue(monthGoal, s)} format={fmtDist} height={130} label="Distance per month, last 6 months" />
                <p className="mt-2 text-xs text-faint">Last 6 months. The dashed line is your monthly goal.</p>
              </div>
            </div>
          </Section>
          )}

          <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] lg:items-start lg:gap-6">
            {tab === 'overview' && (
            <Section title="Personal bests">
              {bests.length ? (
                <ul className="grid grid-cols-2 gap-2.5 lg:grid-cols-1">
                  {bests.map((b) => (
                    <li key={b.id}>
                      <a href={`#/running/${encodeURIComponent(b.runId)}`} className="card flex h-full items-start gap-3 p-3.5 transition-colors hover:border-faint/60">
                        <Trophy className="mt-0.5 hidden size-4 shrink-0 text-remind sm:block" aria-hidden />
                        <span className="min-w-0 flex-1">
                          <span className="block text-xs text-muted">{b.label}</span>
                          <span className="mt-0.5 block text-lg font-semibold tabular-nums">{b.value}</span>
                          <span className="block text-[11.5px] text-faint">{formatShort(b.date)}</span>
                        </span>
                      </a>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="card p-4 text-sm text-muted">Your bests show up after your first run.</p>
              )}
            </Section>
            )}

            {tab !== 'charts' && (
            <Section
              title={tab === 'runs' ? 'All runs' : 'Recent runs'}
              className={tab === 'runs' ? 'mt-0 lg:col-span-2' : undefined}
              action={
                tab === 'overview' && stats.runs.length > 3 ? (
                  <a href="#/running?tab=runs" className="inline-flex h-11 items-center rounded-xl px-2 text-sm font-medium text-workout hover:underline">
                    See all {stats.runs.length}
                  </a>
                ) : undefined
              }
            >
              <ul className="flex flex-col gap-2">
                {recent.map((r) => (
                  <li key={r.id}>
                    <RunRow r={r} data={data} />
                  </li>
                ))}
              </ul>
            </Section>
            )}
          </div>
        </>
      )}
    </>
  )
}

function GoalRow({ label, value, goal, data }: { label: string; value: number; goal: number; data: AppData }) {
  const s = data.settings
  const pct = goal > 0 ? (value / goal) * 100 : 0
  const reached = goal > 0 && value >= goal
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm text-muted">{label}</span>
        <span className="text-sm tabular-nums text-muted">
          <span className={cx('text-lg font-semibold', reached ? 'text-done' : 'text-text')}>{distance(value, s, 1)}</span>
          {goal > 0 && <> of {distance(goal, s, 1)}</>}
        </span>
      </div>
      <ProgressBar value={pct} tone={reached ? 'done' : 'workout'} className="mt-2" label={`${label}: ${Math.round(pct)}% of goal`} />
      {goal > 0 && <p className="mt-1.5 text-xs tabular-nums text-faint">{reached ? 'Goal reached' : `${distance(goal - value, s, 1)} to go`}</p>}
    </div>
  )
}

function TodayRun({ t, data, now }: { t: SessionTemplate; data: AppData; now: ISODate }) {
  const s = data.settings
  const state = sessionState(data, now, t, now)
  const run = runForSession(data, now, t)
  const steps = t.steps.filter(Boolean)
  return (
    <div className={cx('card p-4', state === 'done' ? 'border-done/30' : 'border-workout/40')}>
      <div className="flex items-start gap-3">
        <KindTile kind="run" tone={state === 'done' ? 'done' : 'workout'} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-muted">Today · week {planWeek(data, now)}</span>
            <StateBadge state={state} />
          </div>
          <div className="mt-0.5 text-[15px] font-semibold leading-snug">{t.title}</div>
          <p className="mt-0.5 text-[13px] text-muted">{t.purpose}</p>
          <p className="mt-2 text-[15px] font-medium tabular-nums text-workout">{planLine(data, t, now, s)}</p>
          {steps.length > 0 && (
            <ul className="mt-2 flex flex-col gap-0.5 text-[13px] text-muted">
              {steps.map((x, i) => (
                <li key={i} className="flex gap-2">
                  <span className="mt-[7px] size-1 shrink-0 rounded-full bg-faint" aria-hidden />
                  {x}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      {run ? (
        <LinkButton href={`#/running/${encodeURIComponent(run.id)}`} className="mt-4 w-full">
          View run · {distance(run.distanceKm, s)}
        </LinkButton>
      ) : (
        <LinkButton href={`#/running/new?date=${now}&template=${encodeURIComponent(t.id)}`} variant="workout" className="mt-4 w-full" icon={<Plus className="size-[18px]" />}>
          Log this run
        </LinkButton>
      )}
    </div>
  )
}

function RunRow({ r, data }: { r: RunLog; data: AppData }) {
  const s = data.settings
  const p = paceSecPerKm(r)
  return (
    <a href={`#/running/${encodeURIComponent(r.id)}`} className="card flex items-center gap-3 p-3 transition-colors hover:border-faint/60 active:scale-[.995]">
      <div className="flex w-11 shrink-0 flex-col items-center">
        <span className="text-[11px] font-medium text-muted">{WEEKDAYS_SHORT[weekdayOf(r.date)]}</span>
        <span className="text-lg font-semibold leading-tight tabular-nums">{fromISO(r.date).getDate()}</span>
        <span className="text-[10.5px] text-faint">{MONTHS[fromISO(r.date).getMonth()].slice(0, 3)}</span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="text-[15px] font-semibold tabular-nums">{distance(r.distanceKm, s)}</span>
          <Badge tone={r.type === 'other' ? 'text' : 'workout'}>{RUN_TYPE_LABEL[r.type]}</Badge>
        </div>
        <div className="mt-0.5 truncate text-[13px] tabular-nums text-muted">
          {r.durationS ? formatDuration(r.durationS) : '–'} · {pace(p, s)}
        </div>
      </div>
      <ChevronRight className="size-4 shrink-0 text-faint" aria-hidden />
    </a>
  )
}
