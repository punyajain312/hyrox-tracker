// Where data lives, backups, CSV exports, restore and erase.
import { Download, FileSpreadsheet, HardDrive, Trash2, Upload } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { CSV_EXPORTS, exportCSV, exportJSON, importJSON, lastBackupDate } from '../../lib/backup'
import { today } from '../../lib/dates'
import { firstDay } from '../../lib/logic'
import { actions, toast, useData, useLoadState } from '../../lib/store'
import type { AppData } from '../../lib/types'
import { Button, Card, confirm, Section } from '../../ui'
import { plural, shortDate } from '../analytics/bits'
import { getSyncStatus } from '../../lib/sync'

function formatBytes(n: number): string {
  if (n < 1024) return `${n} bytes`
  if (n < 1024 ** 2) return `${Math.round(n / 1024)} KB`
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`
  return `${(n / 1024 ** 3).toFixed(1)} GB`
}

function counts(d: AppData): string {
  return [
    plural(d.habits.length, 'habit'),
    plural(Object.keys(d.habitLogs).length, 'habit record'),
    plural(Object.keys(d.workouts).length, 'workout'),
    plural(d.runs.length, 'run'),
    plural(Object.keys(d.journal).length, 'journal entry', 'journal entries'),
  ].join(', ')
}

interface Estimate {
  usage?: number
  quota?: number
  persisted?: boolean
}

export function DataSection() {
  const data = useData()
  const load = useLoadState()
  const fileInput = useRef<HTMLInputElement>(null)
  const [importError, setImportError] = useState('')
  const [lastBackup, setLastBackup] = useState(lastBackupDate)
  const [estimate, setEstimate] = useState<Estimate | null>(null)
  const size = useMemo(() => new Blob([JSON.stringify(data)]).size, [data])
  const now = today()

  useEffect(() => {
    let alive = true
    const storage = typeof navigator !== 'undefined' ? navigator.storage : undefined
    if (!storage?.estimate) {
      setEstimate({})
      return
    }
    Promise.all([storage.estimate(), storage.persisted ? storage.persisted() : Promise.resolve(undefined)])
      .then(([e, persisted]) => alive && setEstimate({ usage: e.usage, quota: e.quota, persisted }))
      .catch(() => alive && setEstimate({}))
    return () => {
      alive = false
    }
  }, [data])

  const backend = load.status === 'ready' ? load.backend : 'indexeddb'

  const download = () => {
    exportJSON(data)
    setLastBackup(lastBackupDate())
    toast('Backup downloaded', 'success')
  }

  const restore = async (file: File) => {
    setImportError('')
    let next: AppData
    try {
      next = await importJSON(file)
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'This file could not be read.'
      setImportError(msg)
      toast('That file could not be restored', 'error')
      return
    }
    const ok = await confirm({
      title: 'Replace all data with this backup?',
      message: `The backup has ${counts(next)}, from ${shortDate(firstDay(next), now)}. Everything now on this device will be replaced${getSyncStatus().email ? ', and the change syncs to your account and other devices' : ''}. This cannot be undone.`,
      confirmLabel: 'Replace my data',
      danger: true,
    })
    if (!ok) return
    actions.replaceAll(next)
    toast('Backup restored', 'success')
  }

  const erase = async () => {
    const first = await confirm({
      title: 'Erase all data?',
      message: 'This deletes every habit, record, workout, run, journal entry, reminder and setting on this device, and puts the starter plan back. Download a backup first if you might want any of it later.',
      confirmLabel: 'Continue',
      danger: true,
    })
    if (!first) return
    const synced = Boolean(getSyncStatus().email)
    const second = await confirm({
      title: 'Erase everything for good?',
      message: synced
        ? 'There is no undo. You are signed in, so this also erases your data from your account and every other device. To erase only this device, sign out first.'
        : 'There is no undo. Your data will be gone from this device.',
      confirmLabel: 'Erase everything',
      danger: true,
    })
    if (!second) return
    actions.resetAll()
    toast('All data erased. You are starting fresh.', 'success')
  }

  return (
    <Section title="Your data">
      <div className="grid gap-3 lg:grid-cols-2">
        <Card className="p-4 sm:p-5">
          <div className="flex items-start gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-surface2 text-muted">
              <HardDrive className="size-[18px]" aria-hidden />
            </span>
            <div className="min-w-0">
              <h3 className="text-[15px] font-semibold">Saved on this device</h3>
              <p className="mt-1 text-sm text-muted">
                Everything stays in this browser’s storage ({backend === 'indexeddb' ? 'IndexedDB' : 'local storage'}) on this device. Nothing is sent to a server. Clearing site data removes it, so download a backup now and then.
              </p>
            </div>
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-line pt-4 text-sm">
            <div>
              <dt className="text-xs text-muted">Your data</dt>
              <dd className="mt-0.5 font-semibold tabular-nums">{formatBytes(size)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Storage used by the app</dt>
              <dd className="mt-0.5 font-semibold tabular-nums">
                {estimate == null ? '…' : estimate.usage != null ? formatBytes(estimate.usage) : 'Unknown'}
                {estimate?.quota ? <span className="block text-xs font-normal text-faint">of {formatBytes(estimate.quota)} available</span> : null}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Last backup</dt>
              <dd className="mt-0.5 font-semibold">{lastBackup ? shortDate(lastBackup, now) : 'Never on this device'}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Protected from clean-up</dt>
              <dd className="mt-0.5 font-semibold">{estimate?.persisted == null ? 'Unknown' : estimate.persisted ? 'Yes' : 'Not yet'}</dd>
            </div>
          </dl>
          <p className="mt-3 text-xs text-faint">{counts(data)}.</p>

          <div className="mt-4 flex flex-col gap-2">
            <Button variant="primary" icon={<Download className="size-4" aria-hidden />} onClick={download} className="whitespace-nowrap">
              Download backup (JSON)
            </Button>
            <Button icon={<Upload className="size-4" aria-hidden />} onClick={() => fileInput.current?.click()} className="whitespace-nowrap">
              Restore from backup
            </Button>
            <input
              ref={fileInput}
              type="file"
              accept="application/json,.json"
              className="sr-only"
              tabIndex={-1}
              aria-label="Choose a backup file"
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (file) void restore(file)
              }}
            />
          </div>
          {importError && (
            <p className="mt-3 rounded-xl border border-miss/40 bg-miss/10 px-3 py-2.5 text-sm text-miss" role="alert">
              {importError}
            </p>
          )}
        </Card>

        <Card className="p-4 sm:p-5">
          <h3 className="text-[15px] font-semibold">Export as CSV</h3>
          <p className="mt-1 text-sm text-muted">For spreadsheets. CSV files cannot be restored; use the JSON backup for that.</p>
          <ul className="mt-3 divide-y divide-line">
            {CSV_EXPORTS.map((x) => {
              const n = x.count(data)
              return (
                <li key={x.id} className="flex items-center gap-3 py-3">
                  <FileSpreadsheet className="size-[18px] shrink-0 text-faint" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <div className="text-[15px] font-medium">{x.label}</div>
                    <div className="text-xs text-faint">{n ? x.description : 'Nothing to export yet.'}</div>
                  </div>
                  <Button
                    disabled={!n}
                    aria-label={`Download ${x.label} CSV`}
                    onClick={() => {
                      const rows = exportCSV(x.id, data)
                      toast(`${x.label}: ${plural(rows, 'row')} exported`, 'success')
                    }}
                  >
                    Download
                  </Button>
                </li>
              )
            })}
          </ul>
        </Card>
      </div>

      <Card className="mt-3 flex flex-col gap-3 border-miss/30 p-4 sm:flex-row sm:items-center sm:p-5">
        <div className="min-w-0 flex-1">
          <h3 className="text-[15px] font-semibold">Erase all data</h3>
          <p className="mt-1 text-sm text-muted">Deletes everything on this device and starts again with the starter habits and plan.</p>
        </div>
        <Button variant="danger" icon={<Trash2 className="size-4" aria-hidden />} onClick={() => void erase()}>
          Erase all data
        </Button>
      </Card>
    </Section>
  )
}
