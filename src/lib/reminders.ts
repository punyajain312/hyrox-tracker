// Reminders run inside the app: every 20 seconds (and whenever the app comes
// back to the foreground) it checks which reminders are due. There is no
// server, so nothing can alert while the app is fully closed.
import { useEffect } from 'react'
import { toISO, weekdayOf } from './dates'
import { completion, isSessionDone, sessionsFor } from './logic'
import { actions, getData, toast, useLoadState } from './store'
import type { AppData, ISODate, Reminder } from './types'
import { water } from './units'

const CHECK_EVERY_MS = 20_000
// A reminder still shows if the app is opened up to this long after its time.
export const REMINDER_WINDOW_MIN = 60

// "HH:MM" -> minutes after midnight, or null when unreadable.
export function parseTime(t: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t.trim())
  if (!m) return null
  const h = Number(m[1])
  const min = Number(m[2])
  if (h > 23 || min > 59) return null
  return h * 60 + min
}

function journalWritten(data: AppData, date: ISODate): boolean {
  const j = data.journal[date]
  return Boolean(j && (j.mood || j.day || j.accomplished || j.workout || j.energy || j.improve || j.notes))
}

// True when there is nothing left for the reminder to nudge: the water target
// is met, the journal is written, or today's gym sessions / runs are done (or
// none are scheduled today).
export function reminderSatisfied(data: AppData, r: Reminder, date: ISODate): boolean {
  switch (r.category) {
    case 'water':
      return (data.days[date]?.waterMl ?? 0) >= data.settings.waterTargetMl
    case 'journal':
      return journalWritten(data, date)
    case 'gym': {
      const list = sessionsFor(data, date).filter((t) => t.kind !== 'run')
      return list.every((t) => isSessionDone(data, date, t))
    }
    case 'run': {
      const list = sessionsFor(data, date).filter((t) => t.kind === 'run')
      return list.every((t) => isSessionDone(data, date, t))
    }
    default:
      return false
  }
}

// Reminders that should fire at `now`: enabled, set for today's weekday, at
// or up to an hour after their time, not yet fired today, and still useful.
export function dueReminders(data: AppData, now: Date = new Date()): Reminder[] {
  const date = toISO(now)
  const wd = weekdayOf(date)
  const mins = now.getHours() * 60 + now.getMinutes()
  return data.reminders.filter((r) => {
    if (!r.enabled || !r.days.includes(wd)) return false
    const t = parseTime(r.time)
    if (t == null || mins < t || mins > t + REMINDER_WINDOW_MIN) return false
    if (data.reminderFired[r.id] === date) return false
    return !reminderSatisfied(data, r, date)
  })
}

// A short line of context for the notification body.
export function reminderBody(data: AppData, r: Reminder, date: ISODate): string {
  switch (r.category) {
    case 'water':
      return `${water(data.days[date]?.waterMl ?? 0)} of ${water(data.settings.waterTargetMl)} so far today.`
    case 'gym':
    case 'run': {
      const left = sessionsFor(data, date).filter((t) => (r.category === 'run' ? t.kind === 'run' : t.kind !== 'run') && !isSessionDone(data, date, t))
      return left.length ? `Still to do: ${left.map((t) => t.title).join(', ')}.` : 'Open Stride to see today’s plan.'
    }
    case 'journal':
      return 'Take two minutes to look back on today.'
    case 'sleep':
      return `Your sleep target is ${data.settings.sleepTargetHours} hours.`
    default: {
      const c = completion(data, date)
      return c.total ? `${c.done} of ${c.total} habits done today.` : 'Open Stride to see today.'
    }
  }
}

// ----------------------------------------------------------- notifications

export function notificationsSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window
}

export function notificationPermission(): NotificationPermission | 'unsupported' {
  return notificationsSupported() ? Notification.permission : 'unsupported'
}

export async function requestNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (!notificationsSupported()) return 'unsupported'
  if (Notification.permission !== 'default') return Notification.permission
  try {
    return await Notification.requestPermission()
  } catch {
    // Older Safari only has the callback form.
    return new Promise((resolve) => {
      try {
        void Notification.requestPermission(resolve)
      } catch {
        resolve(Notification.permission)
      }
    })
  }
}

// Shows a system notification if permission is granted. Uses the service
// worker when one is active (required on Android, and it lets a tap focus the
// app), otherwise the page's own Notification. Returns whether one was shown.
export async function showNotification(title: string, body: string, tag?: string): Promise<boolean> {
  if (!notificationsSupported() || Notification.permission !== 'granted') return false
  const options: NotificationOptions = { body, tag, icon: './icon.svg' }
  try {
    // getRegistration() resolves at once when there is no worker (the dev
    // server never registers one), where serviceWorker.ready would wait forever.
    const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined
    if (reg?.active) {
      await reg.showNotification(title, options)
      return true
    }
  } catch {
    /* fall back to the page notification below */
  }
  try {
    new Notification(title, options)
    return true
  } catch {
    return false
  }
}

function fireDue() {
  const data = getData()
  // Not during first-run setup: no reminders before someone has even started.
  if (data.settings.onboarding === 'start' || data.settings.onboarding === 'habits') return
  const now = new Date()
  const date = toISO(now)
  for (const r of dueReminders(data, now)) {
    if (data.settings.notificationsEnabled) void showNotification(r.label, reminderBody(data, r, date), `stride-${r.id}`)
    toast(r.label, 'reminder', 6000)
    actions.markReminderFired(r.id, date)
  }
}

// Called once by App. Waits for saved data to load (so it never acts on the
// defaults), then checks now, every 20 seconds and on return to the app.
export function useReminders(): void {
  const ready = useLoadState().status === 'ready'
  useEffect(() => {
    if (!ready) return
    fireDue()
    const timer = setInterval(fireDue, CHECK_EVERY_MS)
    const onVisible = () => {
      if (document.visibilityState === 'visible') fireDue()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [ready])
}
