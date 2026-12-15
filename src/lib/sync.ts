// Background sync with the Stride server (server/PROTOCOL.md).
//
// The device stays the source of truth while you use it: every change is
// saved locally first. This engine then pushes local changes and pulls other
// devices' changes, record by record, last writer wins.
//
//   shadow: fingerprint of each record as last synced or saved here
//   outbox: local changes not yet confirmed by the server
//   cursor: the server's position in this account's change history
//
// A local change is found by comparing records with the shadow (a short
// moment after the edit), stamped with the (server-corrected) time and
// queued. Remote changes are applied unless a newer local change for the
// same record is still queued.
import { useSyncExternalStore } from 'react'
import { applyChanges, diffAgainst, fingerprint, recKey, toRecords, type Change } from './records'
import { actions, applyRemote, getData, kvGet, kvSet, subscribeData, toast } from './store'

const STATE_KEY = 'sync'
const BATCH = 500
const REQUEST_TIMEOUT_MS = 75_000 // a sleeping free server can take ~50 s to wake
const WAKING_AFTER_MS = 4_000
const RETRY_MS = [5_000, 15_000, 30_000, 60_000, 120_000]
const PERIODIC_MS = 120_000

export const DEFAULT_API_URL = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? ''

interface SyncState {
  apiUrl: string
  token: string | null
  email: string | null
  linked: boolean // the first full download/merge for this sign-in has finished
  cursor: number
  shadow: Record<string, number>
  outbox: Record<string, Change>
  lastSyncAt: number | null
  offset: number // server time minus device time, ms
  lastT: number
}

const fresh = (apiUrl = DEFAULT_API_URL): SyncState => ({
  apiUrl,
  token: null,
  email: null,
  linked: false,
  cursor: 0,
  shadow: {},
  outbox: {},
  lastSyncAt: null,
  offset: 0,
  lastT: 0,
})

let state: SyncState = fresh()

// ------------------------------------------------------------------ status

export type SyncPhase = 'signed-out' | 'linking' | 'idle' | 'syncing' | 'waking' | 'offline' | 'error'
export interface SyncStatus {
  phase: SyncPhase
  email: string | null
  apiUrl: string
  lastSyncAt: number | null
  pending: number
  error: string | null
}
let status: SyncStatus = { phase: 'signed-out', email: null, apiUrl: DEFAULT_API_URL, lastSyncAt: null, pending: 0, error: null }
const listeners = new Set<() => void>()
function setStatus(patch: Partial<SyncStatus>) {
  status = { ...status, email: state.email, apiUrl: state.apiUrl, lastSyncAt: state.lastSyncAt, pending: Object.keys(state.outbox).length, ...patch }
  listeners.forEach((l) => l())
}
export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => status,
  )
}
export const getSyncStatus = () => status

// --------------------------------------------------------------------- api

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}

async function api<T>(path: string, body?: unknown, method = body === undefined ? 'GET' : 'POST', onSlow?: () => void): Promise<T> {
  if (!state.apiUrl) throw new ApiError(0, 'No server address is set.')
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS)
  const slow = onSlow ? setTimeout(onSlow, WAKING_AFTER_MS) : null
  try {
    const res = await fetch(state.apiUrl + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(state.token ? { Authorization: `Bearer ${state.token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: ctrl.signal,
    })
    if (res.status === 204) return undefined as T
    const json = await res.json().catch(() => ({}))
    if (!res.ok) throw new ApiError(res.status, typeof json.detail === 'string' ? json.detail : `The server answered ${res.status}.`)
    return json as T
  } catch (e) {
    if (e instanceof ApiError) throw e
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false
    throw new ApiError(0, offline ? 'You are offline.' : ctrl.signal.aborted ? 'The server did not answer in time.' : 'Could not reach the server.')
  } finally {
    clearTimeout(timer)
    if (slow) clearTimeout(slow)
  }
}

interface SyncResponse {
  cursor: number
  changes: Change[]
  more: boolean
  serverTime: number
}

// ----------------------------------------------------------------- helpers

let saveTimer: ReturnType<typeof setTimeout> | null = null
function persist(now = false) {
  if (saveTimer) clearTimeout(saveTimer)
  const write = () => void kvSet(STATE_KEY, state)
  if (now) write()
  else saveTimer = setTimeout(write, 300)
}

// A change time that follows the server's clock and never goes backwards.
function stamp(): number {
  const t = Math.max(Date.now() + state.offset, state.lastT + 1)
  state.lastT = t
  return t
}

// Queue every local record that differs from the shadow.
function collectLocalChanges(): number {
  if (!state.token || !state.linked) return 0
  const changes = diffAgainst(toRecords(getData()), state.shadow, stamp())
  for (const ch of changes) state.outbox[recKey(ch.c, ch.id)] = ch
  if (changes.length) {
    persist()
    setStatus({})
  }
  return changes.length
}

function deviceName(): string {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent
  if (/iPhone/.test(ua)) return 'iPhone'
  if (/iPad/.test(ua)) return 'iPad'
  if (/Android/.test(ua)) return 'Android'
  if (/Mac/.test(ua)) return 'Mac'
  if (/Windows/.test(ua)) return 'Windows'
  return 'Browser'
}

// ------------------------------------------------------------------- sync

let running: Promise<void> | null = null
let again = false
let retryTimer: ReturnType<typeof setTimeout> | null = null
let retryStep = 0

export function syncSoon(delay = 1500) {
  if (!state.token) return
  if (retryTimer) clearTimeout(retryTimer)
  retryTimer = setTimeout(() => void syncNow(), delay)
}

export function syncNow(): Promise<void> {
  if (!state.token) return Promise.resolve()
  if (running) {
    again = true
    return running
  }
  running = (async () => {
    try {
      // A sign-in whose first download did not finish resumes here.
      if (!state.linked) await link()
      do {
        again = false
        await syncOnce()
      } while (again)
      retryStep = 0
      setStatus({ phase: 'idle', error: null })
    } catch (e) {
      handleError(e)
    } finally {
      running = null
    }
  })()
  return running
}

// Changes the server would refuse (PROTOCOL.md limits) are dropped before
// sending, so one bad record can never block the rest.
const MAX_RECORD_BYTES = 250_000
function sendable(ch: Change): boolean {
  if (!ch.id || ch.id.length > 200) return false
  return ch.d || new TextEncoder().encode(JSON.stringify(ch.data)).length <= MAX_RECORD_BYTES
}

function dropUnsendable(): void {
  let dropped = 0
  for (const [key, ch] of Object.entries(state.outbox)) {
    if (!sendable(ch)) {
      delete state.outbox[key]
      dropped++
    }
  }
  if (dropped) toast(`${dropped} change${dropped === 1 ? ' is' : 's are'} too large to sync and stay on this device only.`, 'error', 6000)
}

async function syncOnce(): Promise<void> {
  setStatus({ phase: 'syncing', error: null })
  collectLocalChanges()
  dropUnsendable()
  let size = BATCH
  for (let guard = 0; guard < 5000; guard++) {
    const batch = Object.values(state.outbox).slice(0, size)
    let res: SyncResponse
    try {
      res = await api<SyncResponse>('/api/sync', { cursor: state.cursor, changes: batch }, 'POST', () => setStatus({ phase: 'waking' }))
    } catch (e) {
      // The server refused the batch: find the change it refuses by sending
      // one at a time, and skip only that one.
      if (e instanceof ApiError && e.status === 422 && batch.length > 0) {
        if (batch.length > 1) {
          size = 1
          continue
        }
        delete state.outbox[recKey(batch[0].c, batch[0].id)]
        toast(`One change could not be synced and stays on this device only (${e.message})`, 'error', 6000)
        continue
      }
      throw e
    }
    state.offset = res.serverTime - Date.now()
    setStatus({ phase: 'syncing' })

    // Confirmed: drop what was sent, unless it was edited again meanwhile.
    for (const ch of batch) {
      const key = recKey(ch.c, ch.id)
      if (state.outbox[key]?.t === ch.t) delete state.outbox[key]
    }
    // Catch edits made while the request was in flight, so an incoming
    // (older) copy can never overwrite them.
    collectLocalChanges()
    applyIncoming(res.changes)
    state.cursor = res.cursor
    persist()
    if (!res.more && Object.keys(state.outbox).length === 0) break
    if (size === 1 && Object.keys(state.outbox).length > BATCH) size = BATCH
  }
  state.lastSyncAt = Date.now()
  persist(true)
}

function applyIncoming(changes: Change[]) {
  const records = toRecords(getData())
  const apply: Change[] = []
  for (const ch of changes) {
    const key = recKey(ch.c, ch.id)
    const queued = state.outbox[key]
    if (queued && queued.t > ch.t) continue // ours is newer and will be sent
    if (queued) delete state.outbox[key]
    const local = records.get(key)
    const same = ch.d ? !local : local !== undefined && fingerprint(local.data) === fingerprint(ch.data)
    if (!same) apply.push(ch)
  }
  if (apply.length) applyRemote((draft) => applyChanges(draft, apply))
  // A stale device may have sent "training off" for an account with training history.
  if (apply.some((ch) => ch.c === 'settings')) queueMicrotask(() => actions.restoreTrainingIfHidden())
  // The shadow now matches what is stored, so these are not sent back.
  const after = toRecords(getData())
  for (const ch of changes) {
    const key = recKey(ch.c, ch.id)
    if (state.outbox[key]) continue
    const r = after.get(key)
    if (r) state.shadow[key] = fingerprint(r.data)
    else delete state.shadow[key]
  }
}

function handleError(e: unknown) {
  const err = e instanceof ApiError ? e : new ApiError(0, String(e))
  if (err.status === 401) {
    const email = state.email
    state = { ...fresh(state.apiUrl), email }
    persist(true)
    setStatus({ phase: 'signed-out', error: 'Your session ended. Sign in again to keep syncing.' })
    return
  }
  const delay = RETRY_MS[Math.min(retryStep++, RETRY_MS.length - 1)]
  setStatus({ phase: err.status === 0 ? 'offline' : 'error', error: err.message })
  if (retryTimer) clearTimeout(retryTimer)
  retryTimer = setTimeout(() => void syncNow(), delay)
}

// --------------------------------------------------------------- accounts

interface AuthResponse {
  token: string
  email: string
}

// First sync after signing in on this device. If the account has no data
// yet, everything here is uploaded. If it has data, the account's data wins
// for records that exist on both sides, and records only on this device are
// added to the account.
async function link(): Promise<{ downloaded: number; uploaded: number }> {
  setStatus({ phase: 'linking', error: null })
  const server = new Map<string, Change>()
  let cursor = 0
  for (let guard = 0; guard < 10_000; guard++) {
    const res = await api<SyncResponse>('/api/sync', { cursor, changes: [] }, 'POST', () => setStatus({ phase: 'waking' }))
    state.offset = res.serverTime - Date.now()
    for (const ch of res.changes) server.set(recKey(ch.c, ch.id), ch)
    cursor = res.cursor
    if (!res.more) break
  }
  const incoming = [...server.values()]
  if (incoming.length) applyRemote((draft) => applyChanges(draft, incoming))
  const records = toRecords(getData())
  const t = stamp()
  state.shadow = {}
  state.outbox = {}
  let uploaded = 0
  for (const [key, r] of records) {
    state.shadow[key] = fingerprint(r.data)
    if (!server.has(key)) {
      state.outbox[key] = { c: r.c, id: r.id, data: r.data, t, d: false }
      uploaded++
    }
  }
  state.cursor = cursor
  state.linked = true
  persist(true)
  await syncOnce()
  setStatus({ phase: 'idle', error: null })
  return { downloaded: incoming.filter((c) => !c.d).length, uploaded }
}

async function authenticate(path: string, body: Record<string, string>, apiUrl: string) {
  state = { ...fresh(apiUrl.replace(/\/$/, '')) }
  try {
    const res = await api<AuthResponse>(path, { ...body, device: deviceName() }, 'POST', () => setStatus({ phase: 'waking' }))
    state.token = res.token
    state.email = res.email
    persist(true)
    // Hold the sync lock while linking, so no background sync runs alongside.
    const p = link()
    running = p.then(
      () => undefined,
      () => undefined,
    )
    try {
      return await p
    } finally {
      running = null
    }
  } catch (e) {
    if (!state.linked) {
      const keep = state.token ? { token: state.token, email: state.email } : {}
      // Signed in but the first download failed: keep the token so it can resume.
      state = { ...fresh(state.apiUrl), ...keep }
      persist(true)
    }
    setStatus({ phase: state.token ? 'error' : 'signed-out', error: e instanceof Error ? e.message : String(e) })
    throw e
  }
}

export function signUp(email: string, password: string, code: string, apiUrl = state.apiUrl || DEFAULT_API_URL) {
  return authenticate('/api/auth/register', { email, password, code }, apiUrl)
}

export function signIn(email: string, password: string, apiUrl = state.apiUrl || DEFAULT_API_URL) {
  return authenticate('/api/auth/login', { email, password }, apiUrl)
}

// Signing out keeps this device's data; it just stops syncing.
export async function signOut(): Promise<void> {
  await syncNow().catch(() => undefined)
  await api('/api/auth/logout', {}, 'POST').catch(() => undefined)
  state = fresh(state.apiUrl)
  persist(true)
  setStatus({ phase: 'signed-out', error: null })
}

export interface Me {
  email: string
  createdAt: string
  records: number
  devices: { device: string; createdAt: string; lastSeenAt: string; current: boolean }[]
}
export const fetchMe = () => api<Me>('/api/me')

export async function deleteAccount(password: string): Promise<void> {
  await api('/api/account', { password }, 'DELETE')
  state = fresh(state.apiUrl)
  persist(true)
  setStatus({ phase: 'signed-out', error: null })
}

export function setApiUrl(url: string) {
  state.apiUrl = url.trim().replace(/\/$/, '')
  persist(true)
  setStatus({})
}

// ------------------------------------------------------------------- start

let started = false
export async function initSync(): Promise<void> {
  if (started) return
  started = true
  const saved = await kvGet<SyncState>(STATE_KEY)
  state = saved ? { ...fresh(), ...saved, apiUrl: saved.apiUrl || DEFAULT_API_URL } : fresh()
  setStatus({ phase: state.token ? 'idle' : 'signed-out' })

  let diffTimer: ReturnType<typeof setTimeout> | null = null
  subscribeData(() => {
    if (!state.token || !state.linked) return
    if (diffTimer) clearTimeout(diffTimer)
    diffTimer = setTimeout(() => {
      if (collectLocalChanges()) syncSoon()
    }, 800)
  })
  addEventListener('online', () => syncSoon(300))
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') syncSoon(300)
    else if (state.token && state.linked) {
      collectLocalChanges()
      persist(true)
    }
  })
  setInterval(() => {
    if (document.visibilityState === 'visible') void syncNow()
  }, PERIODIC_MS)

  if (state.token) void syncNow()
}

// For other features that talk to the same server with the same session
// (partner mode).
export { api as apiRequest }
export const hasSession = () => Boolean(state.token) && status.phase !== 'signed-out'

// Whether creating an account needs a code ("code"), not ("open"), or is off.
export const fetchSignupMode = () => api<{ signup: 'open' | 'code' | 'closed' }>('/api/info').then((r) => r.signup)
