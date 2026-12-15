import { BookOpen, ChevronLeft, ChevronRight, Droplets, Footprints, Moon, NotebookPen } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { PageProps } from '../App'
import { addDays, addMonths, daysInMonth, formatDuration, formatLong, fromISO, monthDates, monthLabel, startOfMonth, toISO, today, WEEKDAYS_SHORT, weekdayOf } from '../lib/dates'
import { trainingOn, calendarDay, completionOver, firstDay, habitKey, habitsFor, kmBetween, longRunKm, paceSecPerKm, runsOn, sessionState, sessionsFor, workoutsOn, type CalendarDay } from '../lib/logic'
import { navigate, useQuery } from '../lib/router'
import { actions, useData } from '../lib/store'
import type { AppData, ISODate, RunLog, SessionTemplate } from '../lib/types'
import * as units from '../lib/units'
import { Badge, Button, Card, CheckCircle, cx, IconButton, PageHeader, ProgressRing, Sheet } from '../ui'
import { HabitIcon } from '../ui/icons'
import { KindIcon, MOOD_LABEL, plural, SESSION_LABEL, SESSION_TONE } from './analytics/bits'
import { consistency, sessionTally, trackedDates } from './analytics/stats'

// "YYYY-MM-DD" that is a real date, else null.
function validDate(v: string | null): ISODate | null {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null
  return toISO(fromISO(v)) === v ? v : null
}

interface Cell extends CalendarDay {
  tracked: boolean // on or after the first tracked day
}

export default function Calendar(_props: PageProps) {
  const data = useData()
  const now = today()
  const linked = validDate(useQuery().get('d'))
  const [month, setMonth] = useState(() => startOfMonth(linked ?? now))
  const [selected, setSelected] = useState<ISODate | null>(linked)

  // A link to #/calendar?d=... opens that day, also while the page is open.
  useEffect(() => {
    if (!linked) return
    setSelected(linked)
    setMonth(startOfMonth(linked))
  }, [linked])

  const close = useCallback(() => {
    setSelected(null)
    if (location.hash.includes('?')) navigate('/calendar', { replace: true })
  }, [])

  const grid = useMemo(() => {
    const start = firstDay(data)
    const days = monthDates(month)
    const lead = weekdayOf(days[0])
    const cells: Cell[] = days.map((d) => ({ ...calendarDay(data, d, now), tracked: d >= start }))
    return { lead, trail: (7 - ((lead + days.length) % 7)) % 7, cells }
  }, [data, month, now])

  const isThisMonth = month === startOfMonth(now)

  return (
    <div>
      <PageHeader
        title="Calendar"
        subtitle="Tap a day to see its habits, training and notes."
        actions={
          <Button onClick={() => setMonth(startOfMonth(now))} disabled={isThisMonth}>
            Today
          </Button>
        }
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_272px]">
        <div>
          <div className="mb-3 flex items-center gap-1">
            <IconButton label="Previous month" className="size-11" onClick={() => setMonth(addMonths(month, -1))}>
              <ChevronLeft className="size-5" />
            </IconButton>
            <h2 className="min-w-0 flex-1 text-center text-[17px] font-semibold tabular-nums" aria-live="polite">
              {monthLabel(month)}
            </h2>
            <IconButton label="Next month" className="size-11" onClick={() => setMonth(addMonths(month, 1))}>
              <ChevronRight className="size-5" />
            </IconButton>
          </div>

          <div className="grid grid-cols-7 gap-1 sm:gap-1.5" role="group" aria-label={`Days of ${monthLabel(month)}`}>
            {WEEKDAYS_SHORT.map((d) => (
              <div key={d} className="pb-1 text-center text-[11px] font-medium text-faint" aria-hidden>
                {d}
              </div>
            ))}
            {Array.from({ length: grid.lead }, (_, i) => (
              <div key={`lead${i}`} aria-hidden />
            ))}
            {grid.cells.map((c) => (
              <DayCell key={c.date} day={c} isToday={c.date === now} onOpen={setSelected} />
            ))}
            {Array.from({ length: grid.trail }, (_, i) => (
              <div key={`trail${i}`} aria-hidden />
            ))}
          </div>

          <Legend className="mt-4 lg:hidden" />
        </div>

        <aside className="space-y-4">
          <MonthSummary data={data} month={month} now={now} />
          <Legend className="hidden lg:block" />
        </aside>
      </div>

      <Sheet open={selected != null} onClose={close} title={selected ? formatLong(selected) : ''} wide>
        {selected && <DayDetail data={data} date={selected} now={now} />}
      </Sheet>
    </div>
  )
}

// ------------------------------------------------------------------- cells

function describe(c: Cell, isToday: boolean): string {
  const parts: string[] = [formatLong(c.date)]
  if (isToday) parts.push('today')
  if (c.future) parts.push('upcoming')
  else if (!c.tracked) parts.push('before you started tracking')
  else if (c.completion.total) parts.push(`${c.completion.done} of ${plural(c.completion.total, 'habit')} done`)
  if (c.workoutDone) parts.push('workout completed')
  if (c.tracked && c.sessionMissed) parts.push('a scheduled session was missed')
  if (c.rest) parts.push('rest day')
  return parts.join(', ')
}

function DayCell({ day, isToday, onOpen }: { day: Cell; isToday: boolean; onOpen: (d: ISODate) => void }) {
  const fill = day.tracked && !day.future ? day.habits : 'none'
  const missed = day.tracked && day.sessionMissed
  const rest = day.rest && (day.tracked || day.future)
  const c = day.completion
  return (
    <button
      type="button"
      onClick={() => onOpen(day.date)}
      aria-label={describe(day, isToday)}
      className={cx(
        'relative flex aspect-square min-h-[44px] flex-col rounded-xl border p-1.5 text-left transition-colors hover:border-faint/70 sm:aspect-auto sm:h-20 sm:p-2 lg:h-[88px]',
        fill === 'complete' && 'border-done/40 bg-done/20',
        fill === 'partial' && 'border-remind/35 bg-remind/15',
        fill === 'missed' && 'border-miss/35 bg-miss/15',
        fill === 'none' && 'border-line bg-surface',
        day.future && 'opacity-50',
        isToday && 'ring-2 ring-text/85',
      )}
    >
      <span className={cx('text-[13px] tabular-nums sm:text-sm', isToday ? 'font-bold' : 'font-medium')}>{fromISO(day.date).getDate()}</span>
      {fill !== 'none' && c.total > 0 && (
        <span className="absolute right-2 top-2 hidden text-[11px] tabular-nums text-muted sm:block">
          {c.done}/{c.total}
        </span>
      )}
      <span className="mt-auto flex h-2.5 items-center gap-1" aria-hidden>
        {day.workoutDone && <span className="size-1.5 rounded-full bg-workout sm:size-2" />}
        {missed && <span className="size-1.5 rounded-full bg-miss sm:size-2" />}
        {rest && (
          <>
            <span className="h-1 w-2.5 rounded-full bg-rest sm:hidden" />
            <span className="hidden text-[11px] leading-none text-faint sm:inline">Rest</span>
          </>
        )}
      </span>
    </button>
  )
}

function Legend({ className }: { className?: string }) {
  const d = useData()
  const target = d.settings.dailyTargetPct
  const training = trainingOn(d)
  const items: [ReactNode, string][] = [
    [<span className="size-3.5 rounded-[5px] border border-done/40 bg-done/20" />, target >= 100 ? 'Completed habits' : `Completed habits (${target}%+)`],
    ...(training ? ([[<span className="size-2 rounded-full bg-workout" />, 'Completed workout']] as [ReactNode, string][]) : []),
    [<span className="size-3.5 rounded-[5px] border border-remind/35 bg-remind/15" />, 'Partially completed'],
    ...(training ? ([[<span className="h-1 w-3 rounded-full bg-rest" />, 'Rest day']] as [ReactNode, string][]) : []),
    [
      <span className="flex items-center gap-1">
        <span className="size-3.5 rounded-[5px] border border-miss/35 bg-miss/15" />
        <span className="size-2 rounded-full bg-miss" />
      </span>,
      'Missed',
    ],
  ]
  return (
    <Card className={cx('p-4', className)}>
      <h3 className="mb-3 text-sm font-semibold">Legend</h3>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-2.5 sm:grid-cols-3 lg:grid-cols-1">
        {items.map(([swatch, label]) => (
          <li key={label} className="flex items-center gap-2.5 text-[13px] text-muted">
            <span className="flex w-7 shrink-0 items-center justify-center" aria-hidden>
              {swatch}
            </span>
            {label}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-faint">A ring marks today. Faded days are still to come.</p>
    </Card>
  )
}

function MonthSummary({ data, month, now }: { data: AppData; month: ISODate; now: ISODate }) {
  const s = data.settings
  const sum = useMemo(() => {
    const end = addDays(month, daysInMonth(month) - 1)
    const dates = trackedDates(data, month, end, now)
    return { tracked: dates.length > 0, habits: completionOver(data, dates), cons: consistency(data, dates, now), sessions: sessionTally(data, month, end, now), km: kmBetween(data, month, end) }
  }, [data, month, now])
  return (
    <Card className="p-4">
      <h3 className="text-sm font-semibold">{monthLabel(month)}</h3>
      {!sum.tracked && sum.km === 0 ? (
        <p className="mt-2 text-sm text-muted">{month > now ? 'This month has not started yet.' : 'Nothing was tracked this month.'}</p>
      ) : (
        <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-3">
          <SummaryItem label="Habits done" value={sum.habits.total ? `${sum.habits.pct}%` : '–'} />
          <SummaryItem label="Days on target" value={sum.cons.judged ? `${sum.cons.on} of ${sum.cons.judged}` : '–'} />
          <SummaryItem label="Sessions done" value={sum.sessions.scheduled ? `${sum.sessions.done} of ${sum.sessions.scheduled}` : '–'} />
          <SummaryItem label="Distance" value={sum.km > 0 ? units.distance(sum.km, s, 1) : '–'} />
        </dl>
      )}
    </Card>
  )
}

function SummaryItem({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 text-lg font-semibold tabular-nums">{value}</dd>
    </div>
  )
}

// ---------------------------------------------------------------- day sheet

function DayDetail({ data, date, now }: { data: AppData; date: ISODate; now: ISODate }) {
  const s = data.settings
  const future = date > now
  const tracked = date >= firstDay(data)
  const habits = habitsFor(data, date)
  const done = habits.filter((h) => h.done).length
  const pct = habits.length ? Math.round((done / habits.length) * 100) : 0
  const plan = data.week[weekdayOf(date)]
  const sessions = sessionsFor(data, date)
  const runs = runsOn(data, date)
  const planned = new Set(sessions.map((t) => t.id))
  const otherWorkouts = workoutsOn(data, date).filter((w) => !planned.has(w.templateId))
  const day = data.days[date]
  const entry = data.journal[date]
  const notes = [
    ...data.habits.map((h) => ({ key: h.id, label: h.name, text: data.habitLogs[habitKey(h.id, date)]?.note?.trim() ?? '' })),
    ...workoutsOn(data, date).map((w) => ({ key: w.id, label: w.title, text: w.notes.trim() })),
  ].filter((n) => n.text)

  return (
    <div className="space-y-6 pb-2">
      {/* Summary */}
      <div className="flex items-center gap-4">
        <ProgressRing value={pct} size={64} stroke={7} tone={pct === 100 ? 'done' : pct > 0 ? 'remind' : 'text'} label={habits.length ? `${pct}% of habits done` : 'No habits scheduled'}>
          <span className="text-sm font-semibold tabular-nums">{habits.length && !future ? `${pct}%` : '–'}</span>
        </ProgressRing>
        <div className="min-w-0">
          <div className="font-medium">{future ? `${plural(habits.length, 'habit')} planned` : habits.length ? `${done} of ${plural(habits.length, 'habit')} done` : 'No habits scheduled'}</div>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {date === now && <Badge tone="done">Today</Badge>}
            {future && <Badge>Upcoming</Badge>}
            {!future && !tracked && <Badge>Before you started</Badge>}
            {sessions.length === 0 ? <Badge tone="rest">Rest day</Badge> : <Badge tone="workout">{plan?.label || plural(sessions.length, 'session')}</Badge>}
          </div>
        </div>
      </div>

      {/* Habits */}
      <DetailSection title="Habits" count={habits.length ? `${done}/${habits.length}` : undefined}>
        {habits.length === 0 ? (
          <p className="text-sm text-muted">No habits were scheduled for this day.</p>
        ) : (
          <ul className="-mx-2">
            {habits.map(({ habit, done: isDone, value }) => {
              const toggle = () => !future && actions.setHabitDone(habit.id, date, !isDone)
              return (
                <li
                  key={habit.id}
                  onClick={toggle}
                  className={cx('flex min-h-[52px] items-center gap-3 rounded-xl px-2 py-1.5', !future && 'cursor-pointer hover:bg-surface2/60')}
                >
                  <CheckCircle checked={isDone} onChange={(v) => actions.setHabitDone(habit.id, date, v)} disabled={future} label={`${habit.name}, ${isDone ? 'done' : 'not done'}`} />
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-surface2 text-muted">
                    <HabitIcon name={habit.icon} className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={cx('block truncate text-[15px]', isDone && 'text-muted')}>{habit.name}</span>
                    {habit.target > 1 && (
                      <span className="block text-xs tabular-nums text-faint">
                        {value} of {habit.target} {habit.unit}
                      </span>
                    )}
                    {habit.link !== 'none' && habit.target <= 1 && <span className="block text-xs text-faint">Ticks itself from your {LINK_SOURCE[habit.link]}</span>}
                  </span>
                </li>
              )
            })}
          </ul>
        )}
        {future && habits.length > 0 && <p className="mt-2 text-xs text-faint">You can tick these off on the day.</p>}
      </DetailSection>

      {/* Training */}
      <DetailSection title="Training">
        {sessions.length === 0 && otherWorkouts.length === 0 ? (
          <div className="flex items-start gap-3 rounded-xl bg-surface2/60 px-3 py-3">
            <Moon className="mt-0.5 size-[18px] shrink-0 text-faint" aria-hidden />
            <div>
              <div className="text-[15px] font-medium">Rest day</div>
              <p className="mt-0.5 text-sm text-muted">{plan?.note || 'Recovery counts too. Rest days never break your streak.'}</p>
            </div>
          </div>
        ) : (
          <ul className="space-y-2">
            {sessions.map((t) => (
              <SessionRow key={t.id} data={data} date={date} t={t} now={now} tracked={tracked} runs={runs} />
            ))}
            {otherWorkouts.map((w) => (
              <li key={w.id}>
                <RowLink href={`#/workouts/${w.date}/${w.templateId}`}>
                  <KindIcon kind={w.kind} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-medium">{w.title}</span>
                    <span className="block text-xs text-faint">Not in the plan for this day{w.durationMin ? ` · ${units.minutes(w.durationMin)}` : ''}</span>
                  </span>
                  <Badge tone={w.completed ? 'done' : 'remind'}>{w.completed ? 'Done' : 'Started'}</Badge>
                </RowLink>
              </li>
            ))}
          </ul>
        )}
      </DetailSection>

      {/* Runs */}
      {runs.length > 0 && (
        <DetailSection title="Runs" count={String(runs.length)}>
          <ul className="space-y-2">
            {runs.map((r) => (
              <li key={r.id}>
                <RowLink href={`#/running/${r.id}`}>
                  <Footprints className="size-[18px] shrink-0 text-workout" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-medium tabular-nums">
                      {units.distance(r.distanceKm, s)}
                      {r.durationS > 0 && <span className="font-normal text-muted"> · {formatDuration(r.durationS)} · {units.pace(paceSecPerKm(r), s)}</span>}
                    </span>
                    {r.notes.trim() && <span className="mt-0.5 line-clamp-2 block text-xs text-faint">{r.notes}</span>}
                  </span>
                  <Badge tone="workout">{RUN_TYPE[r.type]}</Badge>
                </RowLink>
              </li>
            ))}
          </ul>
        </DetailSection>
      )}

      {/* Water and sleep */}
      {!future && (
        <div className="grid grid-cols-2 gap-2">
          <MiniTile icon={<Droplets className="size-4 text-workout" aria-hidden />} label="Water" value={day?.waterMl ? units.water(day.waterMl) : 'Not logged'} hint={`Target ${units.water(s.waterTargetMl)}`} />
          <MiniTile icon={<Moon className="size-4 text-muted" aria-hidden />} label="Sleep" value={day?.sleepHours != null ? `${day.sleepHours} h` : 'Not logged'} hint={`Target ${s.sleepTargetHours} h`} />
        </div>
      )}

      {/* Notes */}
      {notes.length > 0 && (
        <DetailSection title="Notes">
          <ul className="space-y-2.5">
            {notes.map((n) => (
              <li key={n.key} className="text-sm">
                <div className="text-xs text-faint">{n.label}</div>
                <p className="mt-0.5 whitespace-pre-wrap break-words">{n.text}</p>
              </li>
            ))}
          </ul>
        </DetailSection>
      )}

      {/* Journal */}
      {!future && <JournalCard date={date} entry={entry} />}
    </div>
  )
}

const LINK_SOURCE: Record<string, string> = { water: 'water log', sleep: 'sleep log', journal: 'journal', workout: 'workouts', run: 'runs' }
const RUN_TYPE: Record<RunLog['type'], string> = { interval: 'Intervals', easy: 'Easy', long: 'Long', other: 'Run' }

function DetailSection({ title, count, children }: { title: string; count?: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 flex items-baseline gap-2 text-sm font-semibold">
        {title}
        {count && <span className="font-normal tabular-nums text-faint">{count}</span>}
      </h3>
      {children}
    </section>
  )
}

function RowLink({ href, children }: { href?: string; children: ReactNode }) {
  const cls = 'flex min-h-[56px] items-center gap-3 rounded-xl border border-line bg-surface2/50 px-3 py-2.5'
  if (!href) return <div className={cls}>{children}</div>
  return (
    <a href={href} className={cx(cls, 'transition-colors hover:border-faint/60')}>
      {children}
      <ChevronRight className="-mr-1 size-4 shrink-0 text-faint" aria-hidden />
    </a>
  )
}

function SessionRow({ data, date, t, now, tracked, runs }: { data: AppData; date: ISODate; t: SessionTemplate; now: ISODate; tracked: boolean; runs: RunLog[] }) {
  const s = data.settings
  const state = sessionState(data, date, t, now)
  const future = date > now
  let href: string | undefined
  if (!future) {
    if (t.kind === 'run') {
      const run = runs.find((r) => r.templateId === t.id) ?? runs.find((r) => r.templateId === null)
      href = run ? `#/running/${run.id}` : `#/running/new?date=${date}&template=${t.id}`
    } else {
      href = `#/workouts/${date}/${t.id}`
    }
  }
  const km = longRunKm(data, t, date)
  const detail = km != null ? `${units.distance(km, s, 1)} planned` : t.kind === 'run' ? (state === 'done' ? 'Run logged' : future ? 'Planned run' : 'Tap to log this run') : `${plural(t.exercises.length, t.kind === 'hyrox' ? 'station' : 'exercise')}`
  return (
    <li>
      <RowLink href={href}>
        <span className={cx('flex size-8 shrink-0 items-center justify-center rounded-lg', state === 'done' ? 'bg-done/15 text-done' : 'bg-workout/15 text-workout')}>
          <KindIcon kind={t.kind} className="size-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-medium">{t.title}</span>
          <span className="block text-xs text-faint">{detail}</span>
        </span>
        {tracked || future ? <Badge tone={SESSION_TONE[state]}>{SESSION_LABEL[state]}</Badge> : <Badge>Not tracked</Badge>}
      </RowLink>
    </li>
  )
}

function MiniTile({ icon, label, value, hint }: { icon: ReactNode; label: string; value: string; hint: string }) {
  return (
    <div className="rounded-xl border border-line bg-surface2/50 px-3 py-2.5">
      <div className="flex items-center gap-1.5 text-xs text-muted">
        {icon}
        {label}
      </div>
      <div className="mt-1 text-[15px] font-semibold tabular-nums">{value}</div>
      <div className="text-xs text-faint">{hint}</div>
    </div>
  )
}

function JournalCard({ date, entry }: { date: ISODate; entry: AppData['journal'][string] | undefined }) {
  const answer = entry ? [entry.day, entry.accomplished, entry.workout, entry.energy, entry.improve, entry.notes].find((x) => x && x.trim()) : undefined
  const written = Boolean(entry && (entry.mood || answer))
  return (
    <DetailSection title="Journal">
      <a href={`#/journal/${date}`} className="flex min-h-[56px] items-start gap-3 rounded-xl border border-line bg-surface2/50 px-3 py-3 transition-colors hover:border-faint/60">
        {written ? <BookOpen className="mt-0.5 size-[18px] shrink-0 text-done" aria-hidden /> : <NotebookPen className="mt-0.5 size-[18px] shrink-0 text-faint" aria-hidden />}
        <span className="min-w-0 flex-1">
          {written && entry ? (
            <>
              <span className="block text-[15px] font-medium">{entry.mood ? `Mood: ${MOOD_LABEL[entry.mood]}` : 'Journal entry'}</span>
              {answer && <span className="mt-0.5 line-clamp-3 block whitespace-pre-wrap break-words text-sm text-muted">{answer}</span>}
              <span className="mt-1.5 block text-xs font-medium text-workout">Open entry</span>
            </>
          ) : (
            <>
              <span className="block text-[15px] font-medium">No entry for this day</span>
              <span className="mt-0.5 block text-xs font-medium text-workout">Write one</span>
            </>
          )}
        </span>
      </a>
    </DetailSection>
  )
}
