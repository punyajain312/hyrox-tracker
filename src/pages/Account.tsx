// The account screen: a full-screen welcome with sign-up / sign-in when
// signed out; the account, sync status and devices when signed in.
import {
  ArrowLeft,
  Check,
  Cloud,
  CloudOff,
  Eye,
  EyeOff,
  KeyRound,
  LoaderCircle,
  LogOut,
  Lock,
  Mail,
  MonitorSmartphone,
  RefreshCw,
  TriangleAlert,
  WifiOff,
  type LucideIcon,
} from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent, type InputHTMLAttributes } from 'react'
import type { PageProps } from '../App'
import { back, navigate } from '../lib/router'
import { actions, getData, toast } from '../lib/store'
import { deleteAccount, fetchMe, fetchSignupMode, signIn, signOut, signUp, syncNow, useSyncStatus, type Me, type SyncStatus } from '../lib/sync'
import { report } from '../lib/telemetry'
import { Button, confirm, cx, Field, Input, Sheet } from '../ui'
import { ago, statusLine } from '../ui/SyncStatus'

export default function Account(_props: PageProps) {
  const status = useSyncStatus()
  return status.email && status.phase !== 'signed-out' ? <SignedIn status={status} /> : <Welcome status={status} />
}

// ------------------------------------------------------------------ welcome

export function AppMark() {
  return (
    <div className="relative mx-auto size-[84px]">
      <div className="absolute -inset-6 rounded-full bg-done/25 blur-2xl motion-safe:animate-[glow_4s_ease-in-out_infinite]" aria-hidden />
      <div className="relative flex size-full items-center justify-center rounded-[26px] border border-white/10 bg-[#0b0b0c] shadow-[0_0_40px_-8px_rgb(var(--done)/0.6)]">
        <svg viewBox="0 0 512 512" className="size-14" aria-hidden>
          <path d="M136 300c40 0 52-88 104-88s56 120 104 120 40-64 40-64" fill="none" stroke="rgb(var(--done))" strokeWidth="44" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="384" cy="268" r="28" fill="rgb(var(--workout))" />
        </svg>
      </div>
    </div>
  )
}

const BENEFITS: [LucideIcon, string, string][] = [
  [Cloud, 'Backed up automatically', 'Every habit, streak and note saved to your account.'],
  [MonitorSmartphone, 'Same data on every device', 'Sign in on your laptop and it is all there.'],
  [WifiOff, 'Works offline too', 'Tick habits with no signal; it syncs later.'],
]

function IconInput({ icon: Icon, trailing, className, ...rest }: InputHTMLAttributes<HTMLInputElement> & { icon: LucideIcon; trailing?: React.ReactNode }) {
  return (
    <div className="group relative">
      <Icon className="pointer-events-none absolute left-4 top-1/2 size-[18px] -translate-y-1/2 text-faint transition-colors group-focus-within:text-done" aria-hidden />
      <input
        {...rest}
        className={cx(
          'h-[52px] w-full rounded-2xl border border-line bg-surface pl-11 pr-12 text-base text-text outline-none transition placeholder:text-faint focus:border-done/60 focus:shadow-[0_0_0_4px_rgb(var(--done)/0.12)]',
          className,
        )}
      />
      {trailing && <div className="absolute right-1.5 top-1/2 -translate-y-1/2">{trailing}</div>}
    </div>
  )
}

// The first screen of a brand-new install.
export function FirstRun() {
  const status = useSyncStatus()
  return (
    <main className="mx-auto w-full max-w-[480px] px-4 pt-4 sm:px-6 lg:py-10">
      <Welcome status={status} firstRun />
    </main>
  )
}

function Welcome({ status, firstRun = false }: { status: SyncStatus; firstRun?: boolean }) {
  const [mode, setMode] = useState<'up' | 'in'>(status.email ? 'in' : 'up')
  const [email, setEmail] = useState(status.email ?? '')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(status.phase === 'signed-out' ? status.error : null)
  const waking = status.phase === 'waking' || status.phase === 'linking'
  // Whether the server needs a sign-up code. Unknown until it answers (it may
  // be waking up), so the field shows until then.
  const [signup, setSignup] = useState<'open' | 'code' | 'closed' | null>(null)
  useEffect(() => {
    let live = true
    fetchSignupMode()
      .then((m) => live && setSignup(m))
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError('Enter your email address.')
    if (!password) return setError('Enter your password.')
    if (mode === 'up' && password.length < 10) return setError('Use at least 10 characters for your password.')
    if (mode === 'up' && signup === 'closed') return setError('Sign-up is closed at the moment.')
    if (mode === 'up' && signup === 'code' && !code.trim()) return setError('Enter your sign-up code.')
    setBusy(true)
    try {
      // A new account starts clean, unless this device already holds real data.
      if (mode === 'up') actions.cleanStartIfUntouched()
      const r = mode === 'up' ? await signUp(email.trim(), password, code.trim()) : await signIn(email.trim(), password)
      setPassword('')
      setCode('')
      if (mode === 'up') {
        report('signup')
        // Every new account gets the setup and the tour.
        actions.setOnboarding('habits')
        navigate('/', { replace: true })
        toast('Account created. Let’s set you up.', 'success', 4500)
      } else {
        // An existing account: no setup, unless it is still mid-setup elsewhere.
        // (An account from before setup existed has neither flag: it had training on.)
        if (getData().settings.onboarding === 'start') {
          actions.setOnboarding('done')
          actions.updateSettings({ training: true })
        }
        actions.restoreTrainingIfHidden()
        if (firstRun) navigate('/', { replace: true })
        toast(r.downloaded ? 'Signed in. Your data from your other devices is here.' : 'You are all set. Everything is backed up.', 'success', 4500)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const switchMode = () => {
    setMode(mode === 'up' ? 'in' : 'up')
    setError(null)
  }

  return (
    <div className="relative -mx-4 -mt-4 min-h-dvh overflow-hidden px-6 pb-10 pt-[max(1rem,env(safe-area-inset-top))] sm:-mx-6 lg:mx-0 lg:mt-0 lg:min-h-0 lg:rounded-[28px] lg:border lg:border-line lg:py-12">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[420px] bg-[radial-gradient(60%_60%_at_50%_0%,rgb(var(--done)/0.16),transparent_70%)]" aria-hidden />
      {firstRun ? (
        <div className="h-11" />
      ) : (
        <button type="button" onClick={() => back('/settings')} aria-label="Back" className="relative -ml-2 inline-flex size-11 items-center justify-center rounded-xl text-muted hover:text-text">
          <ArrowLeft className="size-5" aria-hidden />
        </button>
      )}

      <div className="relative mx-auto max-w-sm">
        <div className="mt-4 motion-safe:animate-fadeUp">
          <AppMark />
        </div>
        <h1 className="mt-8 text-center text-[32px] font-semibold leading-[1.1] tracking-tight">
          Build habits
          <br />
          that stick.
        </h1>

        <ul className="mt-8 space-y-4">
          {BENEFITS.map(([Icon, title, text]) => (
            <li key={title} className="flex items-start gap-3.5">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-line bg-surface text-done">
                <Icon className="size-[18px]" aria-hidden />
              </span>
              <div>
                <div className="text-[15px] font-medium">{title}</div>
                <div className="text-sm text-muted">{text}</div>
              </div>
            </li>
          ))}
        </ul>

        <form onSubmit={(e) => void submit(e)} noValidate className="mt-9 space-y-3">
          <IconInput icon={Mail} type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} placeholder="Email" aria-label="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <IconInput
            icon={Lock}
            type={show ? 'text' : 'password'}
            autoComplete={mode === 'up' ? 'new-password' : 'current-password'}
            placeholder={mode === 'up' ? 'Password (10+ characters)' : 'Password'}
            aria-label="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            trailing={
              <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'} className="inline-flex size-10 items-center justify-center rounded-xl text-faint hover:text-text">
                {show ? <EyeOff className="size-[18px]" aria-hidden /> : <Eye className="size-[18px]" aria-hidden />}
              </button>
            }
          />
          {mode === 'up' && signup !== 'open' && (
            <IconInput icon={KeyRound} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="Sign-up code" aria-label="Sign-up code" value={code} onChange={(e) => setCode(e.target.value)} />
          )}

          {error && (
            <p role="alert" className="flex items-start gap-2 rounded-xl bg-miss/10 px-3.5 py-2.5 text-sm text-miss">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="mt-2 flex h-[54px] w-full items-center justify-center gap-2 rounded-2xl bg-done text-[16px] font-semibold text-[#04170f] shadow-[0_8px_30px_-6px_rgb(var(--done)/0.55)] transition active:scale-[.98] disabled:opacity-70"
          >
            {busy && <LoaderCircle className="size-5 animate-spin" aria-hidden />}
            {busy ? (waking ? 'Waking the server…' : mode === 'up' ? 'Creating your account…' : 'Signing in…') : mode === 'up' ? 'Create account' : 'Sign in'}
          </button>
          {busy && waking && <p className="text-center text-xs text-faint">The free server naps when unused. This takes up to a minute, once.</p>}
        </form>

        {mode === 'up' && (
          <p className="mt-3 text-center text-xs leading-relaxed text-faint">
            By creating an account you agree to the{' '}
            <a href="#/terms" className="text-muted underline underline-offset-2">
              Terms
            </a>{' '}
            and the{' '}
            <a href="#/privacy" className="text-muted underline underline-offset-2">
              Privacy policy
            </a>
            .
          </p>
        )}
        <p className="mt-6 text-center text-sm text-muted">
          {mode === 'up' ? 'Have an account?' : 'New here?'}{' '}
          <button type="button" onClick={switchMode} className="font-semibold text-text underline-offset-4 hover:underline">
            {mode === 'up' ? 'Sign in' : 'Create account'}
          </button>
        </p>
        {firstRun && (
          <div className="mt-8 border-t border-line pt-6 text-center">
            <button
              type="button"
              onClick={() => {
                actions.setOnboarding('habits')
                navigate('/', { replace: true })
              }}
              className="h-11 rounded-xl px-3 text-[15px] font-medium text-muted underline-offset-4 hover:text-text hover:underline"
            >
              Continue without an account
            </button>
            <p className="mt-1 text-xs text-faint">Your data stays on this device. You can create an account later in Settings.</p>
          </div>
        )}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- signed in

function SignedIn({ status }: { status: SyncStatus }) {
  const line = statusLine(status)
  const [me, setMe] = useState<Me | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [password, setPassword] = useState('')
  const [delError, setDelError] = useState<string | null>(null)
  const [, tick] = useState(0)

  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 30_000)
    return () => clearInterval(t)
  }, [])
  useEffect(() => {
    if (status.phase === 'idle') fetchMe().then(setMe, () => undefined)
  }, [status.phase, status.lastSyncAt])

  const out = async () => {
    const ok = await confirm({ title: 'Sign out?', message: 'Your data stays on this device. It stops syncing until you sign in again.', confirmLabel: 'Sign out' })
    if (!ok) return
    await signOut()
    toast('Signed out. Your data is still on this device.')
  }
  const closeDelete = useCallback(() => {
    setDeleting(false)
    setPassword('')
    setDelError(null)
  }, [])
  const removeAccount = async () => {
    setDelError(null)
    try {
      await deleteAccount(password)
      closeDelete()
      toast('Account deleted. Your data is still on this device.', 'success')
    } catch (e) {
      setDelError(e instanceof Error ? e.message : String(e))
    }
  }

  const Icon = line.busy ? LoaderCircle : status.phase === 'offline' ? CloudOff : status.phase === 'error' ? TriangleAlert : Check
  const tone = line.tone === 'done' ? 'text-done bg-done/15' : line.tone === 'remind' ? 'text-remind bg-remind/15' : line.tone === 'miss' ? 'text-miss bg-miss/15' : 'text-muted bg-surface2'
  const initial = (status.email ?? '?').slice(0, 1).toUpperCase()

  return (
    <div className="mx-auto max-w-lg pt-2">
      <button type="button" onClick={() => back('/settings')} aria-label="Back" className="-ml-2 inline-flex size-11 items-center justify-center rounded-xl text-muted hover:text-text">
        <ArrowLeft className="size-5" aria-hidden />
      </button>

      <div className="mt-2 flex flex-col items-center text-center">
        <div className="relative">
          <div className="absolute -inset-3 rounded-full bg-done/20 blur-xl" aria-hidden />
          <div className="relative flex size-20 items-center justify-center rounded-full border border-white/10 bg-surface text-3xl font-semibold">{initial}</div>
        </div>
        <div className="mt-4 max-w-full truncate text-lg font-semibold">{status.email}</div>
        <span className={cx('mt-2 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium', tone)} aria-live="polite">
          <Icon className={cx('size-4', line.busy && 'animate-spin')} aria-hidden />
          {status.phase === 'idle' ? `Synced ${ago(status.lastSyncAt)}` : line.text}
        </span>
      </div>

      <div className="mt-7 grid grid-cols-2 gap-3">
        <div className="card p-4">
          <div className="text-[13px] text-muted">Saved on your account</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">{me ? me.records.toLocaleString() : '–'}</div>
          <div className="text-xs text-faint">records</div>
        </div>
        <div className="card p-4">
          <div className="text-[13px] text-muted">Waiting to sync</div>
          <div className={cx('mt-1 text-2xl font-semibold tabular-nums', status.pending ? 'text-remind' : '')}>{status.pending}</div>
          <div className="text-xs text-faint">{status.pending === 1 ? 'change' : 'changes'}</div>
        </div>
      </div>

      {me && me.devices.length > 0 && (
        <section className="card mt-3 p-4">
          <div className="text-[13px] text-muted">Signed-in devices</div>
          <ul className="mt-2 divide-y divide-line">
            {me.devices.map((d, i) => (
              <li key={i} className="flex items-center justify-between gap-3 py-2.5">
                <span className="flex items-center gap-2.5">
                  <MonitorSmartphone className="size-4 text-faint" aria-hidden />
                  {d.device || 'Device'}
                  {d.current && <span className="rounded-full bg-done/15 px-2 py-0.5 text-xs text-done">This device</span>}
                </span>
                <span className="text-sm text-faint">{ago(Date.parse(d.lastSeenAt))}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="mt-5 grid grid-cols-2 gap-3">
        <Button icon={<RefreshCw className={cx('size-4', line.busy && 'animate-spin')} aria-hidden />} onClick={() => void syncNow()} disabled={line.busy} className="h-12">
          Sync now
        </Button>
        <Button icon={<LogOut className="size-4" aria-hidden />} onClick={() => void out()} className="h-12">
          Sign out
        </Button>
      </div>

      <button type="button" onClick={() => setDeleting(true)} className="mx-auto mt-8 block text-sm text-miss/80 underline-offset-4 hover:underline">
        Delete account and server data
      </button>

      <Sheet
        open={deleting}
        onClose={closeDelete}
        title="Delete account?"
        footer={
          <>
            <Button className="flex-1" onClick={closeDelete}>
              Cancel
            </Button>
            <Button className="flex-1" variant="danger" disabled={!password} onClick={() => void removeAccount()}>
              Delete account
            </Button>
          </>
        }
      >
        <p className="mb-4 text-sm text-muted">This deletes your account and everything saved on the server, for every device. The data on this device stays. Type your password to confirm.</p>
        <Field label="Password">
          <Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        {delError && <p className="mt-2 text-sm text-miss">{delError}</p>}
      </Sheet>
    </div>
  )
}
