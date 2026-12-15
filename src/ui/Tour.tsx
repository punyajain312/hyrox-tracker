// Guided tour of the real app after onboarding: it opens each main page in
// turn, lights up its tab, and explains it in a card above the tab bar.
// Shown while settings.onboarding is 'tour'; replayable from Settings.
import { ArrowRight, BarChart3, CalendarDays, Check, Dumbbell, Footprints, Home, ListChecks, Settings as Cog, Sparkles, type LucideIcon } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { trainingOn } from '../lib/logic'
import { navigate } from '../lib/router'
import { actions, useData } from '../lib/store'
import { Button, cx } from './index'

type Step = { to: string; title: string; text: string; icon: LucideIcon; training?: true }

const ALL_STEPS: Step[] = [
  { to: '/', title: 'Home', icon: Home, text: 'Your day at a glance. The ring fills as you tick habits, with water, sleep and your week underneath.' },
  { to: '/habits', title: 'Habits', icon: ListChecks, text: 'Tick habits off and watch your streaks grow. Add more any time, from templates or your own.' },
  { to: '/workouts', title: 'Workouts', icon: Dumbbell, training: true, text: 'Your training week. Open a day to start the session; HYROX rounds have a built-in timer. Plan and Race prep live here too.' },
  { to: '/running', title: 'Running', icon: Footprints, training: true, text: 'Log a run with distance and time. Pace, weekly totals and personal bests are worked out for you.' },
  { to: '/analytics', title: 'Analytics', icon: BarChart3, text: 'Your weekly report, habit consistency, training trends and the badges you earn along the way.' },
  { to: '/calendar', title: 'Calendar', icon: CalendarDays, text: 'Every day coloured by how it went. Tap a day to see it or fill in what you missed.' },
  { to: '/settings', title: 'Settings', icon: Cog, text: 'Profile, goals, reminders, a partner to keep you on track, and your account. Workouts and running can be switched on here. You can replay this tour from here too.' },
]

export function Tour() {
  const data = useData()
  const [i, setI] = useState(0)
  const STEPS = useMemo(() => ALL_STEPS.filter((s) => !s.training || trainingOn(data)), [data])
  const finale = i >= STEPS.length

  useEffect(() => {
    document.documentElement.dataset.tour = ''
    return () => {
      delete document.documentElement.dataset.tour
    }
  }, [])
  // Keyed on the step's page (a string): STEPS is rebuilt whenever data
  // changes, and re-running this would jump to the top on every tick.
  const to = finale ? null : STEPS[i]?.to ?? null
  useEffect(() => {
    if (!to) return
    navigate(to, { replace: true })
    window.scrollTo({ top: 0 })
  }, [to])

  const end = () => {
    actions.setOnboarding('done')
    navigate('/', { replace: true })
    window.scrollTo({ top: 0 })
  }

  if (finale) {
    const name = data.settings.name.trim()
    const habits = data.habits.filter((h) => !h.archived).length
    return (
      <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur-sm sm:items-center" role="dialog" aria-modal="true" aria-labelledby="tour-done">
        <div className="relative w-full max-w-sm overflow-hidden rounded-[26px] border border-done/30 bg-surface p-6 text-center shadow-[0_0_60px_-12px_rgb(var(--done)/0.55)] motion-safe:animate-fadeUp">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-[radial-gradient(70%_80%_at_50%_0%,rgb(var(--done)/0.25),transparent_70%)]" aria-hidden />
          <div className="relative mx-auto flex size-16 items-center justify-center rounded-2xl bg-done text-[#04170f] shadow-[0_0_40px_-4px_rgb(var(--done)/0.8)]">
            <Check className="size-8" strokeWidth={3} aria-hidden />
          </div>
          <h2 id="tour-done" className="relative mt-5 text-[24px] font-semibold tracking-tight">
            You’re all set{name ? `, ${name}` : ''}
          </h2>
          <ul className="relative mt-4 space-y-2.5 text-left text-[14px] text-muted">
            <li className="flex gap-2.5">
              <Sparkles className="mt-0.5 size-4 shrink-0 text-done" aria-hidden />
              {habits ? `Tick your ${habits} ${habits === 1 ? 'habit' : 'habits'} on Home as you go through the day.` : 'Add your first habit from the Habits page when you are ready.'}
            </li>
            {trainingOn(data) ? (
              <li className="flex gap-2.5">
                <Sparkles className="mt-0.5 size-4 shrink-0 text-done" aria-hidden />
                Start today’s training from Workouts.
              </li>
            ) : (
              <li className="flex gap-2.5">
                <Sparkles className="mt-0.5 size-4 shrink-0 text-done" aria-hidden />
                Invite a friend as your partner to keep each other on track.
              </li>
            )}
            <li className="flex gap-2.5">
              <Sparkles className="mt-0.5 size-4 shrink-0 text-done" aria-hidden />
              Replay this tour any time from Settings.
            </li>
          </ul>
          <Button variant="done" size="lg" className="relative mt-6 w-full" onClick={end}>
            Start my day
          </Button>
        </div>
      </div>
    )
  }

  const step = STEPS[i]
  const Icon = step.icon
  return (
    <>
      {/* Fades the page behind the card on phones, under the tab bar. */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 h-80 bg-gradient-to-t from-bg via-bg/85 to-transparent lg:hidden" aria-hidden />
      <div
        role="dialog"
        aria-labelledby="tour-title"
        aria-describedby="tour-text"
        className="fixed inset-x-3 bottom-[calc(72px+env(safe-area-inset-bottom))] z-40 mx-auto max-w-md lg:inset-x-auto lg:bottom-8 lg:right-8 lg:w-[380px]"
      >
        <div key={i} className="rounded-[22px] border border-done/30 bg-surface/95 p-4 shadow-[0_24px_60px_-20px_rgb(0_0_0/0.9),0_0_44px_-16px_rgb(var(--done)/0.6)] backdrop-blur-xl motion-safe:animate-fadeUp">
          <div className="flex items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-done/15 text-done shadow-[0_0_20px_-6px_rgb(var(--done)/0.7)]">
              <Icon className="size-5" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-[12px] font-medium tabular-nums text-faint">
                {i + 1} of {STEPS.length}
              </div>
              <h2 id="tour-title" className="text-[17px] font-semibold leading-tight">
                {step.title}
              </h2>
            </div>
            <button type="button" onClick={end} className="-mr-1 h-10 shrink-0 rounded-lg px-2 text-[13px] text-muted hover:text-text">
              Skip tour
            </button>
          </div>
          <p id="tour-text" className="mt-3 text-[14.5px] leading-relaxed text-muted">
            {step.text}
          </p>
          <div className="mt-4 flex items-center gap-3">
            <div className="flex flex-1 gap-1" aria-hidden>
              {STEPS.map((s, k) => (
                <span key={s.to} className={cx('h-1 flex-1 rounded-full transition-colors duration-300', k <= i ? 'bg-done' : 'bg-surface2')} />
              ))}
            </div>
            {i > 0 && (
              <Button size="sm" variant="ghost" onClick={() => setI(i - 1)}>
                Back
              </Button>
            )}
            <Button size="sm" variant="done" onClick={() => setI(i + 1)} className="shrink-0">
              {i === STEPS.length - 1 ? 'Finish' : 'Next'}
              <ArrowRight className="size-4" aria-hidden />
            </Button>
          </div>
        </div>
      </div>
    </>
  )
}
