// Anonymous crash reports and usage counts, sent to our own server
// (server/app/events.py). No account id, no IP stored, no third party.
// People can switch it off on the Privacy page.
// Read directly (not from sync.ts) so the store can import this without a cycle.
const DEFAULT_API_URL = ((import.meta.env.VITE_API_URL as string | undefined) ?? '').replace(/\/$/, '')

declare const __BUILD__: string
const VERSION = typeof __BUILD__ === 'string' ? __BUILD__ : 'dev'
const OFF_KEY = 'stride-telemetry'

export type EventName = 'error' | 'onboarding_start' | 'onboarding_habits' | 'onboarding_tour' | 'onboarding_done' | 'onboarding_skipped' | 'signup' | 'partner_linked' | 'app_open'

export function telemetryOn(): boolean {
  try {
    return localStorage.getItem(OFF_KEY) !== 'off'
  } catch {
    return true
  }
}

export function setTelemetry(on: boolean) {
  try {
    if (on) localStorage.removeItem(OFF_KEY)
    else localStorage.setItem(OFF_KEY, 'off')
  } catch {
    /* storage blocked: nothing to remember */
  }
}

function device(): 'phone' | 'tablet' | 'desktop' | 'other' {
  if (typeof window === 'undefined') return 'other'
  const w = Math.min(screen.width, screen.height)
  return w < 600 ? 'phone' : w < 900 && navigator.maxTouchPoints > 0 ? 'tablet' : 'desktop'
}

export function report(name: EventName, detail = '') {
  if (import.meta.env.DEV || import.meta.env.MODE === 'test' || !DEFAULT_API_URL || !telemetryOn()) return
  try {
    void fetch(DEFAULT_API_URL + '/api/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, detail: detail.slice(0, 600), version: VERSION, device: device() }),
      keepalive: true,
    }).catch(() => undefined)
  } catch {
    /* never let reporting break the app */
  }
}

let sent = 0
const seen = new Set<string>()

function reportError(message: string, where: string) {
  const key = message + where
  if (sent >= 5 || seen.has(key)) return // a crash loop must not flood the server
  seen.add(key)
  sent++
  report('error', `${message.slice(0, 300)} @ ${where} on ${location.hash.split('?')[0] || '#/'}`)
}

export function initTelemetry() {
  addEventListener('error', (e) => {
    const file = (e.filename || '').split('/').pop() ?? ''
    reportError(String(e.message || e.error || 'Unknown error'), `${file}:${e.lineno}:${e.colno}`)
  })
  addEventListener('unhandledrejection', (e) => {
    const r = e.reason as { message?: string; name?: string } | undefined
    // Network failures are expected offline; only real bugs are interesting.
    if (r?.name === 'ApiError') return
    reportError(String(r?.message ?? r ?? 'Unhandled rejection'), 'promise')
  })
}
