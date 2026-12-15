// Doubles partner: link with your HYROX partner and see each other's week.
import { BellRing, CalendarCheck, Check, Copy, Dumbbell, Flame, Footprints, Hand, ListChecks, Lock, RefreshCw, Share2, Unlink, UsersRound, type LucideIcon } from 'lucide-react'
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import type { PageProps } from '../App'
import { formatDuration, formatShort, today, WEEKDAYS_SHORT } from '../lib/dates'
import { trainingOn, type SessionState } from '../lib/logic'
import { buildShare, createInvite, joinPartner, partnerName, refreshPartner, sendCheer, unlinkPartner, usePartner, type Cheer, type PartnerShare, type ShareDay } from '../lib/partner'
import { toast, useData } from '../lib/store'
import { useSyncStatus } from '../lib/sync'
import { distance } from '../lib/units'
import { Button, Card, confirm, cx, PageHeader, Section } from '../ui'
import { ago } from '../ui/SyncStatus'
import { FeatureTour, TourButton } from '../ui/FeatureTour'

// ------------------------------------------------------------------ bits

function Avatar({ name, tone, size = 'md', dashed = false }: { name: string; tone: 'you' | 'partner'; size?: 'md' | 'lg'; dashed?: boolean }) {
  const letter = name.trim()[0]?.toUpperCase() ?? '?'
  return (
    <span
      className={cx(
        'relative flex shrink-0 items-center justify-center rounded-full font-semibold',
        size === 'lg' ? 'size-16 text-[24px]' : 'size-9 text-[15px]',
        dashed
          ? 'border-2 border-dashed border-faint/60 text-faint'
          : tone === 'you'
            ? 'bg-done text-[#04170f] shadow-[0_0_28px_-4px_rgb(var(--done)/0.7)]'
            : 'bg-workout text-[#06131f] shadow-[0_0_28px_-4px_rgb(var(--workout)/0.7)]',
      )}
      aria-hidden
    >
      {dashed ? '?' : letter}
    </span>
  )
}

function Pair({ you, partner, linked }: { you: string; partner: string; linked: boolean }) {
  return (
    <div className="flex items-center justify-center gap-0">
      <Avatar name={you} tone="you" size="lg" />
      <span className={cx('h-[3px] w-14 rounded-full', linked ? 'bg-gradient-to-r from-done to-workout shadow-[0_0_14px_rgb(var(--done)/0.6)]' : 'bg-line')} aria-hidden />
      <Avatar name={partner} tone="partner" size="lg" dashed={!linked} />
    </div>
  )
}

const STATE_DOT: Record<SessionState, string> = {
  done: 'bg-done shadow-[0_0_8px_rgb(var(--done)/0.8)]',
  'in-progress': 'bg-remind',
  todo: 'border-2 border-workout',
  missed: 'bg-miss/80',
  upcoming: 'border-2 border-line',
}

function WeekRow({ label, tone, days, todayIso, training }: { label: string; tone: 'you' | 'partner'; days: ShareDay[]; todayIso: ISODateLike; training: boolean }) {
  return (
    <div className="contents">
      <div className="flex items-center gap-2 pr-1">
        <Avatar name={label} tone={tone} />
      </div>
      {days.map((d) => (
        <div key={d.date} className={cx('flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-xl py-1.5', d.date === todayIso && 'bg-surface2')}>
          {training ? (
            <div className="flex min-h-2.5 flex-wrap justify-center gap-1">
              {d.sessions.length ? d.sessions.map((s, i) => <span key={i} title={`${s.title}: ${s.state}`} className={cx('size-2.5 rounded-full', STATE_DOT[s.state])} />) : <span className="h-[2px] w-2.5 rounded bg-line" title="Rest" />}
            </div>
          ) : (
            <span
              className={cx(
                'size-3 rounded-full',
                d.habitPct == null ? 'border-2 border-line' : d.habitPct >= 80 ? 'bg-done shadow-[0_0_8px_rgb(var(--done)/0.8)]' : d.habitPct > 0 ? 'bg-remind' : 'bg-miss/70',
              )}
              aria-hidden
            />
          )}
          <span className="text-[10.5px] tabular-nums text-faint">{d.habitPct == null ? '' : `${d.habitPct}%`}</span>
        </div>
      ))}
    </div>
  )
}
type ISODateLike = string

function Stat({ icon: Icon, label, you, them }: { icon: LucideIcon; label: string; you: ReactNode; them: ReactNode }) {
  return (
    <div className="grid grid-cols-[1fr_auto_auto] items-center gap-x-4 px-4 py-3">
      <span className="flex min-w-0 items-center gap-2.5 text-[14px] text-muted">
        <Icon className="size-4 shrink-0" aria-hidden />
        <span className="truncate">{label}</span>
      </span>
      <span className="w-16 text-right text-[15px] font-semibold tabular-nums text-done">{you}</span>
      <span className="w-16 text-right text-[15px] font-semibold tabular-nums text-workout">{them}</span>
    </div>
  )
}

const weekText = (s: PartnerShare) => (s.habitsWeek ? (s.habitsWeek.total ? `${Math.round((s.habitsWeek.done / s.habitsWeek.total) * 100)}%` : '–') : '–')

const EFFORT = (rpe: number | null) => (rpe == null ? 'not rated' : rpe <= 3 ? 'easy' : rpe <= 5 ? 'steady' : rpe <= 7 ? 'hard' : rpe <= 8 ? 'very hard' : 'all out')

function HyroxCard({ who, tone, h }: { who: string; tone: 'you' | 'partner'; h: PartnerShare['hyrox'] }) {
  return (
    <div className="card p-4">
      <div className={cx('text-[13px] font-medium', tone === 'you' ? 'text-done' : 'text-workout')}>{who}</div>
      {h ? (
        <>
          <div className="mt-1 text-[22px] font-semibold tabular-nums leading-tight">
            {h.roundsDone}/{h.rounds} <span className="text-[14px] font-normal text-muted">rounds</span>
          </div>
          <div className="mt-1 text-[13px] text-muted">
            {h.workS ? `${formatDuration(h.workS)} work · ` : ''}
            {EFFORT(h.rpe)}
          </div>
          <div className="mt-1 text-xs text-faint">{formatShort(h.date)}</div>
        </>
      ) : (
        <div className="mt-1 text-sm text-muted">No HYROX session finished yet.</div>
      )}
    </div>
  )
}

function cheerLine(c: Cheer, name: string) {
  if (c.kind === 'highfive') return c.fromMe ? `You sent ${name} a high five` : `${name} sent you a high five`
  return c.fromMe ? `You nudged ${name}` : `${name} nudged you`
}

// ------------------------------------------------------------------ page

export default function Partner(_props: PageProps) {
  const data = useData()
  const sync = useSyncStatus()
  const p = usePartner()
  const signedIn = Boolean(sync.email) && sync.phase !== 'signed-out'
  const you = data.settings.name.trim() || 'You'

  useEffect(() => {
    void refreshPartner()
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') void refreshPartner()
    }, 30_000)
    return () => clearInterval(t)
  }, [signedIn])

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Partner" subtitle="Keep each other on track" backTo="/" actions={signedIn && !p.partner ? <TourButton id="partner" /> : undefined} />
      <FeatureTour
        id="partner"
        enabled={signedIn && !p.partner}
        steps={[
          { target: 'partner-invite', title: 'Invite a friend', text: 'Create a code and send it. It works for 48 hours.' },
          { target: 'partner-join', title: 'Or join theirs', text: 'If your friend sent you a code, type it here and tap Join.' },
          { target: 'partner-shared', title: 'Only a summary is shared', text: 'Your partner sees your streak and how many habits you did, never their names, notes or journal. Either of you can unlink any time.' },
        ]}
      />
      {!signedIn ? <NeedsAccount you={you} /> : p.partner ? <Linked you={you} /> : <NotLinked you={you} />}
    </div>
  )
}

function NeedsAccount({ you }: { you: string }) {
  return (
    <Card className="relative overflow-hidden p-6 text-center">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-[radial-gradient(60%_80%_at_50%_0%,rgb(var(--workout)/0.18),transparent_70%)]" aria-hidden />
      <div className="relative">
        <Pair you={you} partner="?" linked={false} />
        <h2 className="mt-5 text-[20px] font-semibold">Partner mode needs an account</h2>
        <p className="mx-auto mt-2 max-w-sm text-[14.5px] text-muted">Link with a friend to see each other’s streaks and habit progress, and send a high five when they are on a roll.</p>
        <a href="#/account" className="mt-5 inline-flex h-12 items-center justify-center rounded-xl bg-done px-6 text-base font-semibold text-[#04170f] shadow-[0_10px_36px_-10px_rgb(var(--done)/0.8)]">
          Create an account
        </a>
      </div>
    </Card>
  )
}

function WhatIsShared() {
  const training = trainingOn(useData())
  const items = [
    'Your name and streak',
    'How many habits you have done today and this week (not which ones)',
    ...(training ? ['Your training week: sessions done, missed and planned', 'Running distance this week and your last run', 'Your last HYROX session: rounds, time and how hard it felt'] : []),
  ]
  return (
    <Section title="What your partner sees" tip="partner-shared">
      <Card className="p-4">
        <ul className="space-y-2 text-[14px]">
          {items.map((x) => (
            <li key={x} className="flex gap-2.5">
              <Check className="mt-0.5 size-4 shrink-0 text-done" aria-hidden />
              {x}
            </li>
          ))}
        </ul>
        <p className="mt-3 flex gap-2.5 border-t border-line pt-3 text-[13px] text-muted">
          <Lock className="mt-0.5 size-4 shrink-0" aria-hidden />
          Never shared: habit names, notes, journal, weights, water or sleep. Either of you can unlink at any time.
        </p>
      </Card>
    </Section>
  )
}

function NotLinked({ you }: { you: string }) {
  const p = usePartner()
  const [busy, setBusy] = useState<'invite' | 'join' | null>(null)
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)

  const invite = async () => {
    setBusy('invite')
    setError(null)
    try {
      await createInvite()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
    }
  }
  const join = async (e: FormEvent) => {
    e.preventDefault()
    if (code.replace(/[^a-z0-9]/gi, '').length < 6) return setError('Enter the 6-character code from your partner.')
    setBusy('join')
    setError(null)
    try {
      await joinPartner(code)
      toast('You are linked. Keep each other going!', 'success')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(null)
    }
  }
  const link = `${location.origin}${location.pathname}#/partner`
  const shareText = p.invite ? `Be my accountability partner on Stride. Open ${link} and enter code ${p.invite.code}` : ''
  const share = async () => {
    if (!p.invite) return
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Stride partner invite', text: shareText })
        return
      } catch {
        /* cancelled: fall through to copy */
      }
    }
    await copy()
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shareText)
      toast('Invite copied', 'success')
    } catch {
      toast(`Your code is ${p.invite?.code}`)
    }
  }

  return (
    <>
      <Card className="relative overflow-hidden p-6 text-center" tip="partner-invite">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-[radial-gradient(60%_80%_at_50%_0%,rgb(var(--done)/0.16),transparent_70%)]" aria-hidden />
        <div className="relative">
          <Pair you={you} partner="?" linked={false} />
          <h2 className="mt-5 text-[20px] font-semibold">Link with your partner</h2>
          <p className="mx-auto mt-2 max-w-sm text-[14.5px] text-muted">One of you creates a code, the other enters it. Then you both see each other’s streaks and progress.</p>

          {p.invite ? (
            <div className="mt-5">
              <div className="mx-auto inline-flex rounded-2xl border border-done/40 bg-done/[.07] px-5 py-3 font-mono text-[32px] font-semibold tracking-[0.3em] text-text shadow-[0_0_40px_-12px_rgb(var(--done)/0.7)]" aria-label={`Invite code ${p.invite.code.split('').join(' ')}`}>
                {p.invite.code}
              </div>
              <p className="mt-2 text-xs text-faint">
                Valid until {new Date(p.invite.expiresAt).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}. Your partner enters it on their Partner page.
              </p>
              <div className="mt-4 flex justify-center gap-2">
                <Button variant="done" icon={<Share2 className="size-4" />} onClick={share}>
                  Send to partner
                </Button>
                <Button icon={<Copy className="size-4" />} onClick={copy}>
                  Copy
                </Button>
              </div>
              <button type="button" onClick={() => void refreshPartner()} className="mt-3 h-10 text-[13px] text-muted underline-offset-4 hover:text-text hover:underline">
                My partner entered it: check now
              </button>
            </div>
          ) : (
            <Button variant="done" size="lg" className="mt-5 w-full max-w-xs" onClick={invite} disabled={busy !== null} icon={busy === 'invite' ? <RefreshCw className="size-4 animate-spin" /> : <UsersRound className="size-4" />}>
              Create an invite code
            </Button>
          )}
        </div>
      </Card>

      <Section title="Got a code from your partner?" tip="partner-join">
        <form onSubmit={join} className="flex gap-2">
          <input
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase().slice(0, 8))}
            placeholder="ABC123"
            aria-label="Partner code"
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            className="h-12 min-w-0 flex-1 rounded-xl border border-line bg-surface px-4 font-mono text-[18px] tracking-[0.25em] text-text outline-none placeholder:tracking-[0.25em] placeholder:text-faint focus:border-workout/60"
          />
          <Button type="submit" variant="workout" size="lg" disabled={busy !== null} className="shrink-0">
            {busy === 'join' ? 'Joining…' : 'Join'}
          </Button>
        </form>
        {error && (
          <p role="alert" className="mt-2 text-sm text-miss">
            {error}
          </p>
        )}
      </Section>
      <WhatIsShared />
    </>
  )
}

function Linked({ you }: { you: string }) {
  const data = useData()
  const p = usePartner()
  const partner = p.partner!
  const name = partnerName(partner)
  const mine = useMemo(() => buildShare(data), [data])
  const theirs = partner.share
  const now = today()
  const [sending, setSending] = useState<Cheer['kind'] | null>(null)

  const cheer = async (kind: Cheer['kind']) => {
    setSending(kind)
    try {
      await sendCheer(kind)
      toast(kind === 'highfive' ? `High five sent to ${name}` : `${name} has been nudged`, 'success')
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error')
    } finally {
      setSending(null)
    }
  }
  const unlink = async () => {
    const ok = await confirm({ title: `Unlink from ${name}?`, message: 'You both stop seeing each other’s week. You can link again with a new code.', confirmLabel: 'Unlink', danger: true })
    if (!ok) return
    try {
      await unlinkPartner()
      toast('Unlinked')
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error')
    }
  }
  // Their summary is for their "today"; if it is from an earlier week, its week grid is stale.
  const theirWeek = theirs && theirs.week[0]?.date === mine.week[0].date ? theirs.week : null
  // Summaries from before the training switch have no flag: they trained.
  const theirTraining = Boolean(theirs) && theirs!.training !== false
  const anyTraining = Boolean(mine.training) || theirTraining

  return (
    <>
      <Card className="relative overflow-hidden p-5 text-center">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-36 bg-[radial-gradient(60%_80%_at_30%_0%,rgb(var(--done)/0.16),transparent_70%),radial-gradient(60%_80%_at_70%_0%,rgb(var(--workout)/0.16),transparent_70%)]" aria-hidden />
        <div className="relative">
          <Pair you={you} partner={name} linked />
          <h2 className="mt-4 text-[20px] font-semibold">
            {you === 'You' ? 'You' : you} &amp; {name}
          </h2>
          <p className="mt-1 text-[13px] text-muted">
            Partners since {formatShort(partner.since.slice(0, 10))} · {theirs ? `${name}’s app updated ${ago(partner.sharedAt ? Date.parse(partner.sharedAt) : null)}` : `waiting for ${name}’s app to share`}
          </p>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <Button variant="done" onClick={() => cheer('highfive')} disabled={sending !== null} icon={<Hand className="size-4" />}>
              High five
            </Button>
            <Button onClick={() => cheer('nudge')} disabled={sending !== null} icon={<BellRing className="size-4" />}>
              Nudge
            </Button>
          </div>
        </div>
      </Card>

      <Section title="This week" action={<button type="button" onClick={() => void refreshPartner()} aria-label="Refresh" className="-mr-2 inline-flex size-10 items-center justify-center rounded-lg text-muted hover:text-text"><RefreshCw className={cx('size-4', p.phase === 'loading' && 'animate-spin')} /></button>}>
        <Card className="p-0">
          <div className="grid grid-cols-[1fr_auto_auto] gap-x-4 border-b border-line px-4 py-2.5 text-[12px] font-medium text-faint">
            <span />
            <span className="w-16 text-right">{you === 'You' ? 'You' : you.slice(0, 8)}</span>
            <span className="w-16 text-right">{name.slice(0, 8)}</span>
          </div>
          <div className="divide-y divide-line">
            <Stat icon={Flame} label="Streak" you={`${mine.streak} d`} them={theirs ? `${theirs.streak} d` : '–'} />
            <Stat icon={ListChecks} label="Habits today" you={`${mine.habitsToday.done}/${mine.habitsToday.total}`} them={theirs && theirs.today === now ? `${theirs.habitsToday.done}/${theirs.habitsToday.total}` : '–'} />
            <Stat icon={CalendarCheck} label="Habits this week" you={weekText(mine)} them={theirWeek ? weekText(theirs!) : '–'} />
            {anyTraining && <Stat icon={Dumbbell} label="Sessions" you={mine.training ? `${mine.sessions.done}/${mine.sessions.planned}` : '–'} them={theirWeek && theirTraining ? `${theirs!.sessions.done}/${theirs!.sessions.planned}` : '–'} />}
            {anyTraining && <Stat icon={Footprints} label="Running" you={mine.training ? distance(mine.runKm, data.settings, 1) : '–'} them={theirWeek && theirTraining ? distance(theirs!.runKm, data.settings, 1) : '–'} />}
          </div>
        </Card>

        <Card className="mt-3 p-3">
          <div className="grid grid-cols-[auto_repeat(7,minmax(0,1fr))] items-center gap-x-0.5 gap-y-1">
            <span />
            {WEEKDAYS_SHORT.map((d, i) => (
              <span key={d} className={cx('text-center text-[11px] font-medium', mine.week[i].date === now ? 'text-text' : 'text-faint')}>
                {d.slice(0, 2)}
              </span>
            ))}
            <WeekRow label={you} tone="you" days={mine.week} todayIso={now} training={Boolean(mine.training)} />
            {theirWeek ? (
              <WeekRow label={name} tone="partner" days={theirWeek} todayIso={now} training={theirTraining} />
            ) : (
              <>
                <Avatar name={name} tone="partner" />
                <span className="col-span-7 py-3 text-center text-[13px] text-muted">{name}’s week appears once their app is open.</span>
              </>
            )}
          </div>
          <div className="mt-2 flex flex-wrap justify-center gap-x-3 gap-y-1 text-[11px] text-faint">
            {anyTraining && (<>
            <span className="flex items-center gap-1"><span className={cx('size-2 rounded-full', STATE_DOT.done)} />Done</span>
            <span className="flex items-center gap-1"><span className={cx('size-2 rounded-full', STATE_DOT.todo)} />Today</span>
            <span className="flex items-center gap-1"><span className={cx('size-2 rounded-full', STATE_DOT.missed)} />Missed</span>
            <span className="flex items-center gap-1"><span className={cx('size-2 rounded-full', STATE_DOT.upcoming)} />Planned</span>
            </>)}
            <span>% = habits done that day</span>
          </div>
        </Card>
      </Section>

      {anyTraining && (
      <Section title="Last HYROX session">
        <div className="grid grid-cols-2 gap-3">
          <HyroxCard who={you} tone="you" h={mine.hyrox} />
          <HyroxCard who={name} tone="partner" h={theirs?.hyrox ?? null} />
        </div>
        {theirs?.lastRun && (
          <p className="mt-3 text-[13px] text-muted">
            {name}’s last run: {distance(theirs.lastRun.km, data.settings, 1)} in {formatDuration(theirs.lastRun.durationS)}, {formatShort(theirs.lastRun.date)}.
          </p>
        )}
      </Section>
      )}

      {p.cheers.length > 0 && (
        <Section title="Cheers">
          <Card className="divide-y divide-line p-0">
            {p.cheers.slice(0, 8).map((c, i) => (
              <div key={i} className="flex items-center gap-3 px-4 py-3">
                <span className={cx('flex size-8 shrink-0 items-center justify-center rounded-lg', c.kind === 'highfive' ? 'bg-done/15 text-done' : 'bg-remind/15 text-remind')}>
                  {c.kind === 'highfive' ? <Hand className="size-4" aria-hidden /> : <BellRing className="size-4" aria-hidden />}
                </span>
                <span className="min-w-0 flex-1 text-[14px]">{cheerLine(c, name)}</span>
                <span className="shrink-0 text-xs text-faint">{ago(Date.parse(c.at))}</span>
              </div>
            ))}
          </Card>
        </Section>
      )}

      <WhatIsShared />
      <div className="mt-6 text-center">
        <Button variant="ghost" onClick={unlink} icon={<Unlink className="size-4" />} className="text-miss hover:text-miss">
          Unlink partner
        </Button>
      </div>
    </>
  )
}
