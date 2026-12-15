import { ChevronLeft, ChevronRight, Minus, PenLine, Pencil, Plus } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import type { PageProps } from '../App'
import { WEEKDAYS_SHORT, addDays, addMonths, formatShort, fromISO, monthDates, monthLabel, range, startOfMonth, startOfWeek, today, weekDates, weekdayOf } from '../lib/dates'
import { habitBestStreak, habitDone, habitKey, habitRate, habitStreak, habitValue, isScheduled } from '../lib/logic'
import { actions, toast, useData } from '../lib/store'
import type { AppData, Habit, ISODate } from '../lib/types'
import { Heatmap } from '../ui/charts'
import { Badge, Button, Card, CheckCircle, IconButton, PageHeader, ProgressBar, Section, Stat, Textarea, cx } from '../ui'
import { HabitIcon } from '../ui/icons'
import { ButtonLink, NotFound, counterStep, doneThisWeek, isAutoDone, linkInfo, relativeDay, scheduleSummary, targetSummary } from './home/habitHelpers'
import { toggleHabit } from './home/HabitRow'
import { FeatureTour, TourButton } from '../ui/FeatureTour'

export default function HabitDetail({ params }: PageProps) {
  const data = useData()
  const habit = data.habits.find((h) => h.id === params.id)
  if (!habit) {
    return (
      <div>
        <PageHeader title="Habit" backTo="/habits" />
        <NotFound title="Habit not found" text="It may have been deleted. Your other habits are still here." href="#/habits?tab=all" linkLabel="Back to habits" />
      </div>
    )
  }
  return <Detail key={habit.id} data={data} habit={habit} />
}

// How a habit did on one day, for the month grid and the heatmap.
type DayState = 'done' | 'partial' | 'missed' | 'off' | 'open' | 'future'

function dayState(data: AppData, h: Habit, d: ISODate, now: ISODate): DayState {
  if (d > now) return 'future'
  if (d < h.createdAt && !habitDone(data, h, d)) return 'off'
  const done = habitDone(data, h, d)
  if (done) return 'done'
  // A weekly habit is only "missed" once its week is over without reaching
  // the count; single days off are fine.
  if (h.schedule.type === 'weekly') {
    const weekEnd = addDays(startOfWeek(d), 6)
    if (weekEnd >= now) return d === now ? 'open' : 'off'
    return doneThisWeek(data, h, d) < h.schedule.timesPerWeek ? 'missed' : 'off'
  }
  if (!isScheduled(data, h, d)) return 'off'
  if (d === now) return 'open'
  if (h.target > 1 && habitValue(data, h, d) > 0) return 'partial'
  return 'missed'
}

// Best run of weeks that reached a weekly habit's count.
function bestWeeklyStreak(data: AppData, h: Habit, now: ISODate): number {
  if (h.schedule.type !== 'weekly') return 0
  const need = h.schedule.timesPerWeek
  let best = 0
  let run = 0
  for (let wk = startOfWeek(h.createdAt); wk <= now; wk = addDays(wk, 7)) {
    const met = doneThisWeek(data, h, wk) >= need
    if (met) best = Math.max(best, ++run)
    else if (addDays(wk, 6) < now) run = 0
  }
  return best
}

function firstDayOf(data: AppData, h: Habit): ISODate {
  let first = h.createdAt
  for (const log of Object.values(data.habitLogs)) if (log.habitId === h.id && log.date < first) first = log.date
  return first
}

function Detail({ data, habit: h }: { data: AppData; habit: Habit }) {
  const now = today()
  const weekly = h.schedule.type === 'weekly'
  const first = useMemo(() => firstDayOf(data, h), [data, h])

  const stats = useMemo(() => {
    const streak = habitStreak(data, h, now)
    const best = weekly ? bestWeeklyStreak(data, h, now) : habitBestStreak(data, h, now)
    const rate = habitRate(data, h, 30, now)
    const total = range(first, now).filter((d) => habitDone(data, h, d)).length
    return { streak, best: Math.max(best, streak), rate, total }
  }, [data, h, now, weekly, first])

  const unit = (n: number) => (weekly ? (n === 1 ? 'week' : 'weeks') : n === 1 ? 'day' : 'days')
  const target = targetSummary(h)

  return (
    <div>
      <PageHeader
        title={h.name}
        subtitle={
          <>
            {scheduleSummary(h.schedule)}
            {target ? ` · ${target}` : ''}
          </>
        }
        backTo="/habits"
        actions={
          <>
            <TourButton id="habit-detail" />
            <ButtonLink href={`#/habits/${h.id}/edit`} icon={<Pencil className="size-4" />}>
              Edit
            </ButtonLink>
          </>
        }
      />
      <FeatureTour
        id="habit-detail"
        steps={[
          { target: 'habit-stats', title: 'Your streaks', text: 'Your current and best streak for this habit, and how often you have done it lately.' },
          { target: 'habit-calendar', title: 'Every day at a glance', text: 'Each month shows the days you did it and the ones you missed.' },
          { target: 'habit-notes', title: 'Notes', text: 'Add a quick note on any day: what helped, what got in the way.' },
        ]}
      />

      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-6">
        <Card className="p-5" tip="habit-stats">
          <div className="flex items-start gap-4">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-done/15 text-done">
              <HabitIcon name={h.icon} className="size-6" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm text-muted">Since {formatShort(h.createdAt)}</span>
                {h.archived && <Badge tone="rest">Archived</Badge>}
                {h.link !== 'none' && <Badge tone="done">Auto</Badge>}
              </div>
              {h.link !== 'none' && <p className="mt-1.5 text-sm text-muted">{linkInfo(h.link, data.settings).text}</p>}
              {h.note ? <p className="mt-2 whitespace-pre-wrap text-[15px] leading-relaxed">{h.note}</p> : <p className="mt-2 text-sm text-faint">No note. Add one with Edit.</p>}
            </div>
          </div>
        </Card>

        <TodayCard data={data} habit={h} now={now} />
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:mt-6">
        <Stat label="Current streak" value={<Num n={stats.streak} unit={unit(stats.streak)} />} tone={stats.streak ? 'done' : 'text'} />
        <Stat label="Best streak" value={<Num n={stats.best} unit={unit(stats.best)} />} />
        <Stat label="Last 30 days" value={stats.rate.total ? `${stats.rate.pct}%` : '–'} hint={stats.rate.total ? `${stats.rate.done} of ${stats.rate.total} scheduled days` : 'Nothing scheduled yet'} />
        <Stat label="Total completions" value={stats.total} hint={`Since ${formatShort(first)}`} />
      </div>

      <div className="lg:grid lg:grid-cols-2 lg:items-start lg:gap-6">
        <MonthCard data={data} habit={h} now={now} first={first} />
        <div>
          <HeatmapCard data={data} habit={h} now={now} />
          <Notes data={data} habit={h} now={now} />
        </div>
      </div>
    </div>
  )
}

function Num({ n, unit }: { n: number; unit: string }) {
  return (
    <>
      {n}
      <span className="ml-1 text-sm font-medium text-muted">{unit}</span>
    </>
  )
}

// ------------------------------------------------------------------ today

function TodayCard({ data, habit: h, now }: { data: AppData; habit: Habit; now: ISODate }) {
  if (h.archived) {
    return (
      <Card className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center">
        <p className="flex-1 text-sm text-muted">This habit is archived, so it no longer shows up on your days. Its history is kept.</p>
        <Button
          onClick={() => {
            actions.archiveHabit(h.id, false)
            toast('Habit restored', 'success')
          }}
        >
          Restore
        </Button>
      </Card>
    )
  }
  const scheduled = isScheduled(data, h, now)
  const done = habitDone(data, h, now)
  const value = habitValue(data, h, now)
  const counted = h.target > 1
  const step = counterStep(h)
  const auto = isAutoDone(data, h, now, done)

  if (!scheduled) {
    return (
      <Card className="p-5">
        <div className="font-medium">Not due today</div>
        <p className="mt-1 text-sm text-muted">
          {h.schedule.type === 'weekly' ? `You have reached ${h.schedule.timesPerWeek} this week.` : `Scheduled: ${scheduleSummary(h.schedule)}.`}
        </p>
      </Card>
    )
  }

  return (
    <Card className="p-3 pr-2">
      <div className="flex items-center gap-2">
        <div className="flex size-12 shrink-0 cursor-pointer items-center justify-center" onClick={() => toggleHabit(data, h, now, done, !done)}>
          <CheckCircle size="lg" checked={done} onChange={(v) => toggleHabit(data, h, now, done, v)} label={`${h.name} today`} />
        </div>
        <div className="min-w-0 flex-1">
          <div className={cx('font-medium', done && 'text-done')}>{done ? 'Done today' : 'Not done yet today'}</div>
          <div className="text-xs tabular-nums text-muted">
            {counted ? `${value} / ${h.target}${h.unit ? ' ' + h.unit : ''}` : weeklyText(data, h, now)}
            {auto ? ' · ticked automatically' : ''}
          </div>
          {counted && (
            <div className="mt-1.5 h-1 max-w-[200px] overflow-hidden rounded-full">
              <ProgressBar value={(value / h.target) * 100} label="Progress today" />
            </div>
          )}
        </div>
        {counted && (
          <div className="flex shrink-0">
            <IconButton label={`Remove ${step}`} className="size-11 disabled:opacity-30" disabled={value <= 0} onClick={() => actions.setHabitValue(h.id, now, Math.max(0, value - step))}>
              <Minus className="size-4" />
            </IconButton>
            <IconButton label={`Add ${step}`} className="size-11" onClick={() => actions.setHabitValue(h.id, now, value + step)}>
              <Plus className="size-4" />
            </IconButton>
          </div>
        )}
      </div>
    </Card>
  )
}

function weeklyText(data: AppData, h: Habit, now: ISODate): string {
  if (h.schedule.type !== 'weekly') return relativeDay(now, now)
  return `${doneThisWeek(data, h, now)} of ${h.schedule.timesPerWeek} this week`
}

// ------------------------------------------------------------------ month

const CELL: Record<DayState, string> = {
  done: 'bg-done text-[#04170f] font-semibold',
  partial: 'bg-remind/15 text-remind',
  missed: 'bg-miss/15 text-miss',
  off: 'bg-surface2 text-faint',
  open: 'bg-surface2 text-text',
  future: 'text-faint/50',
}

const STATE_TEXT: Record<DayState, string> = {
  done: 'done',
  partial: 'partly done',
  missed: 'missed',
  off: 'not scheduled',
  open: 'not done yet',
  future: 'upcoming',
}

function MonthCard({ data, habit: h, now, first }: { data: AppData; habit: Habit; now: ISODate; first: ISODate }) {
  const thisMonth = startOfMonth(now)
  const [month, setMonth] = useState(thisMonth)
  const cells = useMemo(() => monthDates(month).map((d) => ({ d, s: dayState(data, h, d, now) })), [data, h, month, now])
  const lead = weekdayOf(month)
  const counts = cells.reduce((acc, c) => ((acc[c.s] = (acc[c.s] ?? 0) + 1), acc), {} as Partial<Record<DayState, number>>)

  return (
    <Section title="Calendar" tip="habit-calendar">
      <Card className="p-4 sm:p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <IconButton label="Previous month" className="size-11 disabled:opacity-25" disabled={month <= startOfMonth(first)} onClick={() => setMonth(addMonths(month, -1))}>
            <ChevronLeft className="size-5" />
          </IconButton>
          <div className="text-center">
            <div className="font-medium">{monthLabel(month)}</div>
            <div className="text-xs tabular-nums text-muted">
              {counts.done ?? 0} done{counts.missed ? ` · ${counts.missed} missed` : ''}
            </div>
          </div>
          <IconButton label="Next month" className="size-11 disabled:opacity-25" disabled={month >= thisMonth} onClick={() => setMonth(addMonths(month, 1))}>
            <ChevronRight className="size-5" />
          </IconButton>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center">
          {WEEKDAYS_SHORT.map((w) => (
            <div key={w} className="pb-1 text-[11px] text-faint" aria-hidden>
              {w.slice(0, 2)}
            </div>
          ))}
          {Array.from({ length: lead }, (_, i) => (
            <div key={`lead-${i}`} aria-hidden />
          ))}
          {cells.map(({ d, s }) => (
            <div
              key={d}
              title={`${formatShort(d)}: ${STATE_TEXT[s]}`}
              className={cx('flex aspect-square max-h-12 w-full items-center justify-center rounded-lg text-[13px] tabular-nums', CELL[s], d === now && 'ring-2 ring-inset ring-text/70')}
            >
              {fromISO(d).getDate()}
              <span className="sr-only">, {STATE_TEXT[s]}</span>
            </div>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted" aria-hidden>
          <Key className="bg-done">Done</Key>
          <Key className="bg-miss/60">Missed</Key>
          {h.target > 1 && <Key className="bg-remind/70">Partly done</Key>}
          <Key className="bg-surface2 ring-1 ring-line">Not scheduled</Key>
        </div>
      </Card>
    </Section>
  )
}

function Key({ className, children }: { className: string; children: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={cx('size-2.5 rounded-[3px]', className)} />
      {children}
    </span>
  )
}

// ---------------------------------------------------------------- heatmap

function HeatmapCard({ data, habit: h, now }: { data: AppData; habit: Habit; now: ISODate }) {
  const cells = useMemo(() => {
    // One column per week, oldest on the left; rows are Monday to Sunday.
    const start = addDays(startOfWeek(now), -7 * 11)
    const out: { date: string; state: 'done' | 'missed' | 'off' | 'future' | 'partial' }[] = []
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 12; c++) {
        const d = addDays(start, c * 7 + r)
        const s = dayState(data, h, d, now)
        out.push({ date: d, state: s === 'open' ? 'future' : s })
      }
    }
    return out
  }, [data, h, now])
  const thisWeek = weekDates(now)

  return (
    <Section title="Last 12 weeks">
      <Card className="p-4 sm:p-5">
        <div className="flex gap-2">
          <div className="grid grid-rows-7 gap-1 text-[10px] leading-none text-faint" aria-hidden>
            {WEEKDAYS_SHORT.map((w, i) => (
              <span key={w} className="flex items-center">
                {i % 2 === 0 ? w : ''}
              </span>
            ))}
          </div>
          <div className="min-w-0 flex-1">
            <Heatmap cells={cells} columns={12} label={`${h.name}, last 12 weeks`} />
          </div>
        </div>
        <div className="mt-2 flex justify-between pl-8 text-[11px] text-faint">
          <span>{formatShort(addDays(thisWeek[0], -77))}</span>
          <span>This week</span>
        </div>
      </Card>
    </Section>
  )
}

// ------------------------------------------------------------------ notes

function Notes({ data, habit: h, now }: { data: AppData; habit: Habit; now: ISODate }) {
  // The editor opens only to write or change a note, and closes on save, so a
  // saved note shows once (in the list), never also as text left in a box.
  const [noteDate, setNoteDate] = useState<ISODate | null>(null)
  const editorRef = useRef<HTMLDivElement>(null)
  const todayNote = data.habitLogs[habitKey(h.id, now)]?.note.trim() ?? ''
  const notes = useMemo(
    () =>
      Object.values(data.habitLogs)
        .filter((l) => l.habitId === h.id && l.note.trim())
        .sort((a, b) => (a.date < b.date ? 1 : -1))
        .slice(0, 12),
    [data, h.id],
  )

  return (
    <Section title="Notes" tip="habit-notes">
      <div ref={editorRef}>
        {noteDate ? (
          <NoteEditor key={noteDate} data={data} habit={h} date={noteDate} now={now} onDone={() => setNoteDate(null)} />
        ) : (
          <Button className="w-full" icon={<PenLine className="size-4" aria-hidden />} onClick={() => setNoteDate(now)}>
            {todayNote ? "Edit today's note" : 'Add a note for today'}
          </Button>
        )}
      </div>
      {notes.length > 0 ? (
        <div className="card mt-3 divide-y divide-line/70">
          {notes.map((l) => (
            <div key={l.date} className="flex items-start gap-3 px-4 py-3">
              <span className={cx('mt-1.5 size-2 shrink-0 rounded-full', habitDone(data, h, l.date) ? 'bg-done' : 'bg-line')} aria-hidden />
              <div className="min-w-0 flex-1">
                <div className="text-xs text-muted">{relativeDay(l.date, now)}</div>
                <p className="mt-0.5 line-clamp-3 whitespace-pre-wrap text-sm">{l.note}</p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="-my-1 h-11 shrink-0"
                aria-label={`Edit note for ${relativeDay(l.date, now)}`}
                onClick={() => {
                  setNoteDate(l.date)
                  editorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                }}
              >
                Edit
              </Button>
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-3 px-1 text-sm text-faint">No notes yet. A line about how it went helps you spot patterns later.</p>
      )}
    </Section>
  )
}

function NoteEditor({ data, habit: h, date, now, onDone }: { data: AppData; habit: Habit; date: ISODate; now: ISODate; onDone: () => void }) {
  const saved = data.habitLogs[habitKey(h.id, date)]?.note ?? ''
  const [text, setText] = useState(saved)
  const dirty = text.trim() !== saved.trim()
  const isToday = date === now

  const save = () => {
    actions.setHabitNote(h.id, date, text.trim())
    toast(text.trim() ? 'Note saved' : 'Note removed', 'success')
    onDone()
  }

  return (
    <Card className="p-4">
      <label className="block">
        <span className="mb-1.5 block text-[13px] font-medium text-muted">{isToday ? "Today's note" : `Note for ${relativeDay(date, now)}`}</span>
        <Textarea autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="How did it go?" maxLength={1000} />
      </label>
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        {saved && (
          <Button
            variant="ghost"
            onClick={() => {
              setText('')
              actions.setHabitNote(h.id, date, '')
              toast('Note removed')
              onDone()
            }}
          >
            Remove
          </Button>
        )}
        <Button variant="primary" disabled={!dirty} onClick={save}>
          Save note
        </Button>
      </div>
    </Card>
  )
}
