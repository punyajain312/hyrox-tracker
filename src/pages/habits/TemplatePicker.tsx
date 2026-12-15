// Pick habits from templates: popular routines first (one tap adds the whole
// set), then single habits by category. Used by onboarding and the Habit
// templates page. The parent owns the selection and adds the habits.
import { Check, Plus } from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import { CATEGORIES, HABIT_TEMPLATES, hasTemplate, ROUTINES, templateById, type HabitCategory, type HabitTemplate, type Routine } from '../../lib/habitTemplates'
import { trainingOn } from '../../lib/logic'
import type { AppData } from '../../lib/types'
import { cx } from '../../ui'
import { HabitIcon } from '../../ui/icons'

// Two colours per routine for its card glow.
const ROUTINE_COLORS: Record<string, [string, string]> = {
  '75': ['#f43f5e', '#f97316'],
  monk: ['#8b5cf6', '#3b82f6'],
  '5am': ['#f59e0b', '#f43f5e'],
  detox: ['#22d3ee', '#14b8a6'],
  glow: ['#ec4899', '#f59e0b'],
  athlete: ['#22c55e', '#3b82f6'],
  fit: ['#10b981', '#a3e635'],
}

const LINK_TEXT: Record<string, string> = {
  water: 'ticks itself from your water log',
  workout: 'ticks itself when you train',
  run: 'ticks itself when you log a run',
  journal: 'ticks itself from your journal',
  sleep: 'ticks itself from your sleep log',
}

export function templateDetail(t: HabitTemplate): string {
  const when = t.schedule === 'plan-gym' ? 'Your gym days' : t.schedule === 'plan-run' ? 'Your run days' : 'Every day'
  const parts = [when]
  if (t.target && t.target > 1) parts.push(`${t.target} ${t.unit}`.trim())
  if (t.link && t.link !== 'none') parts.push(LINK_TEXT[t.link])
  return parts.join(' · ')
}

export function TemplatePicker({ data, selected, onChange }: { data: AppData; selected: string[]; onChange: (ids: string[]) => void }) {
  const [cat, setCat] = useState<HabitCategory | 'all'>('all')
  const training = trainingOn(data)
  const exists = (id: string) => {
    const t = templateById(id)
    return t ? hasTemplate(data, t) : false
  }
  const isOn = (id: string) => selected.includes(id) || exists(id)
  const toggle = (id: string) => onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id])

  const routineOn = (r: Routine) => r.habits.every(isOn)
  const toggleRoutine = (r: Routine) => {
    if (routineOn(r)) {
      // Remove this routine's habits, but keep ones another chosen routine needs.
      const keep = new Set(ROUTINES.filter((o) => o.id !== r.id && o.habits.every((id) => selected.includes(id) || exists(id))).flatMap((o) => o.habits))
      onChange(selected.filter((id) => !r.habits.includes(id) || keep.has(id)))
    } else {
      onChange([...selected, ...r.habits.filter((id) => !isOn(id))])
    }
  }

  const shown = cat === 'all' ? CATEGORIES : CATEGORIES.filter((c) => c.id === cat)

  return (
    <div>
      <div data-tip="routines">
      <h2 className="text-[15px] font-semibold">Popular routines</h2>
      <p className="mt-0.5 text-[13px] text-muted">The ones going round on reels. One tap adds the whole set.</p>
      <div className="-mx-4 mt-3 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-3 [scrollbar-width:none] sm:-mx-6 sm:px-6 [&::-webkit-scrollbar]:hidden">
        {ROUTINES.filter((r) => !r.training || training).map((r) => (
          <RoutineCard key={r.id} r={r} on={routineOn(r)} onToggle={() => toggleRoutine(r)} />
        ))}
      </div>

      </div>
      <div data-tip="singles">
      <h2 className="mt-5 text-[15px] font-semibold">Or pick habits one by one</h2>
      <div role="tablist" aria-label="Habit categories" className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] sm:-mx-6 sm:px-6 [&::-webkit-scrollbar]:hidden">
        {[{ id: 'all' as const, label: 'All' }, ...CATEGORIES].map((c) => (
          <button
            key={c.id}
            type="button"
            role="tab"
            aria-selected={cat === c.id}
            onClick={() => setCat(c.id)}
            className={cx(
              'h-9 shrink-0 rounded-full border px-4 text-[13.5px] font-medium transition-colors',
              cat === c.id ? 'border-transparent bg-text text-bg' : 'border-line bg-surface text-muted hover:text-text',
            )}
          >
            {c.label}
          </button>
        ))}
      </div>
      </div>

      <div className="mt-3 space-y-5">
        {shown.map((c) => (
          <section key={c.id} aria-label={c.label}>
            {cat === 'all' && <h3 className="mb-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-faint">{c.label}</h3>}
            <ul className="card divide-y divide-line overflow-hidden p-0">
              {HABIT_TEMPLATES.filter((t) => t.category === c.id && (!t.training || training)).map((t) => {
                const already = exists(t.id)
                const on = already || selected.includes(t.id)
                return (
                  <li key={t.id}>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={on}
                      disabled={already}
                      onClick={() => toggle(t.id)}
                      className={cx('flex min-h-[60px] w-full items-center gap-3 px-3.5 py-2.5 text-left transition-colors', !already && 'hover:bg-surface2/60 active:bg-surface2', on && !already && 'bg-done/[.06]')}
                    >
                      <span className={cx('flex size-10 shrink-0 items-center justify-center rounded-xl transition-colors', on ? 'bg-done/15 text-done' : 'bg-surface2 text-muted')}>
                        <HabitIcon name={t.icon} className="size-[19px]" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[15px] font-medium leading-snug">{t.name}</span>
                        <span className="block text-[12.5px] leading-snug text-muted">{already ? 'Already in your habits' : templateDetail(t)}</span>
                      </span>
                      <span
                        className={cx(
                          'flex size-7 shrink-0 items-center justify-center rounded-full border-2 transition-all',
                          on ? 'border-done bg-done text-[#04170f] shadow-[0_0_14px_-2px_rgb(var(--done)/0.7)]' : 'border-line text-transparent',
                          already && 'opacity-50',
                        )}
                        aria-hidden
                      >
                        <Check className="size-4" strokeWidth={3} />
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  )
}

function RoutineCard({ r, on, onToggle }: { r: Routine; on: boolean; onToggle: () => void }) {
  const [a, b] = ROUTINE_COLORS[r.id] ?? ['#22c55e', '#3b82f6']
  const style: CSSProperties = {
    backgroundImage: `radial-gradient(120% 80% at 0% 0%, ${a}59, transparent 62%), radial-gradient(90% 70% at 100% 100%, ${b}33, transparent 60%)`,
    boxShadow: on ? `0 0 0 2px ${a}, 0 14px 44px -14px ${a}` : undefined,
  }
  const icons = r.habits.map((id) => templateById(id)?.icon ?? 'check')
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onToggle}
      style={style}
      className="relative flex w-[76%] max-w-[290px] shrink-0 snap-start flex-col rounded-[22px] border border-white/10 bg-surface p-4 text-left transition-transform active:scale-[.98] sm:w-[260px]"
    >
      <span className="text-[12px] font-medium text-white/70">{r.habits.length} habits</span>
      <span className="mt-1 text-[21px] font-semibold leading-tight tracking-tight text-text">{r.name}</span>
      <span className="mt-1 min-h-[40px] text-[13px] leading-snug text-muted">{r.tagline}</span>
      <span className="mt-3 flex flex-wrap gap-1.5" aria-hidden>
        {icons.map((ic, i) => (
          <span key={i} className="flex size-8 items-center justify-center rounded-lg border border-white/10 bg-black/25 text-white/85">
            <HabitIcon name={ic} className="size-4" />
          </span>
        ))}
      </span>
      <span
        className={cx('mt-4 inline-flex h-9 items-center justify-center gap-1.5 self-start rounded-full px-3.5 text-[13.5px] font-semibold transition-colors', on ? 'text-[#0b0b0c]' : 'bg-white/10 text-text')}
        style={on ? { background: a } : undefined}
      >
        {on ? <Check className="size-4" strokeWidth={3} aria-hidden /> : <Plus className="size-4" aria-hidden />}
        {on ? 'Added' : 'Add routine'}
      </span>
      {r.note && <span className="mt-2 text-[11.5px] leading-snug text-faint">{r.note}</span>}
    </button>
  )
}
