import { CheckCheck, Droplets, Dumbbell, Flame, Footprints, ListChecks, Minus, Moon, PenLine, PersonStanding, Plus, Sparkles, Zap, type LucideIcon } from 'lucide-react'
import { useCallback, useMemo, useState, type ReactNode } from 'react'
import type { PageProps } from '../App'
import { consistency } from './analytics/stats'
import { WEEKDAYS_SHORT, addDays, formatDuration, formatLong, fromISO, greeting, today, weekDates, weekdayOf } from '../lib/dates'
import {
  calendarDay,
  completion,
  currentStreak,
  habitsFor,
  isSessionDone,
  longRunKm,
  paceSecPerKm,
  planWeek,
  runsOn,
  sessionState,
  trainingOn,
  sessionsFor,
  workoutFor,
  type SessionState,
} from '../lib/logic'
import { actions, useData } from '../lib/store'
import type { AppData, ISODate, SessionKind, SessionTemplate } from '../lib/types'
import { distance, minutes, pace, water } from '../lib/units'
import { Badge, Button, Card, EmptyState, PageHeader, ProgressBar, ProgressRing, Sheet, cx, type Tone } from '../ui'
import { SyncBanner } from '../ui/SyncStatus'
import { ButtonLink } from './home/habitHelpers'
import { HabitList, HabitRow } from './home/HabitRow'
import { PartnerStrip } from './home/PartnerStrip'

const KIND_ICON: Record<SessionKind, LucideIcon> = { gym: Dumbbell, mobility: PersonStanding, hyrox: Zap, run: Footprints }

export default function Home(_props: PageProps) {
  const data = useData()
  const date = today()
  const name = data.settings.name.trim()

  const view = useMemo(
    () => ({
      c: completion(data, date),
      streak: currentStreak(data, date),
      week: consistency(data, weekDates(date), date),
      habits: habitsFor(data, date),
      sessions: sessionsFor(data, date),
    }),
    [data, date],
  )

  return (
    <div>
      <PageHeader title={`${greeting()}${name ? `, ${name}` : ''}`} subtitle={formatLong(date)} />
      <SyncBanner />

      {/* Phones: one focused stack (columns dissolve via display: contents and
          the cards are ordered). Desktop: two columns. */}
      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:items-start lg:gap-6">
        <div className="contents lg:flex lg:flex-col lg:gap-6">
          <Hero className="order-1 lg:order-none" done={view.c.done} total={view.c.total} pct={view.c.pct} streak={view.streak} weekPct={view.week.pct ?? 0} weekTotal={view.week.judged} />
          {trainingOn(data) && <Training className="order-3 lg:order-none" data={data} date={date} sessions={view.sessions} />}
          <PartnerStrip className="order-3 lg:order-none" />
          <section className="order-4 lg:order-none">
            <div className="mb-2.5 flex items-center justify-between gap-3">
              <h2 className="text-[15px] font-semibold">Habits</h2>
              <a href="#/habits" className="-mr-2 inline-flex h-10 items-center rounded-lg px-2 text-sm text-muted hover:text-text">
                See all
              </a>
            </div>
            {view.habits.length ? (
              <HabitList data={data} items={view.habits} date={date} />
            ) : (
              <EmptyState
                icon={<ListChecks className="size-5" />}
                title={data.habits.some((h) => !h.archived) ? 'No habits scheduled today' : 'No habits yet'}
                text={data.habits.some((h) => !h.archived) ? 'Habits only show on the days they are scheduled.' : 'Add a habit to start tracking it here each day.'}
                action={
                  data.habits.some((h) => !h.archived) ? (
                    <ButtonLink href="#/habits/new" icon={<Plus className="size-4" />}>
                      Add a habit
                    </ButtonLink>
                  ) : (
                    <ButtonLink href="#/habits/templates" variant="done" icon={<Sparkles className="size-4" />}>
                      Browse templates
                    </ButtonLink>
                  )
                }
              />
            )}
          </section>
        </div>
        <div className="contents lg:flex lg:flex-col lg:gap-6">
          <QuickActions className="order-2 lg:order-none" data={data} date={date} sessions={view.sessions} />
          <WaterSleep className="order-5 lg:order-none" data={data} date={date} />
          <WeekStrip className="order-6 lg:order-none" data={data} date={date} />
        </div>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------- hero

function Hero({ done, total, pct, streak, weekPct, weekTotal, className }: { done: number; total: number; pct: number; streak: number; weekPct: number; weekTotal: number; className?: string }) {
  const remaining = total - done
  return (
    <Card className={cx('flex items-center gap-5 p-5', className)}>
      <ProgressRing value={pct} size={96} stroke={9} label={`${pct}% of today's habits done`}>
        <span className="text-[22px] font-semibold leading-none tabular-nums tracking-tight">
          {pct}
          <span className="text-xs font-medium text-muted">%</span>
        </span>
      </ProgressRing>
      <div className="min-w-0 flex-1">
        {total ? (
          <>
            <div className="text-[19px] font-semibold leading-tight tabular-nums">
              {done} of {total} habits
            </div>
            <div className={cx('mt-0.5 text-sm tabular-nums', remaining ? 'text-muted' : 'text-done')}>{remaining ? `${remaining} to go today` : 'All done for today'}</div>
          </>
        ) : (
          <>
            <div className="text-[19px] font-semibold leading-tight">Nothing due today</div>
            <div className="mt-0.5 text-sm text-muted">No habits are scheduled.</div>
          </>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <span className="inline-flex items-center gap-1 font-medium tabular-nums">
            <Flame className={cx('size-4', streak ? 'text-remind' : 'text-faint')} aria-hidden />
            {streak} {streak === 1 ? 'day' : 'days'}
          </span>
          <span className="text-faint" aria-hidden>
            ·
          </span>
          <span className="tabular-nums text-muted">
            Week <span className="font-medium text-text">{weekTotal ? `${weekPct}%` : '–'}</span>
          </span>
        </div>
      </div>
    </Card>
  )
}

// --------------------------------------------------------------- training

const STATE_BADGE: Record<SessionState, { tone: Tone; text: string }> = {
  done: { tone: 'done', text: 'Done' },
  'in-progress': { tone: 'workout', text: 'In progress' },
  todo: { tone: 'text', text: 'To do' },
  missed: { tone: 'miss', text: 'Missed' },
  upcoming: { tone: 'rest', text: 'Upcoming' },
}

function Training({ data, date, sessions, className }: { data: AppData; date: ISODate; sessions: SessionTemplate[]; className?: string }) {
  const plan = data.week[weekdayOf(date)]
  const tomorrow = data.week[weekdayOf(addDays(date, 1))]
  return (
    <section className={className}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-[15px] font-semibold">Today's training</h2>
        <a href="#/workouts" className="-mr-2 inline-flex h-10 items-center rounded-lg px-2 text-sm text-muted hover:text-text">
          Plan
        </a>
      </div>
      {sessions.length ? (
        <div className="flex flex-col gap-3">
          {sessions.map((t) => (
            <SessionCard key={t.id} data={data} date={date} t={t} />
          ))}
          {plan?.note && <p className="px-1 text-sm text-muted">{plan.note}</p>}
        </div>
      ) : (
        <Card className="flex items-start gap-4 p-5">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-rest/25 text-muted">
            <Moon className="size-5" aria-hidden />
          </span>
          <div className="min-w-0">
            <div className="font-medium">Rest day</div>
            <div className="mt-0.5 text-sm text-muted">{plan?.label || 'Nothing planned today.'}</div>
            {plan?.note && <p className="mt-2 text-sm text-muted">{plan.note}</p>}
            {tomorrow && (
              <p className="mt-3 text-xs text-faint">
                Tomorrow: {tomorrow.sessionIds.length ? tomorrow.label : 'rest'}
              </p>
            )}
          </div>
        </Card>
      )}
    </section>
  )
}

function sessionMeta(data: AppData, t: SessionTemplate, date: ISODate): string {
  const s = data.settings
  if (t.kind === 'hyrox') {
    const rest = t.restBetweenRoundsS ? ` · ${Math.round(t.restBetweenRoundsS / 60)} min rest` : ''
    return `${t.rounds ?? 3} rounds of ${t.exercises.length} stations${rest}`
  }
  if (t.kind !== 'run') return `${t.exercises.length} ${t.exercises.length === 1 ? 'exercise' : 'exercises'}`
  if (t.progressionKm?.length) return `Plan week ${planWeek(data, date)}`
  if (t.intervals) {
    const d = t.intervals.distanceM >= 1000 ? distance(t.intervals.distanceM / 1000, s, 2) : `${t.intervals.distanceM} m`
    return `${t.intervals.count} × ${d} · ${Math.round(t.intervals.recoveryS / 60)} min recovery`
  }
  if (t.targetMinutes) return `${t.targetMinutes[0]}–${t.targetMinutes[1]} min, easy pace`
  return t.purpose
}

function SessionCard({ data, date, t }: { data: AppData; date: ISODate; t: SessionTemplate }) {
  const s = data.settings
  const state = sessionState(data, date, t)
  const Icon = KIND_ICON[t.kind]
  const badge = STATE_BADGE[state]
  const isRun = t.kind === 'run'
  const longKm = isRun ? longRunKm(data, t, date) : null
  const runs = isRun ? runsOn(data, date) : []
  const run = runs.find((r) => r.templateId === t.id) ?? (isSessionDone(data, date, t) ? runs.find((r) => r.templateId === null) : undefined)
  const log = workoutFor(data, date, t.id)

  let action: { href: string; label: string; variant: 'workout' | 'secondary' }
  if (isRun) {
    action = run ? { href: `#/running/${run.id}`, label: 'View run', variant: 'secondary' } : { href: `#/running/new?date=${date}&template=${encodeURIComponent(t.id)}`, label: 'Log run', variant: 'workout' }
  } else {
    const href = `#/workouts/${date}/${encodeURIComponent(t.id)}`
    action = state === 'done' ? { href, label: 'View', variant: 'secondary' } : state === 'in-progress' ? { href, label: 'Continue', variant: 'workout' } : { href, label: 'Start workout', variant: 'workout' }
  }

  let result: string | null = null
  if (run) {
    const parts = [distance(run.distanceKm, s)]
    if (run.durationS) parts.push(formatDuration(run.durationS))
    const p = paceSecPerKm(run)
    if (p) parts.push(pace(p, s))
    result = parts.join(' · ')
  } else if (!isRun && state === 'done' && log?.durationMin) {
    result = `Finished in ${minutes(log.durationMin)}`
  }

  return (
    <Card className="p-4 sm:p-5">
      <div className="flex items-start gap-3.5">
        <span className={cx('flex size-11 shrink-0 items-center justify-center rounded-2xl', state === 'done' ? 'bg-done/15 text-done' : 'bg-workout/15 text-workout')}>
          <Icon className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <h3 className="font-medium leading-snug">{t.title}</h3>
            <Badge tone={badge.tone} className="mt-0.5 shrink-0">
              {badge.text}
            </Badge>
          </div>
          {longKm != null && (
            <div className="mt-1 text-2xl font-semibold tabular-nums tracking-tight">{distance(longKm, s, 1)}</div>
          )}
          <p className="mt-0.5 text-sm text-muted">{sessionMeta(data, t, date)}</p>
          {result && <p className="mt-1 text-sm tabular-nums text-text">{result}</p>}
        </div>
      </div>
      <ButtonLink href={action.href} variant={action.variant} className="mt-4 w-full">
        {action.label}
      </ButtonLink>
    </Card>
  )
}

// ---------------------------------------------------------- quick actions

function QuickActions({ data, date, sessions, className }: { data: AppData; date: ISODate; sessions: SessionTemplate[]; className?: string }) {
  const [open, setOpen] = useState(false)
  const [ids, setIds] = useState<string[]>([])
  const close = useCallback(() => setOpen(false), [])
  const firstGym = sessions.find((t) => t.kind !== 'run')
  const workoutHref = firstGym ? `#/workouts/${date}/${encodeURIComponent(firstGym.id)}` : '#/workouts'

  const openSheet = () => {
    // Keep the list fixed while the sheet is open, so ticked habits stay visible.
    setIds(habitsFor(data, date).filter((x) => !x.done).map((x) => x.habit.id))
    setOpen(true)
  }
  const items = habitsFor(data, date).filter((x) => ids.includes(x.habit.id))

  const tile = 'group flex flex-col items-center gap-1.5 text-[11.5px] font-medium text-muted transition active:scale-[.95]'
  const dot = 'flex size-[52px] items-center justify-center rounded-full border border-line bg-surface transition group-hover:border-faint/60'
  return (
    <section className={className} aria-label="Quick actions">
      <h2 className="mb-3 hidden text-[15px] font-semibold lg:block">Quick actions</h2>
      <div className="flex justify-between px-1 lg:justify-start lg:gap-5">
        <a href="#/habits/new" className={tile} title="Add a habit">
          <span className={dot}>
            <Plus className="size-5 text-text" aria-hidden />
          </span>
          Habit
        </a>
        <button type="button" onClick={openSheet} className={tile} title="Complete a habit">
          <span className={dot}>
            <CheckCheck className="size-5 text-done" aria-hidden />
          </span>
          Check off
        </button>
        {trainingOn(data) && (<>
        <a href={workoutHref} className={tile} title={firstGym ? `Start ${firstGym.title}` : 'Open workouts'}>
          <span className={dot}>
            <Dumbbell className="size-5 text-workout" aria-hidden />
          </span>
          Workout
        </a>
        <a href="#/running/new" className={tile} title="Log a run">
          <span className={dot}>
            <Footprints className="size-5 text-workout" aria-hidden />
          </span>
          Run
        </a>
        </>)}
        <a href={`#/journal/${date}`} className={tile} title="Write today's journal">
          <span className={dot}>
            <PenLine className="size-5 text-text" aria-hidden />
          </span>
          Journal
        </a>
      </div>

      <Sheet
        open={open}
        onClose={close}
        title="Complete a habit"
        footer={
          <Button variant="primary" className="flex-1" onClick={close}>
            Done
          </Button>
        }
      >
        {items.length ? (
          <div className="-mx-3 divide-y divide-line/70">
            {items.map((it) => (
              <HabitRow key={it.habit.id} data={data} item={it} date={date} />
            ))}
          </div>
        ) : (
          <p className="py-6 text-center text-sm text-muted">Everything scheduled for today is done.</p>
        )}
      </Sheet>
    </section>
  )
}

// ----------------------------------------------------------- water + sleep

function Tile({ icon: Icon, tone, label, value, target, pct, children }: { icon: LucideIcon; tone: string; label: string; value: ReactNode; target: string; pct: number; children: ReactNode }) {
  return (
    <div className="card flex flex-col p-4">
      <div className="flex items-center gap-1.5 text-[13px] text-muted">
        <Icon className={cx('size-4', tone)} aria-hidden />
        {label}
      </div>
      <div className="mt-1.5 text-[22px] font-semibold leading-none tabular-nums tracking-tight">
        {value} <span className="text-sm font-medium text-faint">/ {target}</span>
      </div>
      <ProgressBar className="mt-3 h-1.5" value={pct} label={label} />
      <div className="mt-3 flex gap-2">{children}</div>
    </div>
  )
}

function WaterSleep({ data, date, className }: { data: AppData; date: ISODate; className?: string }) {
  const s = data.settings
  const day = data.days[date]
  const ml = day?.waterMl ?? 0
  const sleep = day?.sleepHours ?? null
  const step = 'inline-flex h-10 flex-1 items-center justify-center rounded-xl border border-line bg-surface2 text-text transition active:scale-[.96] disabled:opacity-30'
  return (
    <section className={cx('grid grid-cols-2 gap-3', className)} aria-label="Water and sleep">
      <Tile icon={Droplets} tone="text-workout" label="Water" value={water(ml)} target={water(s.waterTargetMl)} pct={s.waterTargetMl ? (ml / s.waterTargetMl) * 100 : 0}>
        <button type="button" className={step} disabled={ml <= 0} aria-label={`Remove ${water(s.waterStepMl)} of water`} onClick={() => actions.addWater(date, -s.waterStepMl)}>
          <Minus className="size-4" aria-hidden />
        </button>
        <button type="button" className={step} aria-label={`Add ${water(s.waterStepMl)} of water`} onClick={() => actions.addWater(date, s.waterStepMl)}>
          <Plus className="size-4" aria-hidden />
        </button>
      </Tile>
      <Tile icon={Moon} tone="text-workout" label="Sleep" value={sleep == null ? '–' : `${sleep} h`} target={`${s.sleepTargetHours} h`} pct={sleep != null && s.sleepTargetHours ? (sleep / s.sleepTargetHours) * 100 : 0}>
        <button type="button" className={step} disabled={!sleep} aria-label="Half an hour less sleep" onClick={() => actions.setSleep(date, Math.max(0, (sleep ?? 0) - 0.5))}>
          <Minus className="size-4" aria-hidden />
        </button>
        <button type="button" className={step} aria-label="Half an hour more sleep" onClick={() => actions.setSleep(date, Math.min(24, (sleep ?? Math.max(0, s.sleepTargetHours - 0.5)) + 0.5))}>
          <Plus className="size-4" aria-hidden />
        </button>
      </Tile>
    </section>
  )
}

function shortPlan(data: AppData, d: ISODate): string {
  const ss = sessionsFor(data, d)
  if (!ss.length) return 'Rest'
  return [...new Set(ss.map((t) => (t.kind === 'run' ? 'Run' : t.kind === 'hyrox' ? 'HYROX' : 'Gym')))].join(' + ')
}

function WeekStrip({ data, date, className }: { data: AppData; date: ISODate; className?: string }) {
  const days = useMemo(() => weekDates(date).map((d) => ({ d, cal: calendarDay(data, d, date), short: shortPlan(data, d) })), [data, date])
  const training = trainingOn(data)
  return (
    <section className={className}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-[15px] font-semibold">This week</h2>
        <a href="#/calendar" className="-mr-2 inline-flex h-10 items-center rounded-lg px-2 text-sm text-muted hover:text-text">
          Calendar
        </a>
      </div>
      <Card className="p-2">
        <div className="grid grid-cols-7 gap-0.5">
          {days.map(({ d, cal, short }, i) => {
            const isToday = d === date
            const plan = data.week[i]
            const habitDot = cal.habits === 'complete' ? 'bg-done' : cal.habits === 'partial' ? 'bg-remind' : cal.habits === 'missed' ? 'bg-miss' : null
            const workDot = cal.workoutDone ? 'bg-workout' : cal.sessionMissed ? 'bg-miss' : null
            const status = cal.future
              ? 'upcoming'
              : [cal.completion.total ? `${cal.completion.done} of ${cal.completion.total} habits` : null, cal.workoutDone ? 'training done' : cal.sessionMissed ? 'training missed' : null].filter(Boolean).join(', ')
            return (
              <a
                key={d}
                href={`#/calendar?d=${d}`}
                aria-label={`${formatLong(d)}: ${plan?.label || short}${status ? `, ${status}` : ''}`}
                aria-current={isToday ? 'date' : undefined}
                title={plan?.label || short}
                className={cx('flex flex-col items-center', training ? 'min-h-[92px]' : 'min-h-[72px]', ' gap-1 rounded-xl px-0.5 py-2 transition-colors hover:bg-surface2', isToday && 'bg-surface2 ring-1 ring-inset ring-faint/40')}
              >
                <span className={cx('text-[11px]', isToday ? 'text-text' : 'text-faint')}>{WEEKDAYS_SHORT[i]}</span>
                <span className={cx('text-[15px] font-semibold tabular-nums', cal.future ? 'text-muted' : 'text-text')}>{fromISO(d).getDate()}</span>
                {training && <span className={cx('text-center text-[10.5px] leading-tight', short === 'Rest' ? 'text-faint' : 'text-muted')}>{short}</span>}
                <span className="mt-auto flex h-1.5 items-center gap-1" aria-hidden>
                  {habitDot && <span className={cx('size-1.5 rounded-full', habitDot)} />}
                  {workDot && <span className={cx('size-1.5 rounded-full', workDot)} />}
                </span>
              </a>
            )
          })}
        </div>
        <div className="mt-2 flex flex-wrap justify-center gap-x-3 gap-y-1 border-t border-line px-2 pb-1 pt-2 text-[11px] text-faint" aria-hidden>
          <Legend className="bg-done">Habits done</Legend>
          <Legend className="bg-remind">Partial</Legend>
          <Legend className="bg-miss">Missed</Legend>
          {training && <Legend className="bg-workout">Trained</Legend>}
        </div>
      </Card>
    </section>
  )
}

function Legend({ className, children }: { className: string; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={cx('size-1.5 rounded-full', className)} />
      {children}
    </span>
  )
}
