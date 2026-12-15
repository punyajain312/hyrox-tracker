import { CalendarRange, ListChecks } from 'lucide-react'
import { useMemo } from 'react'
import type { PageProps } from '../App'
import { formatLong, startOfWeek, today, WEEKDAYS_SHORT, weekdayOf } from '../lib/dates'
import { longRunKm, monthKm, planWeek, weekKm } from '../lib/logic'
import { actions, toast, useData } from '../lib/store'
import type { Settings as SettingsT } from '../lib/types'
import * as units from '../lib/units'
import { Button, cx, Field, Input, PageHeader, ProgressBar, Segmented } from '../ui'
import { DataSection } from './settings/DataSection'
import { FieldGroup, LinkButton, NumberSetting, SettingsCard, useDraft } from './settings/fields'
import { RemindersSection } from './settings/RemindersSection'
import { SyncSection } from './settings/SyncSection'

const save = (patch: Partial<SettingsT>) => actions.updateSettings(patch)

export default function Settings(_props: PageProps) {
  return (
    <div>
      <PageHeader title="Settings" subtitle="Your profile, goals, plan, reminders and data." />
      <SyncSection />
      <div className="h-3" />
      {/* Two independent columns on desktop, so a short card is not stretched to match its neighbour. */}
      <div className="grid items-start gap-3 lg:grid-cols-2">
        <div className="space-y-3">
          <ProfileCard />
          <DailyTargetsCard />
        </div>
        <div className="space-y-3">
          <AppearanceCard />
          <RunningGoalsCard />
        </div>
      </div>
      <TrainingPlanCard />
      <RemindersSection />
      <DataSection />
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
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-4">
          <Field label="Plan start (week 1)" hint="Week 1 starts on a Monday. Any date you pick moves to the Monday of its week.">
            <Input type="date" value={s.planStart} onChange={(e) => setStart(e.target.value)} />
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
            <Button onClick={() => save({ planStart: thisMonday })} icon={<CalendarRange className="size-4" aria-hidden />}>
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
          <div className="mt-3">
            <LinkButton href="#/workouts/plan">Edit weekly schedule and exercises</LinkButton>
          </div>
        </div>
      </div>
    </SettingsCard>
  )
}
