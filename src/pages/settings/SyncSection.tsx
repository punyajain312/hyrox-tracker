// Account and sync: sign in / create an account, sync status, devices,
// sign out and delete account.
import { Cloud, CloudOff, LoaderCircle, RefreshCw, TriangleAlert } from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { toast } from '../../lib/store'
import { DEFAULT_API_URL, deleteAccount, fetchMe, setApiUrl, signIn, signOut, signUp, syncNow, useSyncStatus, type Me, type SyncStatus } from '../../lib/sync'
import { Button, confirm, cx, Field, Input, Segmented, Sheet } from '../../ui'
import { ago, statusLine } from '../../ui/SyncStatus'
import { SettingsCard } from './fields'

export function SyncSection() {
  const status = useSyncStatus()
  return (
    <div id="sync" className="mt-3 scroll-mt-4">
      {status.email && status.phase !== 'signed-out' ? <SignedIn status={status} /> : <SignedOut status={status} />}
    </div>
  )
}

function SignedOut({ status }: { status: SyncStatus }) {
  const [mode, setMode] = useState<'in' | 'up'>('in')
  const [email, setEmail] = useState(status.email ?? '')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [server, setServer] = useState(status.apiUrl || DEFAULT_API_URL)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError('Enter your email address.')
    if (mode === 'up' && password.length < 10) return setError('Use a password of at least 10 characters.')
    if (!password) return setError('Enter your password.')
    if (mode === 'up' && !code.trim()) return setError('Enter the sign-up code.')
    if (!server.trim()) return setError('Enter the server address.')
    setBusy(true)
    try {
      const r = mode === 'up' ? await signUp(email.trim(), password, code.trim(), server.trim()) : await signIn(email.trim(), password, server.trim())
      setPassword('')
      setCode('')
      toast(r.downloaded ? `Signed in. Your data from other devices is here.` : `Signed in. This device's data is now backed up.`, 'success', 4500)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const waking = status.phase === 'waking' || status.phase === 'linking'
  return (
    <SettingsCard
      title="Account and sync"
      description="Sign in to back up everything to your account and use it on any device. The app keeps working offline; changes sync when there is a connection."
    >
      {status.error && status.phase === 'signed-out' && <p className="rounded-xl border border-remind/40 bg-remind/10 px-3 py-2 text-sm text-remind">{status.error}</p>}
      <Segmented
        label="Account"
        value={mode}
        onChange={(v) => {
          setMode(v)
          setError(null)
        }}
        options={[
          { value: 'in', label: 'Sign in' },
          { value: 'up', label: 'Create account' },
        ]}
        className="w-full sm:w-auto"
      />
      <form onSubmit={(e) => void submit(e)} className="space-y-4" noValidate>
        <Field label="Email">
          <Input type="email" autoComplete="email" inputMode="email" autoCapitalize="none" spellCheck={false} value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Password" hint={mode === 'up' ? 'At least 10 characters.' : undefined}>
          <Input type="password" autoComplete={mode === 'up' ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        {mode === 'up' && (
          <Field label="Sign-up code" hint="The private code set on your server, so only you can create accounts.">
            <Input autoComplete="off" autoCapitalize="none" spellCheck={false} value={code} onChange={(e) => setCode(e.target.value)} />
          </Field>
        )}
        <details className="group rounded-xl border border-line px-3 py-2 text-sm">
          <summary className="cursor-pointer text-muted">Server</summary>
          <div className="mt-3 pb-1">
            <Field label="Server address">
              <Input type="url" inputMode="url" autoCapitalize="none" spellCheck={false} placeholder="https://…" value={server} onChange={(e) => setServer(e.target.value)} />
            </Field>
          </div>
        </details>
        {error && (
          <p role="alert" className="text-sm text-miss">
            {error}
          </p>
        )}
        <Button type="submit" variant="primary" className="w-full sm:w-auto" disabled={busy}>
          {busy && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
          {busy ? (waking ? 'Waking the server…' : 'Signing in…') : mode === 'up' ? 'Create account and sync' : 'Sign in and sync'}
        </Button>
        {busy && waking && <p className="text-xs text-faint">The free server sleeps when unused and takes up to a minute to start.</p>}
      </form>
    </SettingsCard>
  )
}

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
    const ok = await confirm({
      title: 'Sign out?',
      message: 'Your data stays on this device. It stops syncing until you sign in again.',
      confirmLabel: 'Sign out',
    })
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

  const Icon = line.busy ? LoaderCircle : status.phase === 'offline' ? CloudOff : status.phase === 'error' ? TriangleAlert : Cloud
  return (
    <SettingsCard title="Account and sync">
      <div className="flex items-start gap-3">
        <span className={cx('mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-surface2', line.tone === 'done' ? 'text-done' : line.tone === 'remind' ? 'text-remind' : line.tone === 'miss' ? 'text-miss' : 'text-muted')}>
          <Icon className={cx('size-[18px]', line.busy && 'animate-spin')} aria-hidden />
        </span>
        <div className="min-w-0">
          <div className="truncate font-medium">{status.email}</div>
          <p className="text-sm text-muted" aria-live="polite">
            {line.text}
          </p>
          {status.pending > 0 && !line.busy && (
            <p className="text-xs text-faint">
              {status.pending} change{status.pending === 1 ? '' : 's'} waiting to sync
            </p>
          )}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button icon={<RefreshCw className="size-4" aria-hidden />} onClick={() => void syncNow()} disabled={line.busy}>
          Sync now
        </Button>
        <Button variant="ghost" onClick={() => void out()}>
          Sign out
        </Button>
      </div>
      {me && (
        <div className="rounded-xl border border-line px-4 py-3 text-sm">
          <div className="flex justify-between gap-3 text-muted">
            <span>Saved on the server</span>
            <span className="tabular-nums text-text">{me.records.toLocaleString()} records</span>
          </div>
          <div className="mt-2 text-muted">Signed-in devices</div>
          <ul className="mt-1 space-y-1">
            {me.devices.map((d, i) => (
              <li key={i} className="flex justify-between gap-3">
                <span>
                  {d.device || 'Device'}
                  {d.current && <span className="ml-1.5 text-xs text-done">this device</span>}
                </span>
                <span className="text-faint">{ago(Date.parse(d.lastSeenAt))}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <button type="button" onClick={() => setDeleting(true)} className="text-left text-sm text-miss/90 underline-offset-2 hover:underline">
        Delete my account and server data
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
      <ServerField />
    </SettingsCard>
  )
}

function ServerField() {
  const status = useSyncStatus()
  return (
    <details className="rounded-xl border border-line px-3 py-2 text-sm">
      <summary className="cursor-pointer text-muted">Server</summary>
      <div className="mt-3 pb-1">
        <Field label="Server address" hint="Changing it signs nothing out; it only changes where the next sync goes.">
          <Input type="url" inputMode="url" autoCapitalize="none" spellCheck={false} defaultValue={status.apiUrl} onBlur={(e) => setApiUrl(e.target.value)} />
        </Field>
      </div>
    </details>
  )
}
