// Helpers shared by the Home, Habits, HabitEditor, HabitDetail and Journal
// pages. Kept here (not in src/lib or src/ui) so the pages own them.
import type { ReactNode } from 'react'
import { WEEKDAYS_SHORT, addDays, formatLong, fromISO, toISO, today, weekDates } from '../../lib/dates'
import { habitDone, habitKey } from '../../lib/logic'
import type { AppData, Habit, HabitLink, HabitSchedule, ISODate, Settings } from '../../lib/types'
import { water } from '../../lib/units'
import { cx } from '../../ui'

// "Daily", "Mon, Wed, Fri", "3 times a week".
export function scheduleSummary(s: HabitSchedule): string {
  if (s.type === 'daily') return 'Daily'
  if (s.type === 'weekly') return s.timesPerWeek === 7 ? '7 times a week' : s.timesPerWeek === 1 ? 'Once a week' : `${s.timesPerWeek} times a week`
  const days = [...s.days].sort((a, b) => a - b)
  if (days.length === 7) return 'Daily'
  if (days.length === 0) return 'No days chosen'
  if (days.join() === '0,1,2,3,4') return 'Weekdays'
  if (days.join() === '5,6') return 'Weekends'
  return days.map((d) => WEEKDAYS_SHORT[d]).join(', ')
}

export function targetSummary(h: Habit): string | null {
  return h.target > 1 ? `${h.target}${h.unit ? ' ' + h.unit : ''} a day` : null
}

// What each auto-complete link does, in one line.
export function linkInfo(link: HabitLink, s: Pick<Settings, 'waterTargetMl' | 'sleepTargetHours'>): { label: string; text: string } {
  switch (link) {
    case 'water':
      return { label: 'Water', text: `Done when the day's water log reaches ${water(s.waterTargetMl).replace(' ', '\u00a0')}.` }
    case 'workout':
      return { label: 'Workout', text: "Done when the day's gym, HYROX or mobility sessions are finished." }
    case 'run':
      return { label: 'Run', text: "Done when the day's run is logged." }
    case 'journal':
      return { label: 'Journal', text: 'Done when you save a journal entry for the day.' }
    case 'sleep':
      return { label: 'Sleep', text: `Done when you log ${s.sleepTargetHours} hours of sleep or more.` }
    default:
      return { label: 'Off', text: 'You tick it off yourself.' }
  }
}

export const LINKS: HabitLink[] = ['none', 'water', 'workout', 'run', 'journal', 'sleep']

// True when the habit counts as done only because of its link (water log,
// workout, run...), not because it was ticked or its count reached.
export function isAutoDone(data: AppData, h: Habit, date: ISODate, done: boolean): boolean {
  if (!done || h.link === 'none') return false
  const log = data.habitLogs[habitKey(h.id, date)]
  const manual = Boolean(log?.done) || (h.target > 1 && (log?.value ?? 0) >= h.target)
  return !manual
}

// How many times a habit is done in the Monday-to-Sunday week of `date`.
export function doneThisWeek(data: AppData, h: Habit, date: ISODate): number {
  return weekDates(date).filter((d) => d <= today() && habitDone(data, h, d)).length
}

// Step for a habit's − / + counter: 5 for minutes-style targets, else 1.
export const counterStep = (h: Habit) => (h.target >= 20 ? 5 : 1)

// A valid "YYYY-MM-DD" that round-trips through the date helpers.
export function isValidDate(s: string | null | undefined): s is ISODate {
  return Boolean(s && /^\d{4}-\d{2}-\d{2}$/.test(s) && toISO(fromISO(s)) === s)
}

// "Today", "Yesterday" or "Monday, 14 December".
export function relativeDay(date: ISODate, now = today()): string {
  if (date === now) return 'Today'
  if (date === addDays(now, -1)) return 'Yesterday'
  return formatLong(date)
}

// An <a> that looks like the kit's Button, for navigation.
export function ButtonLink({
  href,
  variant = 'secondary',
  size = 'md',
  icon,
  className,
  children,
  ...rest
}: {
  href: string
  variant?: 'primary' | 'secondary' | 'ghost' | 'workout' | 'done'
  size?: 'sm' | 'md' | 'lg'
  icon?: ReactNode
  className?: string
  children?: ReactNode
  'aria-label'?: string
  title?: string
}) {
  return (
    <a
      href={href}
      className={cx(
        'inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-xl font-medium transition active:scale-[.97]',
        size === 'sm' && 'h-9 px-3 text-sm',
        size === 'md' && 'h-11 px-4 text-[15px]',
        size === 'lg' && 'h-12 px-5 text-base',
        variant === 'primary' && 'bg-text text-bg hover:opacity-90',
        variant === 'secondary' && 'border border-line bg-surface2 text-text hover:border-faint/60',
        variant === 'ghost' && 'text-muted hover:bg-surface2 hover:text-text',
        variant === 'workout' && 'bg-workout text-[#06131f] hover:opacity-90',
        variant === 'done' && 'bg-done text-[#04170f] hover:opacity-90',
        className,
      )}
      {...rest}
    >
      {icon}
      {children}
    </a>
  )
}

// An icon-only link with a 44 px tap target.
export function IconLink({ href, label, children, className }: { href: string; label: string; children: ReactNode; className?: string }) {
  return (
    <a
      href={href}
      aria-label={label}
      title={label}
      className={cx('inline-flex size-11 shrink-0 items-center justify-center rounded-xl text-muted transition hover:bg-surface2 hover:text-text active:scale-95', className)}
    >
      {children}
    </a>
  )
}

// A centred "not found" block with a way back.
export function NotFound({ title, text, href, linkLabel }: { title: string; text: string; href: string; linkLabel: string }) {
  return (
    <div className="card flex flex-col items-center px-6 py-12 text-center">
      <div className="font-medium">{title}</div>
      <p className="mt-1 max-w-sm text-sm text-muted">{text}</p>
      <ButtonLink href={href} className="mt-5">
        {linkLabel}
      </ButtonLink>
    </div>
  )
}
