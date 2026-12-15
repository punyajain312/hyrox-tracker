import { Info } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import type { PageProps } from '../App'
import { formatShort, today } from '../lib/dates'
import { activeHabits, firstDay, habitStreak, runsBetween, trainingOn } from '../lib/logic'
import { useQuery } from '../lib/router'
import { useData } from '../lib/store'
import type { AppData, Habit, RunType, Settings } from '../lib/types'
import * as units from '../lib/units'
import { Card, cx, EmptyState, PageHeader, ProgressBar, ProgressRing, Section, Segmented, Stat } from '../ui'
import { BarChart } from '../ui/charts'
import { HabitIcon } from '../ui/icons'
import { Achievements } from './analytics/Achievements'
import { plural } from './analytics/bits'
import { dailyCompletion, habitBest, habitRateSoFar, monthRows, periodStats, plannedGymPerWeek, weeklyConsistency, weeklyGym, weeklyKm, type Period, type PeriodStats } from './analytics/stats'
import { WeeklyReport } from './analytics/WeeklyReport'

const PERIODS: { value: Period; label: string }[] = [
  { value: 'week', label: 'This week' },
  { value: 'month', label: 'This month' },
  { value: 'all', label: 'All time' },
]

const TABS = [
  { value: 'overview', label: 'Overview' },
  { value: 'habits', label: 'Habits' },
  { value: 'training', label: 'Training' },
  { value: 'report', label: 'Weekly report' },
  { value: 'badges', label: 'Achievements' },
] as const
type Tab = (typeof TABS)[number]['value']

export default function Analytics(_props: PageProps) {
  const query = useQuery()
  const training = trainingOn(useData())
  const tabs = TABS.filter((t) => t.value !== 'training' || training)
  const tab = (tabs.find((t) => t.value === query.get('tab'))?.value ?? 'overview') as Tab
  const data = useData()
  const s = data.settings
  const now = today()
  const [period, setPeriod] = useState<Period>('week')
  const stats = useMemo(() => periodStats(data, period, now), [data, period, now])
  const runTypes = useMemo(() => runTypeSummary(data, stats.from, stats.to), [data, stats.from, stats.to])
  const isNew = useMemo(() => firstDay(data) === now && data.runs.length === 0 && Object.keys(data.workouts).length === 0, [data, now])

  return (
    <div>
      <PageHeader title="Analytics" />
      {/* One screen per tab on a phone, instead of one very long page. */}
      <nav aria-label="Analytics sections" className="-mx-4 mb-5 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:px-0">
        {tabs.map((t) => (
          <a
            key={t.value}
            href={t.value === 'overview' ? '#/analytics' : `#/analytics?tab=${t.value}`}
            aria-current={tab === t.value ? 'page' : undefined}
            className={cx(
              'inline-flex h-10 shrink-0 items-center rounded-full border px-4 text-sm font-medium transition-colors',
              tab === t.value ? 'border-transparent bg-text text-bg' : 'border-line bg-surface text-muted hover:text-text',
            )}
          >
            {t.label}
          </a>
        ))}
      </nav>

      {tab === 'overview' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <Segmented label="Period" value={period} onChange={setPeriod} options={PERIODS} className="w-full sm:w-auto" />
            <span className="text-xs tabular-nums text-faint">
              {stats.from === stats.to ? formatShort(stats.to) : `${formatShort(stats.from)} – ${formatShort(stats.to)}`}
            </span>
          </div>
          {isNew && (
            <Card className="mt-4 flex items-start gap-3 p-4">
              <Info className="mt-0.5 size-[18px] shrink-0 text-workout" aria-hidden />
              <p className="text-sm text-muted">Your trends build up day by day. Tick off today’s habits{training ? ' and log your sessions' : ''}, and these charts and reports fill in from tomorrow.</p>
            </Card>
          )}
          <div className="mt-4 grid gap-3 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
            <Overview stats={stats} target={s.dailyTargetPct} />
            {training ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Stat
                label="Workouts done"
                value={stats.sessions.pct == null ? '–' : `${stats.sessions.pct}%`}
                hint={stats.sessions.scheduled ? `${stats.sessions.done} of ${plural(stats.sessions.scheduled, 'session')}` : stats.sessions.pending ? 'Today’s are still to do' : 'Nothing scheduled yet'}
              />
              <Stat label="Gym sessions" value={stats.gymSessions} hint={units.minutes(stats.gymMinutes) + ' in all'} />
              <Stat label="Runs" value={stats.runs} hint={runTypes || 'No runs yet'} />
              <Stat label="Distance" value={units.distance(stats.km, s, 1)} hint={distanceHint(period, stats, s)} />
            </div>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <Stat label="Habits done" value={stats.habits.done} hint={stats.habits.total ? `${stats.habits.pct}% of ${plural(stats.habits.total, 'check-off')}` : 'Nothing scheduled yet'} />
                <Stat label="Days on target" value={stats.daysOnTarget.pct == null ? '–' : `${stats.daysOnTarget.pct}%`} hint={`Target: ${s.dailyTargetPct}% of a day’s habits`} />
                <Stat label="Current streak" value={plural(stats.currentStreak, 'day')} hint="Days in a row on target" />
                <Stat label="Best streak" value={plural(stats.longestStreak, 'day')} hint="Your longest run so far" />
              </div>
            )}
          </div>
        </>
      )}

      {tab === 'habits' && (
        <div className="space-y-3 [&_section]:mt-0">
          <Charts data={data} now={now} group="habits" />
          <HabitTable data={data} now={now} />
        </div>
      )}

      {tab === 'training' && training && (
        <div className="space-y-3 [&_section]:mt-0">
          <Charts data={data} now={now} group="training" />
          <MonthlyPerformance data={data} now={now} />
        </div>
      )}

      {tab === 'report' && (
        <div className="[&>section]:mt-0">
          <WeeklyReport data={data} />
        </div>
      )}

      {tab === 'badges' && (
        <div className="[&>section]:mt-0">
          <Achievements data={data} />
        </div>
      )}
    </div>
  )
}

// ------------------------------------------------------------------ overview

function Overview({ stats, target }: { stats: PeriodStats; target: number }) {
  const h = stats.habits
  const d = stats.daysOnTarget
  const w = stats.weekConsistency
  return (
    <Card className="p-5">
      <div className="flex items-center gap-5">
        <ProgressRing value={h.pct} size={112} stroke={10} tone={h.total && h.pct >= target ? 'done' : 'remind'} label={h.total ? `Habit completion ${h.pct}%` : 'No habits scheduled yet'}>
          <span className="text-[26px] font-semibold tabular-nums tracking-tight">{h.total ? `${h.pct}%` : '–'}</span>
        </ProgressRing>
        <div className="min-w-0">
          <div className="text-[13px] text-muted">Habit completion</div>
          <div className="mt-0.5 text-lg font-semibold tabular-nums">{h.total ? `${h.done} of ${plural(h.total, 'habit')}` : 'Nothing yet'}</div>
          <div className="mt-1 text-sm text-muted">{d.judged ? `${d.on} of ${plural(d.judged, 'day')} at your ${target}% target` : `Days at ${target}% or more count toward your streak`}</div>
        </div>
      </div>
      <div className="mt-5 grid grid-cols-3 gap-3 border-t border-line pt-4">
        <Mini label="Weekly consistency" value={w.pct == null ? '–' : `${w.pct}%`} hint={w.judged ? `${w.on} of ${plural(w.judged, 'day')}` : 'This week'} />
        <Mini label="Current streak" value={stats.currentStreak} hint={stats.currentStreak === 1 ? 'day' : 'days'} tone={stats.currentStreak ? 'text-done' : undefined} />
        <Mini label="Longest streak" value={stats.longestStreak} hint={stats.longestStreak === 1 ? 'day' : 'days'} />
      </div>
    </Card>
  )
}

function Mini({ label, value, hint, tone }: { label: string; value: ReactNode; hint: string; tone?: string }) {
  return (
    <div className="min-w-0">
      <div className="text-xs leading-tight text-muted">{label}</div>
      <div className={cx('mt-1 text-xl font-semibold tabular-nums tracking-tight', tone)}>{value}</div>
      <div className="text-xs text-faint">{hint}</div>
    </div>
  )
}

const RUN_TYPE_LABEL: Record<RunType, string> = { easy: 'easy', interval: 'interval', long: 'long', other: 'other' }

function runTypeSummary(data: AppData, from: string, to: string): string {
  const counts = new Map<RunType, number>()
  for (const r of runsBetween(data, from, to)) counts.set(r.type, (counts.get(r.type) ?? 0) + 1)
  return (['easy', 'interval', 'long', 'other'] as RunType[])
    .filter((t) => counts.get(t))
    .map((t) => `${counts.get(t)} ${RUN_TYPE_LABEL[t]}`)
    .join(', ')
}

function distanceHint(period: Period, stats: PeriodStats, s: Settings): string {
  if (period === 'week' && s.weeklyRunGoalKm > 0) return `Goal ${units.distance(s.weeklyRunGoalKm, s, 1)} a week`
  if (period === 'month' && s.monthlyRunGoalKm > 0) return `Goal ${units.distance(s.monthlyRunGoalKm, s, 1)} a month`
  return stats.runs ? `Across ${plural(stats.runs, 'run')}` : 'No runs yet'
}

// -------------------------------------------------------------------- charts

function ChartCard({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <Card className="p-4 sm:p-5">
      <h3 className="text-sm font-semibold">{title}</h3>
      {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
      <div className="mt-4">{children}</div>
    </Card>
  )
}

function ChartEmpty({ text, href, action }: { text: string; href: string; action: string }) {
  return (
    <div className="flex h-[188px] flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-line text-center">
      <p className="text-sm text-muted">{text}</p>
      <a href={href} className="inline-flex h-11 items-center rounded-xl border border-line bg-surface2 px-4 text-sm font-medium hover:border-faint/60">
        {action}
      </a>
    </div>
  )
}

function Charts({ data, now, group }: { data: AppData; now: string; group: 'habits' | 'training' }) {
  const s = data.settings
  const series = useMemo(() => {
    const daily = dailyCompletion(data, 30, now)
    return {
      daily,
      onTarget: daily.filter((p) => p.value >= s.dailyTargetPct).length,
      consistency: weeklyConsistency(data, 8, now),
      km: weeklyKm(data, 12, now),
      gym: weeklyGym(data, 8, now),
      gymPlan: plannedGymPerWeek(data),
    }
  }, [data, now, s.dailyTargetPct])
  const unit = s.distanceUnit
  const kmPoints = series.km.map((p) => ({ label: p.label, value: units.distanceValue(p.value, s) }))
  const kmTotal = series.km.reduce((t, p) => t + p.value, 0)
  const gymTotal = series.gym.reduce((t, p) => t + p.value, 0)
  const consWeeks = series.consistency.filter((p) => p.hasData)
  const consAvg = consWeeks.length ? Math.round(consWeeks.reduce((t, p) => t + p.value, 0) / consWeeks.length) : null

  return (
    <div className="grid gap-3 lg:grid-cols-2">
      {group === 'habits' && (
        <>
      <ChartCard title="Daily habit completion" subtitle={`Last 30 days · ${series.onTarget} at or above your ${s.dailyTargetPct}% target`}>
        <BarChart
          label="Daily habit completion, last 30 days"
          data={series.daily.map((p) => ({ label: p.label, value: p.value, tone: p.value >= s.dailyTargetPct ? 'done' : 'remind' }))}
          max={100}
          goal={s.dailyTargetPct}
          format={(v) => `${Math.round(v)}%`}
        />
      </ChartCard>
      <ChartCard title="Weekly consistency" subtitle={consAvg == null ? 'Share of days at target, last 8 weeks' : `Share of days at target, last 8 weeks · ${consAvg}% on average`}>
        {consAvg == null ? (
          <div className="flex h-[188px] items-center justify-center rounded-xl border border-dashed border-line px-6 text-center text-sm text-muted">Shows up after your first full day of habits.</div>
        ) : (
          <BarChart label="Weekly consistency, last 8 weeks" data={series.consistency.map((p) => ({ label: p.label, value: p.value }))} max={100} tone="done" format={(v) => `${Math.round(v)}%`} />
        )}
      </ChartCard>
        </>
      )}
      {group === 'training' && (
        <>
      <ChartCard title="Distance per week" subtitle={`Last 12 weeks · ${units.distance(kmTotal, s, 1)} · goal ${units.distance(s.weeklyRunGoalKm, s, 0)} a week`}>
        {kmTotal > 0 ? (
          <BarChart label={`Distance per week in ${unit}, last 12 weeks`} data={kmPoints} tone="workout" goal={s.weeklyRunGoalKm > 0 ? units.distanceValue(s.weeklyRunGoalKm, s) : undefined} format={(v) => `${v.toFixed(1)} ${unit}`} />
        ) : (
          <ChartEmpty text="No runs logged in the last 12 weeks." href="#/running/new" action="Log a run" />
        )}
      </ChartCard>
      <ChartCard title="Gym sessions per week" subtitle={`Last 8 weeks · ${plural(gymTotal, 'session')} · ${series.gymPlan} planned a week`}>
        {gymTotal > 0 ? (
          <BarChart label="Gym sessions per week, last 8 weeks" data={series.gym.map((p) => ({ label: p.label, value: p.value }))} tone="workout" goal={series.gymPlan || undefined} format={(v) => plural(Math.round(v), 'session')} />
        ) : (
          <ChartEmpty text="No gym sessions finished in the last 8 weeks." href="#/workouts" action="Open workouts" />
        )}
      </ChartCard>
        </>
      )}
    </div>
  )
}

// ------------------------------------------------------------------- monthly

function MonthlyPerformance({ data, now }: { data: AppData; now: string }) {
  const s = data.settings
  const rows = useMemo(() => monthRows(data, 6, now), [data, now])
  return (
    <Section title="Monthly performance">
      <Card className="overflow-hidden">
        <table className="w-full text-sm tabular-nums">
          <thead>
            <tr className="border-b border-line text-left text-xs text-muted">
              <th scope="col" className="py-2.5 pl-4 font-medium">
                Month
              </th>
              <th scope="col" className="py-2.5 text-right font-medium">
                Habits
              </th>
              <th scope="col" className="py-2.5 text-right font-medium">
                Sessions
              </th>
              <th scope="col" className="py-2.5 pr-4 text-right font-medium">
                Distance
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r, i) => (
              <tr key={r.month} className={cx(!r.tracked && 'text-faint')}>
                <th scope="row" className="py-3 pl-4 text-left font-medium">
                  {r.label}
                  {i === 0 && <span className="block text-xs font-normal text-faint">So far</span>}
                </th>
                <td className="py-3 text-right">
                  {r.habits.total ? (
                    <span className={cx(r.habits.pct >= s.dailyTargetPct ? 'text-done' : 'text-text')}>{r.habits.pct}%</span>
                  ) : (
                    '–'
                  )}
                </td>
                <td className="py-3 text-right">{r.sessions.scheduled ? `${r.sessions.done} of ${r.sessions.scheduled}` : '–'}</td>
                <td className="py-3 pr-4 text-right">{r.km > 0 ? units.distance(r.km, s, 1) : '–'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </Section>
  )
}

// -------------------------------------------------------------------- habits

function HabitTable({ data, now }: { data: AppData; now: string }) {
  const target = data.settings.dailyTargetPct
  const rows = useMemo(
    () =>
      activeHabits(data)
        .map((h) => ({ habit: h, rate: habitRateSoFar(data, h, 30, now), streak: habitStreak(data, h, now), best: habitBest(data, h, now) }))
        .sort((a, b) => b.rate.pct - a.rate.pct || b.rate.total - a.rate.total || a.habit.order - b.habit.order),
    [data, now],
  )
  return (
    <Section title="Habits, last 30 days">
      {rows.length === 0 ? (
        <EmptyState
          title="No habits yet"
          text="Add a habit to see how often you keep it."
          action={
            <a href="#/habits/new" className="inline-flex h-11 items-center rounded-xl bg-text px-4 text-[15px] font-medium text-bg hover:opacity-90">
              Add a habit
            </a>
          }
        />
      ) : (
        <Card className="divide-y divide-line overflow-hidden">
          {rows.map(({ habit, rate, streak, best }) => (
            <a key={habit.id} href={`#/habits/${habit.id}`} className="flex min-h-[64px] items-center gap-3 px-4 py-3 transition-colors hover:bg-surface2/60">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-surface2 text-muted">
                <HabitIcon name={habit.icon} className="size-[18px]" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{habit.name}</span>
                <ProgressBar value={rate.pct} tone={rate.pct >= target ? 'done' : 'remind'} className="mt-1.5 h-1.5" label={`${habit.name}: ${rate.pct}% over 30 days`} />
                <span className="mt-1 block text-xs text-faint">{streakText(habit, streak, best)}</span>
              </span>
              <span className="w-14 shrink-0 text-right">
                <span className="block text-sm font-semibold tabular-nums">{rate.total ? `${rate.pct}%` : '–'}</span>
                <span className="block text-xs tabular-nums text-faint">{rate.total ? `${rate.done}/${rate.total}` : 'New'}</span>
              </span>
            </a>
          ))}
        </Card>
      )}
    </Section>
  )
}

function streakText(habit: Habit, streak: number, best: number): string {
  const unit = habit.schedule.type === 'weekly' ? 'week' : 'day'
  return `Streak ${plural(streak, unit)} · best ${plural(best, unit)}`
}
