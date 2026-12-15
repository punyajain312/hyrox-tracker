import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Flame, ListChecks, Pencil, Plus, Sparkles } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { PageProps } from '../App'
import { addDays, daysBetween, formatLong, today } from '../lib/dates'
import { activeHabits, completion, habitRate, habitStreak, habitsFor } from '../lib/logic'
import { navigate, useQuery } from '../lib/router'
import { actions, toast, useData } from '../lib/store'
import type { AppData, ISODate } from '../lib/types'
import { Button, Card, EmptyState, IconButton, PageHeader, ProgressBar, Section, Segmented, cx } from '../ui'
import { HabitIcon } from '../ui/icons'
import { ButtonLink, IconLink, isValidDate, relativeDay, scheduleSummary, targetSummary } from './home/habitHelpers'
import { HabitList } from './home/HabitRow'

type Tab = 'today' | 'all'

export default function Habits(_props: PageProps) {
  const data = useData()
  const q = useQuery()
  const now = today()
  const tab: Tab = q.get('tab') === 'all' ? 'all' : 'today'
  const d = q.get('d')
  const date = isValidDate(d) && d <= now ? d : now
  const activeCount = data.habits.filter((h) => !h.archived).length

  // Tab and day live in the URL, so Back from a habit returns to the same view.
  const setTab = (t: Tab) => navigate(t === 'all' ? `/habits?tab=all${date === now ? '' : `&d=${date}`}` : date === now ? '/habits' : `/habits?d=${date}`, { replace: true })
  const setDate = (next: ISODate) => navigate(next === now ? '/habits' : `/habits?d=${next}`, { replace: true })

  return (
    <div>
      <PageHeader
        title="Habits"
        subtitle={activeCount ? `${activeCount} active ${activeCount === 1 ? 'habit' : 'habits'}` : undefined}
        actions={
          <>
            <ButtonLink href="#/habits/templates" icon={<Sparkles className="size-4" />}>
              <span className="sr-only min-[360px]:not-sr-only">Templates</span>
            </ButtonLink>
            <ButtonLink href="#/habits/new" variant="primary" icon={<Plus className="size-4" />}>
              New
            </ButtonLink>
          </>
        }
      />
      <Segmented<Tab>
        label="View"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'today', label: 'Today' },
          { value: 'all', label: 'All habits' },
        ]}
        className="mb-5 w-full sm:w-auto sm:min-w-[280px]"
      />
      {tab === 'today' ? <DayView data={data} date={date} now={now} setDate={setDate} /> : <AllView data={data} />}
    </div>
  )
}

// ------------------------------------------------------------- today view

function DayView({ data, date, now, setDate }: { data: AppData; date: ISODate; now: ISODate; setDate: (d: ISODate) => void }) {
  const items = useMemo(() => habitsFor(data, date), [data, date])
  const c = completion(data, date)
  const ago = daysBetween(date, now)
  const hasHabits = data.habits.some((h) => !h.archived)

  return (
    <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start lg:gap-6">
      <Card className="p-2 lg:sticky lg:top-6 lg:order-2">
        <div className="flex items-center justify-between gap-2">
          <IconButton label="Previous day" className="size-11" onClick={() => setDate(addDays(date, -1))}>
            <ChevronLeft className="size-5" />
          </IconButton>
          <div className="min-w-0 text-center">
            <div className="truncate font-medium">{relativeDay(date, now)}</div>
            <div className="truncate text-xs text-muted">{date === now || ago === 1 ? formatLong(date) : `${ago} days ago`}</div>
          </div>
          <IconButton label="Next day" className="size-11 disabled:opacity-30" disabled={date >= now} onClick={() => setDate(addDays(date, 1))}>
            <ChevronRight className="size-5" />
          </IconButton>
        </div>
        <div className="border-t border-line px-3 pb-2 pt-4">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-2xl font-semibold tabular-nums tracking-tight">
              {c.done}
              <span className="text-base font-medium text-muted"> / {c.total}</span>
            </span>
            <span className={cx('text-sm tabular-nums', c.total && c.done === c.total ? 'text-done' : 'text-muted')}>{c.total ? (c.done === c.total ? 'All done' : `${c.pct}% done`) : 'Nothing due'}</span>
          </div>
          <ProgressBar value={c.pct} className="mt-2.5" label="Habits done on this day" />
          {date !== now && (
            <Button variant="ghost" size="sm" className="-ml-2 mt-3 h-11" onClick={() => setDate(now)}>
              Back to today
            </Button>
          )}
        </div>
      </Card>

      <div className="lg:order-1">
        {items.length ? (
          <HabitList data={data} items={items} date={date} />
        ) : (
          <EmptyState
            icon={<ListChecks className="size-5" />}
            title={hasHabits ? 'Nothing scheduled on this day' : 'No habits yet'}
            text={hasHabits ? 'Habits only show on the days they are scheduled, and from the day they were added.' : 'Create your first habit to start tracking it.'}
            action={
              !hasHabits && (
                <ButtonLink href="#/habits/templates" variant="done" icon={<Sparkles className="size-4" />}>
                  Browse templates
                </ButtonLink>
              )
            }
          />
        )}
      </div>
    </div>
  )
}

// --------------------------------------------------------------- all view

function AllView({ data }: { data: AppData }) {
  const [reorder, setReorder] = useState(false)
  const rows = useMemo(() => activeHabits(data).map((h) => ({ h, streak: habitStreak(data, h), rate: habitRate(data, h) })), [data])
  const archived = useMemo(() => data.habits.filter((h) => h.archived).sort((a, b) => a.name.localeCompare(b.name)), [data])

  return (
    <div className={cx(archived.length > 0 && 'lg:grid lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start lg:gap-6')}>
      <section>
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-[15px] font-semibold">Active</h2>
          {rows.length > 1 && (
            <Button variant="ghost" size="sm" className="-mr-2 h-10" aria-pressed={reorder} onClick={() => setReorder((r) => !r)}>
              {reorder ? 'Done' : 'Reorder'}
            </Button>
          )}
        </div>
        {rows.length ? (
          <div className="card divide-y divide-line/70 px-1">
            {rows.map(({ h, streak, rate }, i) => {
              const unit = h.schedule.type === 'weekly' ? (streak === 1 ? 'week' : 'weeks') : streak === 1 ? 'day' : 'days'
              const target = targetSummary(h)
              return (
                <div key={h.id} className="flex items-center gap-1 py-1">
                  <a href={`#/habits/${h.id}`} className="flex min-h-[56px] min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-1.5">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-surface2 text-muted">
                      <HabitIcon name={h.icon} className="size-[18px]" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="line-clamp-2 break-words text-[15px] leading-snug">{h.name}</div>
                      <div className="truncate text-xs text-faint">
                        {scheduleSummary(h.schedule)}
                        {target ? ` · ${target}` : ''}
                      </div>
                    </div>
                    {!reorder && (
                      <div className="shrink-0 text-right tabular-nums">
                        <div className="flex items-center justify-end gap-1 text-sm font-medium" title={`Current streak: ${streak} ${unit}`}>
                          <Flame className={cx('size-3.5', streak ? 'text-remind' : 'text-faint')} aria-hidden />
                          {streak}
                          <span className="sr-only"> {unit} streak</span>
                        </div>
                        <div className="text-xs text-faint" title="Completion over the last 30 days">
                          {rate.total ? `${rate.pct}%` : '–'}
                          <span className="sr-only"> in the last 30 days</span>
                          <span aria-hidden> · 30d</span>
                        </div>
                      </div>
                    )}
                  </a>
                  {reorder ? (
                    <div className="flex shrink-0">
                      <IconButton label={`Move ${h.name} up`} className="size-11 disabled:opacity-25" disabled={i === 0} onClick={() => actions.moveHabit(h.id, -1)}>
                        <ArrowUp className="size-4" />
                      </IconButton>
                      <IconButton label={`Move ${h.name} down`} className="size-11 disabled:opacity-25" disabled={i === rows.length - 1} onClick={() => actions.moveHabit(h.id, 1)}>
                        <ArrowDown className="size-4" />
                      </IconButton>
                    </div>
                  ) : (
                    <IconLink href={`#/habits/${h.id}/edit`} label={`Edit ${h.name}`}>
                      <Pencil className="size-4" />
                    </IconLink>
                  )}
                </div>
              )
            })}
          </div>
        ) : (
          <EmptyState
            icon={<ListChecks className="size-5" />}
            title="No active habits"
            text={archived.length ? 'Restore an archived habit below, or create a new one.' : 'Create a habit and choose the days it is due.'}
            action={
              <ButtonLink href="#/habits/new" icon={<Plus className="size-4" />}>
                New habit
              </ButtonLink>
            }
          />
        )}
      </section>

      <div className="lg:sticky lg:top-6">
        {archived.length > 0 && (
          <Section title="Archived" className="lg:mt-0">
            <p className="-mt-1 mb-3 text-sm text-muted">Archived habits keep their history but no longer show up each day.</p>
            <div className="card divide-y divide-line/70 px-1">
              {archived.map((h) => (
                <div key={h.id} className="flex items-center gap-2 py-1 pr-2">
                  <a href={`#/habits/${h.id}`} className="flex min-h-[52px] min-w-0 flex-1 items-center gap-3 rounded-xl px-2">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-surface2 text-faint">
                      <HabitIcon name={h.icon} className="size-4" />
                    </span>
                    <span className="line-clamp-2 break-words text-sm text-muted">{h.name}</span>
                  </a>
                  <Button
                    size="sm"
                    className="h-11"
                    onClick={() => {
                      actions.archiveHabit(h.id, false)
                      toast(`${h.name} restored`, 'success')
                    }}
                  >
                    Restore
                  </Button>
                </div>
              ))}
            </div>
          </Section>
        )}
      </div>
    </div>
  )
}
