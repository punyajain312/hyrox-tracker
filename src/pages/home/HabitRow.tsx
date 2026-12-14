// One habit for one day: a check (or − / + counter for counted habits), the
// name and its progress. Tapping the name opens the habit's page.
import { Minus, Plus } from 'lucide-react'
import type { DayHabit } from '../../lib/logic'
import { actions, toast } from '../../lib/store'
import type { AppData, Habit, HabitLink, ISODate } from '../../lib/types'
import { Badge, CheckCircle, IconButton, ProgressBar, cx } from '../../ui'
import { HabitIcon } from '../../ui/icons'
import { counterStep, doneThisWeek, isAutoDone, linkInfo } from './habitHelpers'

const AUTO_SOURCE: Record<Exclude<HabitLink, 'none'>, string> = {
  water: 'water log',
  workout: "day's workout",
  run: "day's run",
  journal: 'journal entry',
  sleep: 'sleep log',
}

const AUTO_HINT: Record<Exclude<HabitLink, 'none'>, string> = {
  water: 'Ticks itself at your water target',
  workout: 'Ticks itself when the workout is done',
  run: 'Ticks itself when the run is logged',
  journal: 'Ticks itself when you journal',
  sleep: 'Ticks itself at your sleep target',
}

// Tick or untick a habit for a day. A habit done through its link (water,
// workout...) cannot be unticked here, so say why instead.
export function toggleHabit(data: AppData, h: Habit, date: ISODate, done: boolean, next: boolean) {
  if (!next && h.link !== 'none' && isAutoDone(data, h, date, done)) {
    toast(`This one ticks itself from your ${AUTO_SOURCE[h.link]}. Change that to undo it.`)
    return
  }
  actions.setHabitDone(h.id, date, next)
}

export function HabitRow({ data, item, date, className }: { data: AppData; item: DayHabit; date: ISODate; className?: string }) {
  const { habit: h, done, value } = item
  const auto = isAutoDone(data, h, date, done)
  const counted = h.target > 1
  const step = counterStep(h)
  const autoText = h.link !== 'none' ? linkInfo(h.link, data.settings).text : ''

  const toggle = (next: boolean) => toggleHabit(data, h, date, done, next)

  let sub: string | null = null
  if (counted) sub = `${value} / ${h.target}${h.unit ? ' ' + h.unit : ''}`
  else if (h.schedule.type === 'weekly') sub = `${doneThisWeek(data, h, date)} of ${h.schedule.timesPerWeek} this week`
  else if (h.link !== 'none' && !done) sub = AUTO_HINT[h.link]

  return (
    <div className={cx('flex items-center gap-1 pl-1 pr-1', className)}>
      {/* The wrapper widens the tap area of the check to 44 px. */}
      <div className="flex size-11 shrink-0 cursor-pointer items-center justify-center" onClick={() => toggle(!done)}>
        <CheckCircle checked={done} onChange={toggle} label={h.name} />
      </div>
      <a href={`#/habits/${h.id}`} className="flex min-h-[56px] min-w-0 flex-1 items-center gap-3 rounded-xl py-2 pr-1">
        <span className={cx('flex size-9 shrink-0 items-center justify-center rounded-xl transition-colors', done ? 'bg-done/15 text-done' : 'bg-surface2 text-muted')}>
          <HabitIcon name={h.icon} className="size-[18px]" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-2">
            <span className={cx('line-clamp-2 break-words text-[15px] leading-snug transition-colors', done ? 'text-muted' : 'text-text')}>{h.name}</span>
            {auto && (
              <span title={`Done automatically. ${autoText}`} className="shrink-0">
                <Badge tone="done">Auto</Badge>
                <span className="sr-only">Done automatically. {autoText}</span>
              </span>
            )}
          </div>
          {sub && <span className="mt-0.5 block truncate text-xs tabular-nums text-faint">{sub}</span>}
          {counted && (
            <div className="mt-1.5 h-1 max-w-[180px] overflow-hidden rounded-full">
              <ProgressBar value={(value / h.target) * 100} label={`${h.name} progress`} />
            </div>
          )}
        </div>
      </a>
      {counted && (
        <div className="flex shrink-0 items-center">
          <IconButton label={`Remove ${step} ${h.unit || ''} from ${h.name}`.replace(/\s+/g, ' ')} className="size-11 disabled:opacity-30" disabled={value <= 0} onClick={() => actions.setHabitValue(h.id, date, Math.max(0, value - step))}>
            <Minus className="size-4" />
          </IconButton>
          <IconButton label={`Add ${step} ${h.unit || ''} to ${h.name}`.replace(/\s+/g, ' ')} className="size-11" onClick={() => actions.setHabitValue(h.id, date, value + step)}>
            <Plus className="size-4" />
          </IconButton>
        </div>
      )}
    </div>
  )
}

// A list of habit rows inside a card, with dividers.
export function HabitList({ data, items, date }: { data: AppData; items: DayHabit[]; date: ISODate }) {
  return (
    <div className="card divide-y divide-line/70 px-2 py-1">
      {items.map((it) => (
        <HabitRow key={it.habit.id} data={data} item={it} date={date} />
      ))}
    </div>
  )
}
