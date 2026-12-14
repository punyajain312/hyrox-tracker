// A small hash router: #/workouts/2026-12-15/lower -> path "/workouts/2026-12-15/lower".
// Hash routes work from any folder, GitHub Pages and a home-screen install.
import { useSyncExternalStore } from 'react'

function current(): string {
  const h = location.hash.replace(/^#/, '')
  return h.startsWith('/') ? h : '/'
}

function subscribe(l: () => void) {
  addEventListener('hashchange', l)
  return () => removeEventListener('hashchange', l)
}

export function usePath(): string {
  return useSyncExternalStore(subscribe, current)
}

export function navigate(path: string, opts: { replace?: boolean } = {}) {
  const target = '#' + path
  if (opts.replace) history.replaceState(null, '', target)
  else location.hash = path
  if (opts.replace) dispatchEvent(new HashChangeEvent('hashchange'))
  window.scrollTo({ top: 0 })
}

// Route changes since the app opened. history.length also counts pages from
// before the app, so Back there could leave it.
let steps = 0
addEventListener('hashchange', () => steps++)

export function back(fallback = '/') {
  if (steps > 0) history.back()
  else navigate(fallback, { replace: true })
}

// Match "/habits/:id" against "/habits/abc" -> { id: "abc" }. Query strings
// ("?date=...") are ignored here; read them with useQuery.
export function match(pattern: string, path: string): Record<string, string> | null {
  const p = pattern.split('/').filter(Boolean)
  const a = path.split('?')[0].split('/').filter(Boolean)
  if (p.length !== a.length) return null
  const out: Record<string, string> = {}
  for (let i = 0; i < p.length; i++) {
    if (p[i].startsWith(':')) out[p[i].slice(1)] = decodeURIComponent(a[i])
    else if (p[i] !== a[i]) return null
  }
  return out
}

export function useQuery(): URLSearchParams {
  const path = usePath()
  return new URLSearchParams(path.split('?')[1] ?? '')
}
