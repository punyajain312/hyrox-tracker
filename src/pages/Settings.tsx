import { Bell, CalendarRange, ChevronRight, Compass, Dumbbell, HardDrive, ListChecks, Sparkles, SunMoon, Target, UserRound, UsersRound } from 'lucide-react'
import { useMemo } from 'react'
import type { PageProps } from '../App'
import { formatLong, startOfWeek, today, WEEKDAYS_SHORT, weekdayOf } from '../lib/dates'
import { longRunKm, monthKm, planWeek, trainingOn, weekKm } from '../lib/logic'
import { actions, getData, toast, useData } from '../lib/store'
import type { Settings as SettingsT } from '../lib/types'
import * as units from '../lib/units'
import { Button, cx, DateTimeInput, Field, Input, PageHeader, ProgressBar, Segmented, Switch } from '../ui'
import { DataSection } from './settings/DataSection'
import { FieldGroup, LinkButton, NumberSetting, SettingsCard, useDraft } from './settings/fields'
import { RemindersSection } from './settings/RemindersSection'
import { AccountRow } from './settings/AccountRow'

const save = (patch: Partial<SettingsT>) => actions.updateSettings(patch)

// Settings is a short, grouped list (like iPhone Settings). Each row opens
// its own page at #/settings/<section>.
const SECTIONS = {
  profile: { title: 'Profile', icon: UserRound, tint: 'bg-workout/15 text-workout' },
  goals: { title: 'Goals and targets', icon: Target, tint: 'bg-done/15 text-done' },
  plan: { title: 'Training plan', icon: CalendarRange, tint: 'bg-workout/15 text-workout' },
  reminders: { title: 'Reminders', icon: Bell, tint: 'bg-remind/15 text-remind' },
  appearance: { title: 'Appearance and units', icon: SunMoon, tint: 'bg-surface2 text-text' },
  data: { title: 'Backup and data', icon: HardDrive, tint: 'bg-surface2 text-text' },
} as const
type SectionId = keyof typeof SECTIONS

export default function Settings({ params }: PageProps) {
  const id = params.section as SectionId | undefined
  if (id && SECTIONS[id]) return <SectionPage id={id} />
  if (id) {
    return (
      <div className="py-16 text-center">
        <p className="text-muted">That settings page does not exist.</p>
        <a href="#/settings" className="mt-3 inline-block text-workout">
          Back to Settings
        </a>
      </div>
    )
  }
  return <SettingsHome />
}

function SettingsHome() {
  const data = useData()
  const s = data.settings
  const training = trainingOn(data)
  const enabled = data.reminders.filter((r) => r.enabled && (training || (r.category !== 'gym' && r.category !== 'run'))).length
  const summary: Record<SectionId, string> = {
    profile: s.name ? s.name : 'Add your name',
    goals: `${s.dailyTargetPct}% a day · ${units.water(s.waterTargetMl)} water${training ? ` · ${units.distance(s.weeklyRunGoalKm, s, 0)} a week` : ''}`,
    plan: `Week ${planWeek(data, today())} · ${data.week.filter((d) => d.sessionIds.length).length} training days`,
    reminders: !s.notificationsEnabled ? 'Notifications off' : `${enabled} on`,
    appearance: `${s.theme === 'dark' ? 'Dark' : s.theme === 'light' ? 'Light' : 'System'} · ${s.distanceUnit} · ${s.weightUnit}`,
    data: 'Backup, export, restore',
  }
  const group = (ids: SectionId[]) => (
    <div className="card divide-y divide-line overflow-hidden p-0">
      {ids.map((id) => {
        const { title, icon: Icon, tint } = SECTIONS[id]
        return (
          <a key={id} href={`#/settings/${id}`} className="flex min-h-[60px] items-center gap-3.5 px-4 py-3 transition-colors hover:bg-surface2/60 active:bg-surface2">
            <span className={cx('flex size-9 shrink-0 items-center justify-center rounded-xl', tint)}>
              <Icon className="size-[18px]" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-medium">{title}</span>
              <span className="block truncate text-[13px] text-muted">{summary[id]}</span>
            </span>
            <ChevronRight className="size-5 shrink-0 text-faint" aria-hidden />
          </a>
        )
      })}
    </div>
  )
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Settings" />
      <AccountRow />
      <div className="mt-6 space-y-6">
        {group(training ? ['profile', 'goals', 'plan', 'reminders'] : ['profile', 'goals', 'reminders'])}
        {group(['appearance', 'data'])}
        <div className="card overflow-hidden p-0">
          <div className="flex min-h-[60px] items-center gap-3.5 px-4 py-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-workout/15 text-workout">
              <Dumbbell className="size-[18px]" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-medium">Workouts and running</span>
              <span className="block text-[13px] text-muted">{training ? 'Training plan, workouts, runs and race prep' : 'Off: Stride is just your habit tracker'}</span>
            </span>
            <Switch
              checked={training}
              onChange={(v) => {
                actions.setTraining(v)
                toast(v ? 'Workouts and Running are back in the tab bar' : 'Training hidden. Your workouts and runs are kept.', 'success')
              }}
              label="Workouts and running"
            />
          </div>
        </div>
        <div className="card divide-y divide-line overflow-hidden p-0">
          <a href="#/partner" className="flex min-h-[60px] items-center gap-3.5 px-4 py-3 transition-colors hover:bg-surface2/60 active:bg-surface2">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-workout/15 text-workout">
              <UsersRound className="size-[18px]" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-medium">Partner</span>
              <span className="block truncate text-[13px] text-muted">Keep each other on track with a friend</span>
            </span>
            <ChevronRight className="size-5 shrink-0 text-faint" aria-hidden />
          </a>
          <a href="#/habits/templates" className="flex min-h-[60px] items-center gap-3.5 px-4 py-3 transition-colors hover:bg-surface2/60 active:bg-surface2">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-done/15 text-done">
              <Sparkles className="size-[18px]" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-medium">Habit templates</span>
              <span className="block truncate text-[13px] text-muted">75-day challenge, Monk mode, Glow up and more</span>
            </span>
            <ChevronRight className="size-5 shrink-0 text-faint" aria-hidden />
          </a>
          <button type="button" onClick={() => actions.setOnboarding('tour')} className="flex min-h-[60px] w-full items-center gap-3.5 px-4 py-3 text-left transition-colors hover:bg-surface2/60 active:bg-surface2">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-workout/15 text-workout">
              <Compass className="size-[18px]" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-medium">App tour</span>
              <span className="block truncate text-[13px] text-muted">A quick walk through every page</span>
            </span>
            <ChevronRight className="size-5 shrink-0 text-faint" aria-hidden />
          </button>
        </div>
      </div>
      <p className="mt-8 text-center text-xs text-faint">
        Stride · your data is saved on this device{s.name ? `, ${s.name}` : ''}.
        <br />
        <a href="#/privacy" className="mt-1 inline-block py-2 underline-offset-2 hover:underline">
          Privacy policy
        </a>
        {' · '}
        <a href="#/terms" className="inline-block py-2 underline-offset-2 hover:underline">
          Terms
        </a>
      </p>
    </div>
  )
}

function SectionPage({ id }: { id: SectionId }) {
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={SECTIONS[id].title} backTo="/settings" />
      <div className="space-y-3 [&_.mt-7]:mt-0 [&>section:only-child>h2:first-child]:hidden [&>section:only-child>h2:first-child~div]:mt-0 [&>section:only-child>div:first-child>h2]:hidden">
        {id === 'profile' && <ProfileCard />}
        {id === 'goals' && (
          <>
            <DailyTargetsCard />
            {trainingOn(getData()) && <RunningGoalsCard />}
          </>
        )}
        {id === 'plan' && <TrainingPlanCard />}
        {id === 'reminders' && <RemindersSection />}
        {id === 'appearance' && <AppearanceCard />}
        {id === 'data' && <DataSection />}
      </div>
    </div>
  )
}

// ------------------------------------------------------------------- profile

function ProfileCard() {
  const name = useData().settings.name
  // Saved as typed (trimming mid-edit would eat the space before a surname), tidied on blur.
  const [draft, set, flush] = useDraft(name, (v) => save({ name: v }))
  const done = () => {
    flush()
    if (draft !== draft.trim()) save({ name: draft.trim() })
  }
  return (
    <SettingsCard title="Profile">
      <Field label="Name or nickname" hint="Used in your greeting on Home.">
        <Input value={draft} onChange={(e) => set(e.target.value)} onBlur={done} placeholder="Your name" maxLength={40} autoComplete="nickname" />
      </Field>
    </SettingsCard>
  )
}

// ---------------------------------------------------------------- appearance

function AppearanceCard() {
  const s = useData().settings
  return (
    <SettingsCard title="Appearance and units">
      <FieldGroup label="Theme" hint={s.theme === 'system' ? 'Follows your device’s light or dark setting.' : undefined}>
        <Segmented
          label="Theme"
          value={s.theme}
          onChange={(theme) => save({ theme })}
          options={[
            { value: 'dark', label: 'Dark' },
            { value: 'light', label: 'Light' },
            { value: 'system', label: 'System' },
          ]}
          className="w-full"
        />
      </FieldGroup>
      <div className="grid gap-4 sm:grid-cols-2">
        <FieldGroup label="Distance">
          <Segmented
            label="Distance unit"
            value={s.distanceUnit}
            onChange={(distanceUnit) => save({ distanceUnit })}
            options={[
              { value: 'km', label: 'Kilometres' },
              { value: 'mi', label: 'Miles' },
            ]}
            className="w-full"
          />
        </FieldGroup>
        <FieldGroup label="Weight">
          <Segmented
            label="Weight unit"
            value={s.weightUnit}
            onChange={(weightUnit) => save({ weightUnit })}
            options={[
              { value: 'kg', label: 'Kilograms' },
              { value: 'lb', label: 'Pounds' },
            ]}
            className="w-full"
          />
        </FieldGroup>
      </div>
      <p className="text-xs text-faint">Units only change how numbers are shown. Saved values are not converted or rounded.</p>
    </SettingsCard>
  )
}

// ------------------------------------------------------------- daily targets

function DailyTargetsCard() {
  const s = useData().settings
  const [pct, setPct, flushPct] = useDraft(s.dailyTargetPct, (v) => save({ dailyTargetPct: v }), (v) => v >= 50 && v <= 100, 350)
  return (
    <SettingsCard title="Daily targets">
      <div>
        <div className="mb-1.5 flex items-baseline justify-between gap-3">
          <label htmlFor="daily-target" className="text-[13px] font-medium text-muted">
            A good day
          </label>
          <span className="text-lg font-semibold tabular-nums">{pct}%</span>
        </div>
        <input
          id="daily-target"
          type="range"
          min={50}
          max={100}
          step={5}
          value={pct}
          onChange={(e) => setPct(Number(e.target.value))}
          onPointerUp={flushPct}
          onKeyUp={flushPct}
          onBlur={flushPct}
          className="h-11 w-full cursor-pointer accent-done"
          aria-valuetext={`${pct}% of scheduled habits`}
        />
        <div className="flex justify-between text-[11px] tabular-nums text-faint" aria-hidden>
          <span>50%</span>
          <span>100%</span>
        </div>
        <p className="mt-2 text-xs text-faint">A day counts toward your consistency streak when you finish at least this share of its scheduled habits. Days with nothing scheduled never break it.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <NumberSetting label="Water target" unit="ml" value={s.waterTargetMl} onCommit={(v) => save({ waterTargetMl: Math.round(v) })} min={250} max={10000} step={250} hint={`That is ${units.water(s.waterTargetMl)} a day.`} />
        <NumberSetting label="Water step" unit="ml" value={s.waterStepMl} onCommit={(v) => save({ waterStepMl: Math.round(v) })} min={50} max={2000} step={50} hint="Added or removed by each + or − tap." />
        <NumberSetting label="Sleep target" unit="h" value={s.sleepTargetHours} onCommit={(v) => save({ sleepTargetHours: v })} min={3} max={14} step={0.5} decimals={1} hint="Nights at or above this count as good sleep." />
      </div>
      <LinkButton href="#/habits" icon={<ListChecks className="size-4" aria-hidden />}>
        Edit habits and their targets
      </LinkButton>
    </SettingsCard>
  )
}

// ------------------------------------------------------------- running goals

function RunningGoalsCard() {
  const data = useData()
  const s = data.settings
  const unit = s.distanceUnit
  const shown = (km: number) => Math.round(units.distanceValue(km, s) * 10) / 10
  const now = today()
  const week = useMemo(() => weekKm(data, now), [data, now])
  const month = useMemo(() => monthKm(data, now), [data, now])
  return (
    <SettingsCard title="Running goals" description={`Entered in ${unit === 'km' ? 'kilometres' : 'miles'}; change this under Units.`}>
      <div className="grid gap-4 sm:grid-cols-2">
        <NumberSetting label="Weekly distance" unit={unit} value={shown(s.weeklyRunGoalKm)} onCommit={(v) => save({ weeklyRunGoalKm: units.distanceToKm(v, s) })} min={0} max={500} step={1} decimals={1} />
        <NumberSetting label="Monthly distance" unit={unit} value={shown(s.monthlyRunGoalKm)} onCommit={(v) => save({ monthlyRunGoalKm: units.distanceToKm(v, s) })} min={0} max={2000} step={5} decimals={1} />
      </div>
      <div className="space-y-3">
        <GoalProgress label="This week" km={week} goal={s.weeklyRunGoalKm} s={s} />
        <GoalProgress label="This month" km={month} goal={s.monthlyRunGoalKm} s={s} />
      </div>
    </SettingsCard>
  )
}

function GoalProgress({ label, km, goal, s }: { label: string; km: number; goal: number; s: SettingsT }) {
  const pct = goal > 0 ? (km / goal) * 100 : 0
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between text-xs">
        <span className="text-muted">{label}</span>
        <span className="tabular-nums text-text">
          {units.distance(km, s, 1)}
          {goal > 0 && <span className="text-faint"> of {units.distance(goal, s, 1)}</span>}
        </span>
      </div>
      <ProgressBar value={pct} tone="workout" className="h-1.5" label={`${label}: ${Math.round(pct)}% of goal`} />
    </div>
  )
}

// ------------------------------------------------------------- training plan

function TrainingPlanCard() {
  const data = useData()
  const s = data.settings
  const now = today()
  const week = planWeek(data, now)
  const started = s.planStart <= now
  const longRun = data.templates.find((t) => t.progressionKm?.length)
  const km = longRun ? longRunKm(data, longRun, now) : null
  const thisMonday = startOfWeek(now)

  const setStart = (value: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return
    const monday = startOfWeek(value)
    save({ planStart: monday })
    if (monday !== value) toast(`Moved to ${formatLong(monday)}, the Monday of that week`)
  }

  return (
    <SettingsCard title="Training plan" className="mt-3">
      <div className="space-y-5">
        <div className="space-y-4">
          <Field label="Plan start (week 1)" hint="Week 1 starts on a Monday. Any date you pick moves to the Monday of its week.">
            <DateTimeInput type="date" value={s.planStart} onChange={setStart} />
          </Field>
          <div className="rounded-xl border border-line bg-surface2/50 px-4 py-3">
            {started ? (
              <>
                <div className="text-[15px] font-medium">You are in week {week} of the plan</div>
                {longRun?.progressionKm && km != null && (
                  <div className="mt-0.5 text-sm text-muted">
                    This week’s long run: {units.distance(km, s, 1)} (week {((week - 1) % longRun.progressionKm.length) + 1} of the {longRun.progressionKm.length}-week progression)
                  </div>
                )}
              </>
            ) : (
              <div className="text-[15px] font-medium">The plan starts on {formatLong(s.planStart)}</div>
            )}
          </div>
          {s.planStart !== thisMonday && (
            <Button className="w-full" onClick={() => save({ planStart: thisMonday })} icon={<CalendarRange className="size-4" aria-hidden />}>
              Restart from this week
            </Button>
          )}
        </div>
        <div>
          <div className="mb-1.5 text-[13px] font-medium text-muted">Weekly schedule</div>
          <ul className="divide-y divide-line rounded-xl border border-line">
            {data.week.map((day) => {
              const titles = day.sessionIds.map((id) => data.templates.find((t) => t.id === id)?.title).filter(Boolean)
              const rest = titles.length === 0
              return (
                <li key={day.weekday} className="flex items-baseline gap-3 px-3 py-2 text-sm">
                  <span className={cx('w-9 shrink-0 font-medium', day.weekday === weekdayOf(now) && 'text-done')}>{WEEKDAYS_SHORT[day.weekday]}</span>
                  <span className={cx('min-w-0 flex-1 truncate', rest ? 'text-faint' : 'text-text')}>{day.label || (rest ? 'Rest' : titles.join(' + '))}</span>
                </li>
              )
            })}
          </ul>
          <a href="#/workouts/plan" className="mt-3 flex min-h-11 w-full items-center justify-center rounded-xl border border-line bg-surface2 px-4 py-2 text-center text-[15px] font-medium leading-snug text-text transition hover:border-faint/60 active:scale-[.98]">
            Edit schedule and exercises
          </a>
        </div>
      </div>
    </SettingsCard>
  )
}
