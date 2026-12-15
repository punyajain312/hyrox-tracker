// The Account row at the top of Settings; the account itself lives on #/account.
import { ChevronRight, Cloud, CloudOff, LoaderCircle, TriangleAlert } from 'lucide-react'
import { useSyncStatus } from '../../lib/sync'
import { cx } from '../../ui'
import { ago, statusLine } from '../../ui/SyncStatus'

export function AccountRow() {
  const status = useSyncStatus()
  const line = statusLine(status)
  const signedIn = Boolean(status.email) && status.phase !== 'signed-out'
  const Icon = line.busy ? LoaderCircle : status.phase === 'offline' ? CloudOff : status.phase === 'error' ? TriangleAlert : Cloud
  return (
    <a
      href="#/account"
      className={cx(
        'card flex items-center gap-3.5 p-4 transition-colors hover:border-faint/60 active:scale-[.995]',
        !signedIn && 'border-done/30 shadow-[0_0_30px_-12px_rgb(var(--done)/0.5)]',
      )}
    >
      <span className={cx('flex size-11 shrink-0 items-center justify-center rounded-2xl', signedIn ? 'bg-surface2 text-done' : 'bg-done/15 text-done')}>
        <Icon className={cx('size-5', line.busy && 'animate-spin')} aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{signedIn ? status.email : 'Back up and sync'}</span>
        <span className="block truncate text-sm text-muted">{signedIn ? (status.phase === 'idle' ? `Synced ${ago(status.lastSyncAt)}` : line.text) : 'Create an account to use your data on any device'}</span>
      </span>
      <ChevronRight className="size-5 shrink-0 text-faint" aria-hidden />
    </a>
  )
}
