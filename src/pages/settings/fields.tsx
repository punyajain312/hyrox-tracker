// Form pieces for Settings.
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { cx, NumberStepper } from '../../ui'

// Local copy of a saved value while it is being edited. Saves after a short
// pause (and when `flush` runs or the field unmounts), so typing does not
// save on every key, and only saves values that pass `isValid`.
export function useDraft<T>(value: T, commit: (v: T) => void, isValid: (v: T) => boolean = () => true, delay = 500) {
  const [draft, setDraft] = useState(value)
  const latest = useRef(value)
  const dirty = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const commitRef = useRef(commit)
  const validRef = useRef(isValid)
  commitRef.current = commit
  validRef.current = isValid

  // Follow outside changes (restore, unit switch) unless mid-edit.
  useEffect(() => {
    if (dirty.current) return
    latest.current = value
    setDraft(value)
  }, [value])

  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    if (!dirty.current) return
    dirty.current = false
    if (validRef.current(latest.current)) commitRef.current(latest.current)
  }, [])

  const set = useCallback(
    (v: T) => {
      latest.current = v
      dirty.current = true
      setDraft(v)
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(flush, delay)
    },
    [flush, delay],
  )

  useEffect(() => flush, [flush])
  return [draft, set, flush] as const
}

// A labelled group for controls made of several buttons (NumberStepper,
// Segmented, DayPicker). Field wraps its control in a <label>, and a click on
// a label's text presses the first button inside it.
export function FieldGroup({ label, hint, children, className }: { label: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  const id = useId()
  return (
    <div role="group" aria-labelledby={id} className={className}>
      <span id={id} className="mb-1.5 block text-[13px] font-medium text-muted">
        {label}
      </span>
      {children}
      {hint && <span className="mt-1 block text-xs text-faint">{hint}</span>}
    </div>
  )
}

export function NumberSetting({
  label,
  hint,
  value,
  onCommit,
  min,
  max,
  step,
  unit,
  decimals = 0,
  className,
}: {
  label: string
  hint?: ReactNode
  value: number
  onCommit: (v: number) => void
  min: number
  max: number
  step: number
  unit: string
  decimals?: number
  className?: string
}) {
  const valid = (v: number | null) => v != null && v >= min && v <= max
  const [draft, set, flush] = useDraft<number | null>(value, (v) => v != null && onCommit(v), valid)
  return (
    <FieldGroup label={label} className={className} hint={valid(draft) ? hint : <span className="text-miss">Enter a number from {min} to {max}.</span>}>
      {/* The stepper's own minimum stays 0: with a higher one it snaps while you type ("3" of "3000" becomes the minimum). */}
      <div onBlur={flush}>
        <NumberStepper value={draft} onChange={set} step={step} min={0} max={max} unit={unit} label={label} decimals={decimals} />
      </div>
    </FieldGroup>
  )
}

export function SettingsCard({ title, description, children, className }: { title: string; description?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx('card p-4 sm:p-5', className)}>
      <h2 className="text-[15px] font-semibold">{title}</h2>
      {description && <p className="mt-1 text-sm text-muted">{description}</p>}
      <div className="mt-4 space-y-4">{children}</div>
    </section>
  )
}

export function LinkButton({ href, children, icon }: { href: string; children: ReactNode; icon?: ReactNode }) {
  return (
    <a href={href} className="inline-flex h-11 items-center gap-2 rounded-xl border border-line bg-surface2 px-4 text-[15px] font-medium text-text transition hover:border-faint/60 active:scale-[.97]">
      {icon}
      {children}
    </a>
  )
}
