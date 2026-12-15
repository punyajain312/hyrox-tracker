// First-run setup after creating an account (or choosing to go without one):
// 1. name and units, 2. habits from templates, 3. a guided tour (ui/Tour.tsx).
// Progress lives in settings.onboarding, so it resumes if the app is closed.
import { ArrowLeft, ArrowRight } from 'lucide-react'
import { useState } from 'react'
import { navigate } from '../lib/router'
import { report } from '../lib/telemetry'
import { actions, toast, useData } from '../lib/store'
import { trainingOn } from '../lib/logic'
import { Button, cx, Segmented, Switch } from '../ui'
import { AppMark } from './Account'
import { TemplatePicker } from './habits/TemplatePicker'

const STEPS = ['You', 'Habits', 'Tour'] as const

function Progress({ step }: { step: number }) {
  return (
    <div className="flex items-center gap-2" aria-label={`Step ${step + 1} of ${STEPS.length}: ${STEPS[step]}`}>
      {STEPS.map((s, i) => (
        <span key={s} className={cx('h-1.5 flex-1 rounded-full transition-colors duration-500', i <= step ? 'bg-done shadow-[0_0_12px_rgb(var(--done)/0.6)]' : 'bg-surface2')} />
      ))}
    </div>
  )
}

export default function Onboarding() {
  const data = useData()
  const s = data.settings
  const [step, setStep] = useState<0 | 1>(0)
  const [name, setName] = useState(s.name)
  const [selected, setSelected] = useState<string[]>([])
  const training = trainingOn(data)

  const skip = () => {
    report('onboarding_skipped')
    actions.setOnboarding('done')
    navigate('/', { replace: true })
  }
  const next = () => {
    actions.updateSettings({ name: name.trim().slice(0, 40) })
    setStep(1)
    window.scrollTo({ top: 0 })
  }
  const finish = () => {
    const added = selected.length ? actions.addHabitTemplates(selected) : 0
    if (added) toast(`Added ${added} ${added === 1 ? 'habit' : 'habits'}`, 'success')
    actions.setOnboarding('tour')
    navigate('/', { replace: true })
    window.scrollTo({ top: 0 })
  }

  return (
    <div className="relative min-h-dvh overflow-x-hidden">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[460px] bg-[radial-gradient(60%_60%_at_50%_0%,rgb(var(--done)/0.16),transparent_70%)]" aria-hidden />
      <div className="relative mx-auto max-w-xl px-4 pb-40 pt-[max(1rem,env(safe-area-inset-top))] sm:px-6">
        <div className="flex h-11 items-center gap-3">
          {step === 1 ? (
            <button type="button" onClick={() => setStep(0)} aria-label="Back" className="-ml-2 inline-flex size-11 items-center justify-center rounded-xl text-muted hover:text-text">
              <ArrowLeft className="size-5" aria-hidden />
            </button>
          ) : (
            <span className="size-11 -ml-2" />
          )}
          <div className="flex-1">
            <Progress step={step} />
          </div>
          <button type="button" onClick={skip} className="-mr-2 h-11 rounded-xl px-2 text-sm text-muted hover:text-text">
            Skip
          </button>
        </div>

        {step === 0 ? (
          <div key="you" className="motion-safe:animate-fadeUp">
            <div className="mt-8">
              <AppMark />
            </div>
            <h1 className="mt-8 text-center text-[30px] font-semibold leading-[1.1] tracking-tight">Welcome to Stride</h1>
            <p className="mx-auto mt-3 max-w-sm text-center text-[15px] text-muted">Build habits that stick, one day at a time. Two quick steps, then a short tour.</p>

            <div className="mt-9 space-y-6">
              <label className="block">
                <span className="mb-2 block text-[13px] font-medium text-muted">What should we call you?</span>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your first name"
                  autoComplete="given-name"
                  maxLength={40}
                  className="h-[52px] w-full rounded-2xl border border-line bg-surface px-4 text-base text-text outline-none transition placeholder:text-faint focus:border-done/60 focus:shadow-[0_0_0_4px_rgb(var(--done)/0.12)]"
                />
              </label>
              <div className="card flex items-center gap-3 p-4">
                <div className="min-w-0 flex-1">
                  <div className="text-[15px] font-medium">Also track workouts and runs</div>
                  <div className="mt-0.5 text-[13px] text-muted">A weekly training plan, gym sessions and running. You can change this later in Settings.</div>
                </div>
                <Switch checked={training} onChange={(v) => actions.updateSettings({ training: v })} label="Also track workouts and runs" />
              </div>
              {training && (
              <div className="grid grid-cols-2 gap-3 motion-safe:animate-fadeUp">
                <div className="min-w-0">
                  <span className="mb-2 block text-[13px] font-medium text-muted">Distance</span>
                  <Segmented
                    label="Distance unit"
                    value={s.distanceUnit}
                    onChange={(v) => actions.updateSettings({ distanceUnit: v })}
                    options={[
                      { value: 'km', label: 'km' },
                      { value: 'mi', label: 'miles' },
                    ]}
                    className="grid w-full grid-cols-2"
                  />
                </div>
                <div className="min-w-0">
                  <span className="mb-2 block text-[13px] font-medium text-muted">Weights</span>
                  <Segmented
                    label="Weight unit"
                    value={s.weightUnit}
                    onChange={(v) => actions.updateSettings({ weightUnit: v })}
                    options={[
                      { value: 'kg', label: 'kg' },
                      { value: 'lb', label: 'lb' },
                    ]}
                    className="grid w-full grid-cols-2"
                  />
                </div>
              </div>
              )}
            </div>
          </div>
        ) : (
          <div key="habits" className="motion-safe:animate-fadeUp">
            <h1 className="mt-6 text-[28px] font-semibold leading-[1.15] tracking-tight">{name.trim() ? `${name.trim()}, build your routine` : 'Build your routine'}</h1>
            <p className="mt-2 text-[15px] text-muted">Start from a routine or pick habits one by one. You can edit or remove any of them later.</p>
            <div className="mt-6">
              <TemplatePicker data={data} selected={selected} onChange={setSelected} />
            </div>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="fixed inset-x-0 bottom-0 z-30 bg-gradient-to-t from-bg via-bg/95 to-bg/0 pb-[max(1rem,env(safe-area-inset-bottom))] pt-8">
        <div className="mx-auto max-w-xl px-4 sm:px-6">
          {step === 0 ? (
            <Button variant="done" size="lg" className="w-full shadow-[0_10px_40px_-10px_rgb(var(--done)/0.7)]" onClick={next}>
              Continue
              <ArrowRight className="size-4" aria-hidden />
            </Button>
          ) : (
            <>
              <Button variant="done" size="lg" className="w-full shadow-[0_10px_40px_-10px_rgb(var(--done)/0.7)]" onClick={finish}>
                {selected.length ? `Add ${selected.length} ${selected.length === 1 ? 'habit' : 'habits'}` : 'Continue with no habits'}
                <ArrowRight className="size-4" aria-hidden />
              </Button>
              <p className="mt-2 text-center text-xs text-faint">{selected.length ? 'Then a quick tour of the app.' : 'You can add habits any time from the Habits page.'}</p>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
