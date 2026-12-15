// Short guided tours for features, shown the first time someone uses them
// (creating a habit, templates, the journal, a partner...). Each step can
// point at an element marked with `tip="..."` (Card, Section, Field) or
// data-tip, which then glows. Seen tours are remembered in
// settings.tipsSeen (synced); the "?" button (TourButton) replays one.
import { ArrowRight, CircleHelp, Lightbulb } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { actions, getData, useData } from '../lib/store'
import { Button, cx } from './index'

export interface TipStep {
  target?: string // a data-tip value on this page
  title: string
  text: string
}

const replayers = new Map<string, () => void>()

export function TourButton({ id, className }: { id: string; className?: string }) {
  return (
    <button
      type="button"
      onClick={() => replayers.get(id)?.()}
      aria-label="Show how this works"
      title="Show how this works"
      className={cx('inline-flex size-10 shrink-0 items-center justify-center rounded-xl text-muted transition-colors hover:bg-surface2 hover:text-text', className)}
    >
      <CircleHelp className="size-5" aria-hidden />
    </button>
  )
}

export function FeatureTour({ id, steps, enabled = true }: { id: string; steps: TipStep[]; enabled?: boolean }) {
  const data = useData()
  const seen = data.settings.tipsSeen ?? []
  const [i, setI] = useState<number | null>(null)

  // Open by itself the first time, after the page has settled. Not while the
  // first-run setup or the app tour is running.
  useEffect(() => {
    const ob = data.settings.onboarding
    if (!enabled || seen.includes(id) || ob === 'start' || ob === 'habits' || ob === 'tour') return
    const t = setTimeout(() => setI(0), 700)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, enabled])

  useEffect(() => {
    replayers.set(id, () => setI(0))
    return () => {
      replayers.delete(id)
    }
  }, [id])

  // Light up the step's element and bring it into view. Keyed on the step's
  // target (a string), not the steps array: the page re-renders on every
  // key press, and re-scrolling then would yank the page while typing.
  const target = i == null ? undefined : steps[i]?.target
  useEffect(() => {
    if (i == null || !target) return
    const el = document.querySelector<HTMLElement>(`[data-tip="${target}"]`)
    if (!el) return
    el.setAttribute('data-tip-active', '')
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' })
    return () => el.removeAttribute('data-tip-active')
  }, [i, target])

  const close = useCallback(() => {
    setI(null)
    const now = getData().settings.tipsSeen ?? []
    if (!now.includes(id)) actions.updateSettings({ tipsSeen: [...now, id].slice(-50) })
  }, [id])

  // Starting to type means the person has got it: step out of the way.
  useEffect(() => {
    if (i == null) return
    const onFocus = (e: FocusEvent) => {
      const el = e.target as HTMLElement | null
      if (el?.matches('input, textarea, select, [contenteditable="true"]') && !el.closest('[data-feature-tour]')) close()
    }
    document.addEventListener('focusin', onFocus)
    return () => document.removeEventListener('focusin', onFocus)
  }, [i, close])

  if (i == null) return null
  const step = steps[i]
  const last = i === steps.length - 1
  return (
    <>
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 h-72 bg-gradient-to-t from-bg via-bg/80 to-transparent lg:hidden" aria-hidden />
      <div role="dialog" data-feature-tour="" aria-labelledby={`tip-${id}`} className="fixed inset-x-3 bottom-[calc(72px+env(safe-area-inset-bottom))] z-40 mx-auto max-w-md lg:inset-x-auto lg:bottom-8 lg:right-8 lg:w-[380px]">
        <div key={i} className="rounded-[22px] border border-done/30 bg-surface/95 p-4 shadow-[0_24px_60px_-20px_rgb(0_0_0/0.9),0_0_44px_-16px_rgb(var(--done)/0.6)] backdrop-blur-xl motion-safe:animate-fadeUp">
          <div className="flex items-center gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-done/15 text-done shadow-[0_0_20px_-6px_rgb(var(--done)/0.7)]">
              <Lightbulb className="size-[18px]" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              {steps.length > 1 && (
                <div className="text-[12px] font-medium tabular-nums text-faint">
                  {i + 1} of {steps.length}
                </div>
              )}
              <h2 id={`tip-${id}`} className="text-[16px] font-semibold leading-tight">
                {step.title}
              </h2>
            </div>
            {!last && (
              <button type="button" onClick={close} className="-mr-1 h-10 shrink-0 rounded-lg px-2 text-[13px] text-muted hover:text-text">
                Skip
              </button>
            )}
          </div>
          <p className="mt-2.5 text-[14.5px] leading-relaxed text-muted">{step.text}</p>
          <div className="mt-3.5 flex items-center gap-3">
            {steps.length > 1 ? (
              <div className="flex flex-1 gap-1" aria-hidden>
                {steps.map((_, k) => (
                  <span key={k} className={cx('h-1 flex-1 rounded-full transition-colors duration-300', k <= i ? 'bg-done' : 'bg-surface2')} />
                ))}
              </div>
            ) : (
              <span className="flex-1" />
            )}
            {i > 0 && (
              <Button size="sm" variant="ghost" onClick={() => setI(i - 1)}>
                Back
              </Button>
            )}
            <Button size="sm" variant="done" onClick={() => (last ? close() : setI(i + 1))} className="shrink-0">
              {last ? 'Got it' : 'Next'}
              {!last && <ArrowRight className="size-4" aria-hidden />}
            </Button>
          </div>
        </div>
      </div>
    </>
  )
}
