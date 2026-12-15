// Notifications master switch and the list of reminders.
import { Bell, BellRing, Dumbbell, Droplets, Footprints, Info, Moon, PenLine, Plus, Sun, type LucideIcon } from 'lucide-react'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { WEEKDAYS_SHORT } from '../../lib/dates'
import { notificationPermission, parseTime, requestNotificationPermission, showNotification } from '../../lib/reminders'
import { trainingOn } from '../../lib/logic'
import { actions, getData, toast, uid, update, useData } from '../../lib/store'
import type { Reminder, ReminderCategory } from '../../lib/types'
import { Button, Card, confirm, cx, DateTimeInput, DayPicker, EmptyState, Field, Input, Section, Select, Sheet, Switch } from '../../ui'
import { FieldGroup } from './fields'

const CATEGORIES: { value: ReminderCategory; label: string; icon: LucideIcon }[] = [
  { value: 'morning', label: 'Morning habits', icon: Sun },
  { value: 'gym', label: 'Gym', icon: Dumbbell },
  { value: 'run', label: 'Running', icon: Footprints },
  { value: 'water', label: 'Water', icon: Droplets },
  { value: 'sleep', label: 'Sleep', icon: Moon },
  { value: 'journal', label: 'Journal', icon: PenLine },
  { value: 'custom', label: 'Other', icon: Bell },
]
const category = (c: ReminderCategory) => CATEGORIES.find((x) => x.value === c) ?? CATEGORIES[CATEGORIES.length - 1]

// The kit's Switch is 28 px tall. A <label> around it gives a 44 px hit area:
// a click on the label presses the switch, and a click on the switch itself
// is not passed on twice.
function SwitchArea({ children }: { children: ReactNode }) {
  return <label className="-m-2 flex cursor-pointer items-center p-2">{children}</label>
}

export function formatTime(hhmm: string): string {
  const m = parseTime(hhmm)
  if (m == null) return hhmm
  return new Date(2000, 0, 1, Math.floor(m / 60), m % 60).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

export function daysText(days: number[]): string {
  const set = [...new Set(days)].sort()
  if (set.length === 7) return 'Every day'
  if (set.length === 0) return 'No days'
  if (set.join() === '0,1,2,3,4') return 'Weekdays'
  if (set.join() === '5,6') return 'Weekends'
  return set.map((d) => WEEKDAYS_SHORT[d]).join(', ')
}

export function RemindersSection() {
  const data = useData()
  const [editing, setEditing] = useState<{ reminder: Reminder; isNew: boolean } | null>(null)
  const close = useCallback(() => setEditing(null), [])
  // Gym and run reminders only matter with workouts and running switched on.
  const training = trainingOn(data)
  const list = [...data.reminders].filter((r) => training || (r.category !== 'gym' && r.category !== 'run')).sort((a, b) => (parseTime(a.time) ?? 0) - (parseTime(b.time) ?? 0))

  const add = () =>
    setEditing({
      isNew: true,
      reminder: { id: uid(), label: '', category: 'custom', time: '09:00', days: [0, 1, 2, 3, 4, 5, 6], enabled: true },
    })

  return (
    <Section
      title="Reminders"
      action={
        <Button icon={<Plus className="size-4" aria-hidden />} onClick={add}>
          Add reminder
        </Button>
      }
    >
      <NotificationsCard />

      {list.length === 0 ? (
        <div className="mt-3">
          <EmptyState icon={<Bell className="size-5" />} title="No reminders" text="Add one for your morning habits, gym, runs, water, sleep or journal." />
        </div>
      ) : (
        <Card className="mt-3 divide-y divide-line overflow-hidden">
          {list.map((r) => {
            const Icon = category(r.category).icon
            return (
              <div key={r.id} className="flex items-center gap-3 pr-4">
                <button type="button" onClick={() => setEditing({ reminder: r, isNew: false })} className="flex min-h-[64px] min-w-0 flex-1 items-center gap-3 py-3 pl-4 text-left transition-colors hover:bg-surface2/40" aria-label={`Edit reminder: ${r.label}, ${formatTime(r.time)}, ${daysText(r.days)}`}>
                  <span className={cx('flex size-9 shrink-0 items-center justify-center rounded-xl', r.enabled ? 'bg-remind/15 text-remind' : 'bg-surface2 text-faint')}>
                    <Icon className="size-[18px]" aria-hidden />
                  </span>
                  <span className="min-w-0">
                    <span className={cx('block truncate text-[15px] font-medium', !r.enabled && 'text-muted')}>{r.label}</span>
                    <span className="block truncate text-xs text-faint">
                      <span className="tabular-nums">{formatTime(r.time)}</span> · {daysText(r.days)} · {category(r.category).label}
                    </span>
                  </span>
                </button>
                <SwitchArea>
                  <Switch checked={r.enabled} onChange={(v) => actions.saveReminder({ ...r, enabled: v })} label={`${r.label}: ${r.enabled ? 'on' : 'off'}`} />
                </SwitchArea>
              </div>
            )
          })}
        </Card>
      )}

      <p className="mt-3 flex gap-2 text-xs leading-relaxed text-faint">
        <Info className="mt-px size-3.5 shrink-0" aria-hidden />
        <span>
          Reminders show while Stride is open, or installed to your home screen and still running in the background. There is no server, so a fully closed app cannot alert you. Water, gym, running and journal reminders stay quiet once that is done for the day.
        </span>
      </p>

      <Sheet open={editing != null} onClose={close} title={editing?.isNew ? 'New reminder' : 'Edit reminder'}>
        {editing && <ReminderEditor key={editing.reminder.id} initial={editing.reminder} isNew={editing.isNew} onDone={close} />}
      </Sheet>
    </Section>
  )
}

function NotificationsCard() {
  const data = useData()
  const [perm, setPerm] = useState(notificationPermission)
  const [busy, setBusy] = useState(false)
  // The permission can change in the browser's own settings; re-read it on return.
  useEffect(() => {
    const refresh = () => setPerm(notificationPermission())
    addEventListener('focus', refresh)
    return () => removeEventListener('focus', refresh)
  }, [])
  const on = data.settings.notificationsEnabled && perm === 'granted'

  const toggle = async (next: boolean) => {
    if (!next) {
      actions.updateSettings({ notificationsEnabled: false })
      return
    }
    setBusy(true)
    const result = await requestNotificationPermission()
    setBusy(false)
    setPerm(result)
    if (result === 'granted') {
      actions.updateSettings({ notificationsEnabled: true })
      toast('Notifications are on', 'success')
    } else {
      actions.updateSettings({ notificationsEnabled: false })
      toast(result === 'unsupported' ? 'This browser cannot show notifications' : 'Notifications were not allowed', 'error')
    }
  }

  const status =
    perm === 'unsupported'
      ? 'This browser cannot show notifications. Reminders still appear inside the app. On iPhone, add Stride to the Home Screen first.'
      : perm === 'denied'
        ? 'Your browser blocks notifications for this site. To allow them, open the site settings for this page (the icon next to the address), allow notifications, then turn this on again. Reminders still appear inside the app.'
        : on
          ? 'On. Reminders also appear as system notifications.'
          : 'Off. Reminders appear inside the app only.'

  return (
    <Card className="p-4">
      <div className="flex items-center gap-3">
        <span className={cx('flex size-9 shrink-0 items-center justify-center rounded-xl', on ? 'bg-done/15 text-done' : 'bg-surface2 text-muted')}>
          <BellRing className="size-[18px]" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-[15px] font-medium">Notifications</div>
          <p className={cx('mt-0.5 text-xs', perm === 'denied' ? 'text-remind' : 'text-muted')}>{status}</p>
        </div>
        <SwitchArea>
          <Switch checked={on} onChange={(v) => !busy && void toggle(v)} label="Notifications" />
        </SwitchArea>
      </div>
      {on && (
        <div className="mt-3 border-t border-line pt-3">
          <Button
            onClick={async () => {
              const shown = await showNotification('Stride', 'Notifications are working.', 'stride-test')
              toast(shown ? 'Test notification sent' : 'The browser did not show it. Check its notification settings.', shown ? 'success' : 'error')
            }}
          >
            Send a test notification
          </Button>
        </div>
      )}
    </Card>
  )
}

function ReminderEditor({ initial, isNew, onDone }: { initial: Reminder; isNew: boolean; onDone: () => void }) {
  const [r, setR] = useState(initial)
  const [error, setError] = useState('')
  const set = (patch: Partial<Reminder>) => {
    setR((x) => ({ ...x, ...patch }))
    setError('')
  }

  const save = () => {
    const label = r.label.trim()
    if (!label) return setError('Give the reminder a label.')
    if (parseTime(r.time) == null) return setError('Choose a time.')
    if (!r.days.length) return setError('Pick at least one day.')
    const next = { ...r, label }
    update((d) => {
      const i = d.reminders.findIndex((x) => x.id === next.id)
      if (i >= 0) {
        // A new time or day may still be ahead today, so let it fire again.
        const old = d.reminders[i]
        if (old.time !== next.time || old.days.join() !== next.days.join()) delete d.reminderFired[next.id]
        d.reminders[i] = next
      } else {
        d.reminders.push(next)
      }
    })
    toast(isNew ? 'Reminder added' : 'Reminder saved', 'success')
    onDone()
  }

  const remove = async () => {
    onDone()
    const ok = await confirm({ title: 'Delete this reminder?', message: `“${initial.label}” at ${formatTime(initial.time)} will be removed.`, confirmLabel: 'Delete', danger: true })
    if (!ok) return
    actions.deleteReminder(initial.id)
    toast('Reminder deleted')
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
      className="space-y-4"
    >
      <Field label="Label">
        <Input value={r.label} onChange={(e) => set({ label: e.target.value })} placeholder="e.g. Stretch before bed" maxLength={80} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Time">
          <DateTimeInput type="time" value={r.time} onChange={(v) => v && set({ time: v })} />
        </Field>
        <Field label="Type">
          <Select value={r.category} onChange={(v) => set({ category: v })} options={CATEGORIES.filter((c) => trainingOn(getData()) || (c.value !== 'gym' && c.value !== 'run') || c.value === r.category).map(({ value, label }) => ({ value, label }))} />
        </Field>
      </div>
      <FieldGroup label="Days" hint={daysText(r.days)}>
        <DayPicker value={r.days} onChange={(days) => set({ days })} label="Days" />
      </FieldGroup>
      <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface2/50 px-3 py-2.5">
        <div>
          <div className="text-[15px] font-medium">On</div>
          <div className="text-xs text-faint">Turn off to keep it without being reminded.</div>
        </div>
        <SwitchArea>
          <Switch checked={r.enabled} onChange={(v) => set({ enabled: v })} label="Reminder on" />
        </SwitchArea>
      </div>
      {error && (
        <p className="text-sm text-miss" role="alert">
          {error}
        </p>
      )}
      <div className="flex gap-2 pt-1">
        {!isNew && (
          <Button variant="danger" onClick={() => void remove()}>
            Delete
          </Button>
        )}
        <Button type="submit" variant="primary" className="flex-1">
          {isNew ? 'Add reminder' : 'Save'}
        </Button>
      </div>
    </form>
  )
}
