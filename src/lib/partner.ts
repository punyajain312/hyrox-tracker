// Doubles partner mode (server: server/app/partner.py).
//
// Each app computes a small summary of its own week (buildShare) and publishes
// it; the partner's app downloads the other summary. Only this summary leaves
// the device for the partner: no habit names, notes, journal, weights or body
// data. Needs an account, so it rides on the sync session.
import { useSyncExternalStore } from 'react'
import { today, weekDates } from './dates'
import { completedWorkouts, completion, completionOver, currentStreak, sessionsFor, sessionState, trainingOn, weekKm, type SessionState } from './logic'
import { getData, subscribeData, toast } from './store'
import { apiRequest, getSyncStatus, hasSession } from './sync'
import { report } from './telemetry'
import type { AppData, ISODate, SessionKind } from './types'

// ------------------------------------------------------------- the summary

export interface ShareDay {
  date: ISODate
  sessions: { title: string; kind: SessionKind; state: SessionState }[]
  habitPct: number | null // null: in the future, or nothing scheduled
}

export interface PartnerShare {
  v: 1
  name: string
  today: ISODate
  streak: number
  training?: boolean // has workouts and running switched on
  habitsToday: { done: number; total: number }
  habitsWeek?: { done: number; total: number } // Monday to today
  week: ShareDay[] // Monday to Sunday of the current week
  sessions: { done: number; planned: number }
  runKm: number
  hyrox: { date: ISODate; rounds: number; roundsDone: number; workS: number; rpe: number | null } | null
  lastRun: { date: ISODate; km: number; durationS: number } | null
}

export function buildShare(data: AppData, now = today()): PartnerShare {
  const week = weekDates(now).map((date) => {
    const c = completion(data, date)
    return {
      date,
      sessions: sessionsFor(data, date).map((t) => ({ title: t.title, kind: t.kind, state: sessionState(data, date, t, now) })),
      habitPct: date <= now && c.total ? c.pct : null,
    }
  })
  const all = week.flatMap((d) => d.sessions)
  const hy = completedWorkouts(data)
    .filter((w) => w.kind === 'hyrox' && w.date <= now)
    .sort((a, b) => b.date.localeCompare(a.date))[0]
  const run = [...data.runs].filter((r) => r.date <= now).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)[0]
  const c = completion(data, now)
  return {
    v: 1,
    name: data.settings.name.trim().slice(0, 40),
    today: now,
    streak: currentStreak(data, now),
    training: trainingOn(data),
    habitsToday: { done: c.done, total: c.total },
    habitsWeek: (({ done, total }) => ({ done, total }))(completionOver(data, weekDates(now).filter((d) => d <= now))),
    week,
    sessions: { done: all.filter((s) => s.state === 'done').length, planned: all.length },
    runKm: Math.round(weekKm(data, now) * 10) / 10,
    hyrox: hy
      ? {
          date: hy.date,
          rounds: hy.rounds.length,
          roundsDone: hy.rounds.filter((r) => r.done).length,
          workS: hy.rounds.reduce((s, r) => s + (r.durationS ?? 0), 0) || Math.round((hy.durationMin ?? 0) * 60),
          rpe: hy.rpe ?? null,
        }
      : null,
    lastRun: run ? { date: run.date, km: run.distanceKm, durationS: run.durationS } : null,
  }
}

// ------------------------------------------------------------------- state

export interface Cheer {
  kind: 'highfive' | 'nudge'
  at: string
  fromMe: boolean
}

export interface PartnerInfo {
  email: string
  since: string
  share: PartnerShare | null
  sharedAt: string | null
}

export interface PartnerState {
  phase: 'idle' | 'loading' | 'ready' | 'error'
  partner: PartnerInfo | null
  cheers: Cheer[]
  error: string | null
  fetchedAt: number | null
  invite: { code: string; expiresAt: string } | null
}

const CACHE_KEY = 'stride-partner'
const SEEN_KEY = 'stride-partner-seen-cheer'

function loadCache(): PartnerState {
  const base: PartnerState = { phase: 'idle', partner: null, cheers: [], error: null, fetchedAt: null, invite: null }
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    if (!raw) return base
    const saved = JSON.parse(raw) as Partial<PartnerState>
    const invite = saved.invite && Date.parse(saved.invite.expiresAt) > Date.now() ? saved.invite : null
    return { ...base, partner: saved.partner ?? null, cheers: saved.cheers ?? [], fetchedAt: saved.fetchedAt ?? null, invite }
  } catch {
    return base
  }
}

let state: PartnerState = loadCache()
const listeners = new Set<() => void>()

function set(patch: Partial<PartnerState>) {
  state = { ...state, ...patch }
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ partner: state.partner, cheers: state.cheers, fetchedAt: state.fetchedAt, invite: state.invite }))
  } catch {
    /* storage blocked: the state still works for this visit */
  }
  listeners.forEach((l) => l())
}

export function usePartner(): PartnerState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => state,
  )
}

export const partnerName = (p: PartnerInfo | null) => (p ? p.share?.name || p.email.split('@')[0] : 'Your partner')

// --------------------------------------------------------------- requests

let inflight: Promise<void> | null = null

export function refreshPartner(): Promise<void> {
  if (!hasSession()) {
    if (state.partner || state.cheers.length) set({ partner: null, cheers: [], phase: 'idle' })
    return Promise.resolve()
  }
  if (inflight) return inflight
  set({ phase: state.fetchedAt ? state.phase : 'loading' })
  inflight = apiRequest<{ partner: PartnerInfo | null; cheers: Cheer[] }>('/api/partner')
    .then((res) => {
      announceCheers(res.partner, res.cheers)
      set({ phase: 'ready', partner: res.partner, cheers: res.cheers, error: null, fetchedAt: Date.now(), invite: res.partner ? null : state.invite })
      if (res.partner) void publishShare(true)
    })
    .catch((e: unknown) => set({ phase: 'error', error: e instanceof Error ? e.message : String(e) }))
    .finally(() => {
      inflight = null
    })
  return inflight
}

// A toast for cheers that arrived since the last look.
function announceCheers(p: PartnerInfo | null, cheers: Cheer[]) {
  const incoming = cheers.filter((c) => !c.fromMe)
  if (!p || !incoming.length) return
  let seen = ''
  try {
    seen = localStorage.getItem(SEEN_KEY) ?? ''
  } catch {
    /* ignore */
  }
  const fresh = incoming.filter((c) => c.at > seen)
  try {
    localStorage.setItem(SEEN_KEY, incoming[0].at)
  } catch {
    /* ignore */
  }
  if (!seen || !fresh.length) return // first look on this device: no flood of old cheers
  const name = partnerName(p)
  const c = fresh[0]
  toast(c.kind === 'highfive' ? `${name} sent you a high five` : `${name} nudged you: time to train`, 'success', 5000)
}

export async function createInvite(): Promise<void> {
  const res = await apiRequest<{ code: string; expiresAt: string }>('/api/partner/invite', {})
  set({ invite: res })
}

export async function joinPartner(code: string): Promise<void> {
  await apiRequest('/api/partner/join', { code })
  report('partner_linked')
  set({ invite: null })
  await refreshPartner()
}

export async function unlinkPartner(): Promise<void> {
  await apiRequest('/api/partner', undefined, 'DELETE')
  set({ partner: null, cheers: [], invite: null })
}

export async function sendCheer(kind: Cheer['kind']): Promise<void> {
  await apiRequest('/api/partner/cheer', { kind })
  set({ cheers: [{ kind, at: new Date().toISOString(), fromMe: true }, ...state.cheers] })
}

let lastSent = ''

// Publish this device's summary when it changed (or when forced).
export async function publishShare(force = false): Promise<void> {
  if (!hasSession() || !state.partner) return
  const share = buildShare(getData())
  const body = JSON.stringify(share)
  if (!force && body === lastSent) return
  try {
    await apiRequest('/api/partner/share', { data: share })
    lastSent = body
  } catch {
    /* offline or asleep: the next change or refresh tries again */
  }
}

// ------------------------------------------------------------------ wiring

let started = false

export function initPartner() {
  if (started) return
  started = true
  let timer: ReturnType<typeof setTimeout> | null = null
  subscribeData(() => {
    if (!state.partner) return
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => void publishShare(), 4000)
  })
  let lastRefresh = 0
  const maybeRefresh = () => {
    if (document.visibilityState !== 'visible' || Date.now() - lastRefresh < 60_000) return
    lastRefresh = Date.now()
    void refreshPartner()
  }
  document.addEventListener('visibilitychange', maybeRefresh)
  // Wait until the sync session is known (it loads asynchronously).
  const first = setInterval(() => {
    const phase = getSyncStatus().phase
    if (phase === 'linking') return
    clearInterval(first)
    maybeRefresh()
  }, 500)
  setInterval(maybeRefresh, 5 * 60_000)
}
