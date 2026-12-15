// Shared building blocks. Pages compose these; colours come from the theme
// tokens in index.css (done = green, workout = blue, remind = orange,
// miss = red, rest = grey).
import { CalendarDays, Check, ChevronLeft, Clock, Minus, Plus, X } from 'lucide-react'
import {
  createContext,
  forwardRef,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type TextareaHTMLAttributes,
} from 'react'
import { fromISO, MONTHS, WEEKDAYS_SHORT, weekdayOf } from '../lib/dates'
import { back } from '../lib/router'
import { useToasts } from '../lib/store'
import type { Weekday } from '../lib/types'

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

export type Tone = 'done' | 'workout' | 'remind' | 'miss' | 'rest' | 'text'

const toneText: Record<Tone, string> = {
  done: 'text-done',
  workout: 'text-workout',
  remind: 'text-remind',
  miss: 'text-miss',
  rest: 'text-faint',
  text: 'text-text',
}
const toneBg: Record<Tone, string> = {
  done: 'bg-done',
  workout: 'bg-workout',
  remind: 'bg-remind',
  miss: 'bg-miss',
  rest: 'bg-rest',
  text: 'bg-text',
}
export const toneClass = (t: Tone) => toneText[t]
export const toneBgClass = (t: Tone) => toneBg[t]

// ------------------------------------------------------------------ layout

// `tip` marks the element for a feature tour (ui/FeatureTour.tsx) to point at.
export function Card({ className, children, onClick, as: As = 'div', tip }: { className?: string; children: ReactNode; onClick?: () => void; as?: 'div' | 'section' | 'article'; tip?: string }) {
  if (onClick) {
    return (
      <button type="button" data-tip={tip} onClick={onClick} className={cx('card w-full text-left transition-colors hover:border-faint/60 active:scale-[.995]', className)}>
        {children}
      </button>
    )
  }
  return (
    <As data-tip={tip} className={cx('card', className)}>
      {children}
    </As>
  )
}

export function Section({ title, action, children, className, tip }: { title: string; action?: ReactNode; children: ReactNode; className?: string; tip?: string }) {
  return (
    <section data-tip={tip} className={cx('mt-7', className)}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-[15px] font-semibold text-text">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}

export function PageHeader({ title, subtitle, backTo, actions }: { title: string; subtitle?: ReactNode; backTo?: string; actions?: ReactNode }) {
  return (
    <header className="mb-5 flex items-start justify-between gap-3 pt-2">
      <div className="min-w-0">
        {backTo && (
          <button type="button" onClick={() => back(backTo)} className="-ml-1.5 mb-1 inline-flex items-center gap-0.5 rounded-lg px-1.5 py-1 text-sm text-muted hover:text-text">
            <ChevronLeft className="size-4" aria-hidden /> Back
          </button>
        )}
        <h1 className="text-[26px] font-semibold leading-tight tracking-tight sm:text-[28px]">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2 pt-1">{actions}</div>}
    </header>
  )
}

// ----------------------------------------------------------------- buttons

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'workout' | 'done'
  size?: 'sm' | 'md' | 'lg'
  icon?: ReactNode
}

export const Button = forwardRef<HTMLButtonElement, BtnProps>(function Button({ variant = 'secondary', size = 'md', icon, className, children, type = 'button', ...rest }, ref) {
  return (
    <button
      ref={ref}
      type={type}
      className={cx(
        'inline-flex select-none items-center justify-center gap-2 rounded-xl font-medium transition active:scale-[.97] disabled:pointer-events-none disabled:opacity-40',
        size === 'sm' && 'h-9 px-3 text-sm',
        size === 'md' && 'h-11 px-4 text-[15px]',
        size === 'lg' && 'h-12 px-5 text-base',
        variant === 'primary' && 'bg-text text-bg hover:opacity-90',
        variant === 'secondary' && 'border border-line bg-surface2 text-text hover:border-faint/60',
        variant === 'ghost' && 'text-muted hover:bg-surface2 hover:text-text',
        variant === 'danger' && 'bg-miss/15 text-miss hover:bg-miss/25',
        variant === 'workout' && 'bg-workout text-[#06131f] hover:opacity-90',
        variant === 'done' && 'bg-done text-[#04170f] hover:opacity-90',
        className,
      )}
      {...rest}
    >
      {icon}
      {children}
    </button>
  )
})

export function IconButton({ label, children, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cx('inline-flex size-11 items-center justify-center rounded-xl text-muted transition hover:bg-surface2 hover:text-text active:scale-95', className)}
      {...rest}
    >
      {children}
    </button>
  )
}

// A round check that pops when ticked. role="checkbox" for screen readers.
export function CheckCircle({ checked, onChange, tone = 'done', size = 'md', label, disabled }: { checked: boolean; onChange: (v: boolean) => void; tone?: Tone; size?: 'sm' | 'md' | 'lg'; label: string; disabled?: boolean }) {
  const dims = size === 'sm' ? 'size-6' : size === 'lg' ? 'size-9' : 'size-7'
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation()
        onChange(!checked)
      }}
      className={cx(
        dims,
        "relative inline-flex shrink-0 items-center justify-center rounded-full border-2 transition-colors before:absolute before:-inset-2.5 before:content-[''] disabled:opacity-40",
        checked ? cx(toneBg[tone], 'animate-pop border-transparent text-bg') : 'border-faint/70 text-transparent hover:border-muted',
      )}
    >
      <Check className={size === 'lg' ? 'size-5' : 'size-4'} strokeWidth={3} aria-hidden />
    </button>
  )
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cx("relative h-7 w-12 shrink-0 rounded-full transition-colors before:absolute before:-inset-2 before:content-['']", checked ? 'bg-done' : 'bg-line')}
    >
      <span className={cx('absolute left-0 top-1 size-5 rounded-full bg-white shadow transition-transform', checked ? 'translate-x-6' : 'translate-x-1')} />
    </button>
  )
}

// ---------------------------------------------------------------- progress

export function ProgressBar({ value, tone = 'done', className, label }: { value: number; tone?: Tone; className?: string; label?: string }) {
  const v = Math.max(0, Math.min(100, value))
  return (
    <div className={cx('h-2 w-full overflow-hidden rounded-full bg-line/70', className)} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v)} aria-label={label}>
      <div className={cx('h-full rounded-full transition-[width] duration-500 ease-out', toneBg[tone])} style={{ width: `${v}%` }} />
    </div>
  )
}

export function ProgressRing({ value, size = 120, stroke = 10, tone = 'done', children, label }: { value: number; size?: number; stroke?: number; tone?: Tone; children?: ReactNode; label?: string }) {
  const v = Math.max(0, Math.min(100, value))
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }} role="img" aria-label={label ?? `${Math.round(v)}%`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-line/70" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - v / 100)}
          className={cx('transition-[stroke-dashoffset] duration-700 ease-out', tone === 'done' ? 'stroke-done' : tone === 'workout' ? 'stroke-workout' : tone === 'remind' ? 'stroke-remind' : 'stroke-text')}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">{children}</div>
    </div>
  )
}

export function Stat({ label, value, hint, tone = 'text', className }: { label: string; value: ReactNode; hint?: ReactNode; tone?: Tone; className?: string }) {
  return (
    <div className={cx('card p-4', className)}>
      <div className="text-[13px] text-muted">{label}</div>
      <div className={cx('mt-1 text-2xl font-semibold tabular-nums tracking-tight', toneText[tone])}>{value}</div>
      {hint && <div className="mt-0.5 text-xs text-faint">{hint}</div>}
    </div>
  )
}

export function Badge({ tone = 'text', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  const bg: Record<Tone, string> = {
    done: 'bg-done/15 text-done',
    workout: 'bg-workout/15 text-workout',
    remind: 'bg-remind/15 text-remind',
    miss: 'bg-miss/15 text-miss',
    rest: 'bg-rest/25 text-muted',
    text: 'bg-surface2 text-muted',
  }
  return <span className={cx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium', bg[tone], className)}>{children}</span>
}

// ------------------------------------------------------------------- forms

// Field is a group, not a <label>: wrapping a stepper or a segmented control
// in a label would make a click on the label text press its first button.
// Input, Textarea and Select inside a Field take their accessible name from it.
const FieldLabel = createContext<string | null>(null)

export function Field({ label, hint, children, className, tip }: { label: string; hint?: ReactNode; children: ReactNode; className?: string; tip?: string }) {
  const id = useId()
  const box = useRef<HTMLDivElement>(null)
  const focusFirst = useCallback(() => box.current?.querySelector<HTMLElement>('input:not([type=checkbox]):not([type=radio]), textarea, select')?.focus(), [])
  return (
    <div ref={box} role="group" aria-labelledby={id} data-tip={tip} className={cx('block min-w-0', className)}>
      <span id={id} onClick={focusFirst} className="mb-1.5 block cursor-default text-[13px] font-medium text-muted">
        {label}
      </span>
      <FieldLabel.Provider value={id}>{children}</FieldLabel.Provider>
      {hint && <span className="mt-1 block text-xs text-faint">{hint}</span>}
    </div>
  )
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  const labelId = useContext(FieldLabel)
  // size={1}: a tiny intrinsic width, so iPhone Safari lets the field shrink to its cell.
  return <input ref={ref} size={1} aria-labelledby={rest['aria-label'] ? undefined : labelId ?? undefined} className={cx('input', className)} {...rest} />
})

// Date and time fields. Phones draw their own date controls (iPhone Safari at
// a fixed width that can stick out of a card), so the field shows plain text
// and the native input lies invisibly on top: a tap still opens the phone's
// own picker, and nothing can overflow.
export function DateTimeInput({
  type,
  value,
  onChange,
  min,
  max,
  invalid,
  label,
  className,
}: {
  type: 'date' | 'time'
  value: string
  onChange: (v: string) => void
  min?: string
  max?: string
  invalid?: boolean
  label?: string
  className?: string
}) {
  const labelId = useContext(FieldLabel)
  const text =
    !value
      ? type === 'date'
        ? 'Pick a date'
        : 'Pick a time'
      : type === 'date'
        ? `${WEEKDAYS_SHORT[weekdayOf(value)]}, ${fromISO(value).getDate()} ${MONTHS[fromISO(value).getMonth()].slice(0, 3)} ${fromISO(value).getFullYear()}`
        : value
  const Icon = type === 'date' ? CalendarDays : Clock
  return (
    <div className={cx('input relative flex items-center gap-2 overflow-hidden focus-within:border-workout/70', invalid && 'border-miss/70', className)}>
      <span className={cx('min-w-0 flex-1 truncate', !value && 'text-faint')}>{text}</span>
      <Icon className="size-[18px] shrink-0 text-faint" aria-hidden />
      <input
        type={type}
        value={value}
        min={min}
        max={max}
        aria-label={label}
        aria-labelledby={label ? undefined : labelId ?? undefined}
        aria-invalid={invalid || undefined}
        onChange={(e) => onChange(e.target.value)}
        onClick={(e) => {
          // Desktop browsers open the picker only from their small icon.
          try {
            e.currentTarget.showPicker?.()
          } catch {
            /* not supported: the native control still works */
          }
        }}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
      />
    </div>
  )
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, rows = 3, ...rest }, ref) {
  const labelId = useContext(FieldLabel)
  return <textarea ref={ref} rows={rows} aria-labelledby={rest['aria-label'] ? undefined : labelId ?? undefined} className={cx('input min-h-[84px] resize-y py-2.5 leading-relaxed', className)} {...rest} />
})

export function Select<T extends string>({ value, onChange, options, className, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; className?: string; label?: string }) {
  const labelId = useContext(FieldLabel)
  return (
    <select aria-label={label} aria-labelledby={label ? undefined : labelId ?? undefined} value={value} onChange={(e) => onChange(e.target.value as T)} className={cx('input appearance-none pr-8', className)}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  )
}

// A number input that accepts empty (null) and has − / + buttons.
export function NumberStepper({ value, onChange, step = 1, min = 0, max, unit, label, decimals = 2, className }: { value: number | null; onChange: (v: number | null) => void; step?: number; min?: number; max?: number; unit?: string; label: string; decimals?: number; className?: string }) {
  const [text, setText] = useState(value == null ? '' : String(value))
  useEffect(() => {
    if ((value == null ? '' : String(value)) !== text && Number(text) !== value) setText(value == null ? '' : String(value))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])
  const clamp = (n: number) => {
    let v = Math.max(min, n)
    if (max != null) v = Math.min(max, v)
    return Number(v.toFixed(decimals))
  }
  const bump = (dir: 1 | -1) => {
    const v = clamp((value ?? 0) + dir * step)
    setText(String(v))
    onChange(v)
  }
  return (
    // min-w-0 + size={1}: iPhone Safari otherwise keeps the inner input at
    // about 20 characters wide, pushing the stepper out of its grid cell.
    <div className={cx('flex h-11 min-w-0 items-stretch overflow-hidden rounded-xl border border-line bg-surface2', className)}>
      <button type="button" aria-label={`Decrease ${label}`} onClick={() => bump(-1)} className="px-2.5 text-muted hover:text-text">
        <Minus className="size-4" />
      </button>
      <input
        aria-label={label}
        size={1}
        inputMode="decimal"
        value={text}
        onChange={(e) => {
          const t = e.target.value.replace(',', '.')
          setText(t)
          const n = Number(t)
          // Not clamped while typing: "3000" passes through "3", which is
          // below a minimum of 250. Out-of-range values wait for blur.
          if (t.trim() === '') onChange(null)
          else if (Number.isFinite(n) && n >= min && (max == null || n <= max)) onChange(n)
        }}
        onBlur={() => {
          const n = Number(text)
          if (text.trim() === '' || !Number.isFinite(n)) return
          const v = clamp(n)
          setText(String(v))
          if (v !== value) onChange(v)
        }}
        className="w-full min-w-0 bg-transparent text-center text-base tabular-nums text-text outline-none sm:text-[15px]"
      />
      {unit && <span className="flex items-center pr-1 text-xs text-faint">{unit}</span>}
      <button type="button" aria-label={`Increase ${label}`} onClick={() => bump(1)} className="px-2.5 text-muted hover:text-text">
        <Plus className="size-4" />
      </button>
    </div>
  )
}

export function Segmented<T extends string>({ value, onChange, options, label, className }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[]; label: string; className?: string }) {
  return (
    <div role="radiogroup" aria-label={label} className={cx('inline-flex rounded-xl border border-line bg-surface2 p-1', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx('min-h-9 flex-1 whitespace-nowrap rounded-lg px-3 text-sm font-medium transition-colors', value === o.value ? 'bg-surface text-text shadow-sm' : 'text-muted hover:text-text')}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function DayPicker({ value, onChange, label = 'Days' }: { value: Weekday[]; onChange: (v: Weekday[]) => void; label?: string }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {WEEKDAYS_SHORT.map((d, i) => {
        const wd = i as Weekday
        const on = value.includes(wd)
        return (
          <button
            key={d}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((x) => x !== wd) : ([...value, wd].sort() as Weekday[]))}
            className={cx('h-9 min-w-[44px] rounded-lg border px-2 text-sm font-medium transition-colors', on ? 'border-transparent bg-text text-bg' : 'border-line bg-surface2 text-muted hover:text-text')}
          >
            {d}
          </button>
        )
      })}
    </div>
  )
}

// ------------------------------------------------------------ sheet / modal

// A bottom sheet on phones, a centred dialog from the sm breakpoint up.
export function Sheet({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const id = useId()
  const panel = useRef<HTMLDivElement>(null)
  // Kept in a ref so a parent re-render (a new inline onClose) does not re-run
  // the effect below and steal focus back to the first control.
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    if (!open) return
    const prev = document.activeElement as HTMLElement | null
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeRef.current()
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    setTimeout(() => panel.current?.querySelector<HTMLElement>('input, textarea, select, button:not([data-close])')?.focus(), 30)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
      prev?.focus?.()
    }
  }, [open])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6">
      <div className="absolute inset-0 animate-fadeUp bg-black/60 backdrop-blur-[2px]" onClick={onClose} aria-hidden />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        className={cx(
          'relative flex max-h-[92dvh] w-full animate-slideUp flex-col rounded-t-[22px] border border-line bg-surface shadow-2xl sm:max-h-[86dvh] sm:animate-fadeUp sm:rounded-[22px]',
          wide ? 'sm:max-w-2xl' : 'sm:max-w-lg',
        )}
      >
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5">
          <h2 id={id} className="text-base font-semibold">
            {title}
          </h2>
          <IconButton label="Close" onClick={onClose} data-close className="-mr-2">
            <X className="size-5" />
          </IconButton>
        </div>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex gap-2 border-t border-line px-5 py-3 pb-[max(.75rem,env(safe-area-inset-bottom))]">{footer}</div>}
      </div>
    </div>
  )
}

// confirm({...}) returns a promise; <ConfirmHost/> (in the layout) shows it.
interface ConfirmRequest {
  title: string
  message?: string
  confirmLabel?: string
  danger?: boolean
  resolve: (ok: boolean) => void
}
let pending: ConfirmRequest | null = null
const confirmListeners = new Set<() => void>()
export function confirm(opts: Omit<ConfirmRequest, 'resolve'>): Promise<boolean> {
  return new Promise((resolve) => {
    pending = { ...opts, resolve }
    confirmListeners.forEach((l) => l())
  })
}
export function ConfirmHost() {
  const req = useSyncExternalStore(
    (l) => {
      confirmListeners.add(l)
      return () => confirmListeners.delete(l)
    },
    () => pending,
  )
  const close = (ok: boolean) => {
    req?.resolve(ok)
    pending = null
    confirmListeners.forEach((l) => l())
  }
  return (
    <Sheet
      open={Boolean(req)}
      onClose={() => close(false)}
      title={req?.title ?? ''}
      footer={
        <>
          <Button className="flex-1" onClick={() => close(false)}>
            Cancel
          </Button>
          <Button className="flex-1" variant={req?.danger ? 'danger' : 'primary'} onClick={() => close(true)}>
            {req?.confirmLabel ?? 'Confirm'}
          </Button>
        </>
      }
    >
      <p className="text-sm text-muted">{req?.message}</p>
    </Sheet>
  )
}

// ------------------------------------------------------------ empty, toasts

export function EmptyState({ icon, title, text, action }: { icon?: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center px-6 py-10 text-center">
      {icon && <div className="mb-3 flex size-12 items-center justify-center rounded-2xl bg-surface2 text-muted">{icon}</div>}
      <div className="font-medium">{title}</div>
      {text && <p className="mt-1 max-w-sm text-sm text-muted">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function Toaster() {
  const toasts = useToasts()
  return (
    <div className="pointer-events-none fixed inset-x-0 top-[max(.75rem,env(safe-area-inset-top))] z-[60] flex flex-col items-center gap-2 px-4" aria-live="polite">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={cx(
            'pointer-events-auto flex max-w-md animate-fadeUp items-center gap-2.5 rounded-2xl border bg-surface px-4 py-3 text-sm shadow-2xl',
            t.kind === 'achievement' ? 'border-remind/50' : t.kind === 'error' ? 'border-miss/50' : t.kind === 'success' ? 'border-done/40' : t.kind === 'reminder' ? 'border-remind/40' : 'border-line',
          )}
        >
          <span className={cx('size-2 shrink-0 rounded-full', t.kind === 'achievement' || t.kind === 'reminder' ? 'bg-remind' : t.kind === 'error' ? 'bg-miss' : t.kind === 'success' ? 'bg-done' : 'bg-muted')} />
          {t.text}
        </div>
      ))}
    </div>
  )
}
