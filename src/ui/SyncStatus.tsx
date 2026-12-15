// Sync status shown outside Settings: a line in the desktop sidebar and a
// one-time card on Home that invites signing in.
import { Cloud, CloudOff, LoaderCircle, TriangleAlert, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useSyncStatus, type SyncStatus } from '../lib/sync'
import { cx } from './index'

export function ago(ms: number | null, now = Date.now()): string {
  if (!ms) return 'never'
  const s = Math.max(0, Math.round((now - ms) / 1000))
  if (s < 45) return 'just now'
  const m = Math.round(s / 60)
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  if (h < 24) return `${h} h ago`
  return new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
}

export function statusLine(s: SyncStatus): { text: string; tone: 'done' | 'remind' | 'miss' | 'muted'; busy: boolean } {
  switch (s.phase) {
    case 'signed-out':
      return { text: 'Not signed in. Data is only on this device.', tone: 'remind', busy: false }
    case 'linking':
      return { text: 'Setting up sync for this device…', tone: 'muted', busy: true }
    case 'syncing':
      return { text: 'Syncing…', tone: 'muted', busy: true }
    case 'waking':
      return { text: 'Waking the server. This can take up to a minute.', tone: 'muted', busy: true }
    case 'offline':
      return { text: 'Offline. Changes are saved here and sync when you are back online.', tone: 'remind', busy: false }
    case 'error':
      return { text: s.error ?? 'Sync failed. It will try again shortly.', tone: 'miss', busy: false }
    default:
      return { text: `Synced ${ago(s.lastSyncAt)}`, tone: 'done', busy: false }
  }
}

const DISMISS_KEY = 'stride-sync-banner-dismissed'

export function SyncBanner() {
  const status = useSyncStatus()
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(DISMISS_KEY) === '1'
    } catch {
      return false
    }
  })
  if (hidden || status.phase !== 'signed-out') return null
  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, '1')
    } catch {
      /* private mode: hide for this visit only */
    }
    setHidden(true)
  }
  return (
    <div className="mb-4 flex items-start gap-3 rounded-card border border-workout/30 bg-workout/[.07] p-4">
      <Cloud className="mt-0.5 size-5 shrink-0 text-workout" aria-hidden />
      <div className="min-w-0 flex-1">
        <div className="font-medium">{status.error ? 'Sign in again to keep syncing' : 'Back up your progress'}</div>
        <p className="mt-0.5 text-sm text-muted">{status.error ?? 'Sign in to save everything to your account and use it on any device.'}</p>
        <a href="#/settings" onClick={() => setTimeout(() => document.getElementById('sync')?.scrollIntoView({ behavior: 'smooth' }), 150)} className="mt-3 inline-flex h-10 items-center rounded-xl bg-workout px-4 text-sm font-medium text-[#06131f]">
          Turn on sync
        </a>
      </div>
      <button type="button" aria-label="Not now" onClick={dismiss} className="-m-1 inline-flex size-10 items-center justify-center rounded-xl text-muted hover:text-text">
        <X className="size-4" aria-hidden />
      </button>
    </div>
  )
}

export function SidebarSync() {
  const status = useSyncStatus()
  const [, tick] = useState(0)
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 30_000)
    return () => clearInterval(t)
  }, [])
  const line = statusLine(status)
  const Icon = line.busy ? LoaderCircle : status.phase === 'offline' ? CloudOff : status.phase === 'error' || status.phase === 'signed-out' ? TriangleAlert : Cloud
  const short =
    status.phase === 'signed-out' ? 'Sync off' : status.phase === 'idle' ? `Synced ${ago(status.lastSyncAt)}` : status.phase === 'offline' ? 'Offline' : status.phase === 'error' ? 'Sync problem' : status.phase === 'waking' ? 'Waking server…' : 'Syncing…'
  return (
    <a href="#/settings" title={line.text} className="mt-1.5 flex items-center gap-1.5 text-xs text-muted hover:text-text">
      <Icon className={cx('size-3.5', line.busy && 'animate-spin', line.tone === 'done' ? 'text-done' : line.tone === 'remind' ? 'text-remind' : line.tone === 'miss' ? 'text-miss' : 'text-muted')} aria-hidden />
      {short}
    </a>
  )
}

// A dot on the Settings tab when sync needs attention.
export function useSyncAttention(): boolean {
  const s = useSyncStatus()
  return s.phase === 'error' || (s.phase === 'signed-out' && Boolean(s.error))
}
