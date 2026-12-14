// What was completed and missed in one Monday-to-Sunday week.
import { Check, ChevronLeft, ChevronRight, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { addDays, formatShort, startOfWeek, today, WEEKDAYS_SHORT, weekdayOf } from '../../lib/dates'
import { firstDay } from '../../lib/logic'
import type { AppData } from '../../lib/types'
import { Badge, Card, cx, IconButton, ProgressBar, Section } from '../../ui'
import { SESSION_LABEL, SESSION_TONE, shortTitle } from './bits'
import { weekReport, type ReportDay, type ReportItem } from './stats'

export function WeeklyReport({ data }: { data: AppData }) {
  const now = today()
  const thisMonday = startOfWeek(now)
  const firstMonday = startOfWeek(firstDay(data))
  const [monday, setMonday] = useState(thisMonday)
  const report = useMemo(() => weekReport(data, monday, now), [data, monday, now])

  const name = monday === thisMonday ? 'This week' : monday === addDays(thisMonday, -7) ? 'Last week' : `${formatShort(monday)} – ${formatShort(addDays(monday, 6))}`

  return (
    <Section
      title="Weekly report"
      action={
        <div className="flex items-center">
          <IconButton label="Previous week" className="size-11 disabled:pointer-events-none disabled:opacity-30" disabled={monday <= firstMonday} onClick={() => setMonday(addDays(monday, -7))}>
            <ChevronLeft className="size-5" />
          </IconButton>
          <span className="min-w-[92px] text-center text-sm font-medium tabular-nums" aria-live="polite">
            {name}
          </span>
          <IconButton label="Next week" className="size-11 disabled:pointer-events-none disabled:opacity-30" disabled={monday >= thisMonday} onClick={() => setMonday(addDays(monday, 7))}>
            <ChevronRight className="size-5" />
          </IconButton>
        </div>
      }
    >
      <Card className="p-4 sm:p-5">
        <div className="text-xs text-faint">
          {formatShort(report.monday)} – {formatShort(addDays(report.monday, 6))}
        </div>
        <p className="mt-1 text-[15px] leading-snug">{report.summary}</p>

        <ul className="mt-4 divide-y divide-line border-y border-line">
          {report.days.map((day) => (
            <DayRow key={day.date} day={day} isToday={day.date === now} />
          ))}
        </ul>

        <div className="mt-4 grid gap-5 sm:grid-cols-2">
          <ItemList title="Completed" tone="done" items={report.completed} empty={report.current ? 'Nothing completed yet this week.' : 'Nothing was completed this week.'} />
          <ItemList title="Missed" tone="miss" items={report.missed} empty="Nothing missed." />
        </div>
      </Card>
    </Section>
  )
}

function DayRow({ day, isToday }: { day: ReportDay; isToday: boolean }) {
  const c = day.habits
  return (
    <li className={cx('grid grid-cols-[52px_minmax(0,1fr)_64px] items-center gap-3 py-2.5', day.future && 'opacity-50')}>
      <div>
        <div className={cx('text-sm font-medium', isToday && 'text-done')}>{WEEKDAYS_SHORT[weekdayOf(day.date)]}</div>
        <div className="text-xs tabular-nums text-faint">{formatShort(day.date)}</div>
      </div>
      <div className="flex min-w-0 flex-wrap gap-1.5">
        {!day.tracked && !day.future ? (
          <span className="text-xs text-faint">Before you started</span>
        ) : day.rest ? (
          <Badge tone="rest">Rest</Badge>
        ) : (
          day.sessions.map((s) => (
            <Badge key={s.template.id} tone={SESSION_TONE[s.state]} className="max-w-full">
              {s.state === 'done' && <Check className="size-3 shrink-0" strokeWidth={3} aria-hidden />}
              {s.state === 'missed' && <X className="size-3 shrink-0" strokeWidth={3} aria-hidden />}
              <span className="truncate">{shortTitle(s.template.title)}</span>
              <span className="sr-only">: {SESSION_LABEL[s.state]}</span>
            </Badge>
          ))
        )}
      </div>
      <div className="text-right">
        {c.total > 0 ? (
          <>
            <div className="text-sm tabular-nums">
              {c.done}/{c.total}
              <span className="sr-only"> habits</span>
            </div>
            <ProgressBar value={c.pct} tone={c.done === c.total ? 'done' : c.done > 0 ? 'remind' : 'miss'} className="mt-1 h-1" label={`${c.pct}% of habits`} />
          </>
        ) : (
          <span className="text-xs text-faint">{day.future ? 'Upcoming' : '–'}</span>
        )}
      </div>
    </li>
  )
}

function ItemList({ title, tone, items, empty }: { title: string; tone: 'done' | 'miss'; items: ReportItem[]; empty: string }) {
  const sessions = items.filter((i) => i.kind === 'session')
  const habits = items.filter((i) => i.kind === 'habit')
  return (
    <div>
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <span className={cx('flex size-5 items-center justify-center rounded-full', tone === 'done' ? 'bg-done/15 text-done' : 'bg-miss/15 text-miss')}>
          {tone === 'done' ? <Check className="size-3" strokeWidth={3} aria-hidden /> : <X className="size-3" strokeWidth={3} aria-hidden />}
        </span>
        {title}
        <span className="font-normal tabular-nums text-faint">{items.length}</span>
      </h3>
      {items.length === 0 ? (
        <p className="mt-2 text-sm text-muted">{empty}</p>
      ) : (
        <div className="mt-2 space-y-3">
          {sessions.length > 0 && <Group label="Sessions" items={sessions.map((i) => ({ ...i, label: shortTitle(i.label) }))} />}
          {habits.length > 0 && <Group label="Habits" items={habits} />}
        </div>
      )}
    </div>
  )
}

function Group({ label, items }: { label: string; items: ReportItem[] }) {
  return (
    <div>
      <div className="mb-1 text-xs text-faint">{label}</div>
      <ul className="space-y-1">
        {items.map((i) => (
          <li key={i.key} className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate">{i.label}</span>
            <span className="shrink-0 text-xs tabular-nums text-muted">{i.detail}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
