// Edit the weekly schedule and the sessions (exercises, rounds, run targets).
import { ArrowDown, ArrowUp, CalendarDays, ChevronRight, Info, Moon, Plus, Trash2 } from 'lucide-react'
import { useCallback, useMemo, useState } from 'react'
import type { PageProps } from '../App'
import { formatDuration, formatLong, today, WEEKDAYS, WEEKDAYS_SHORT } from '../lib/dates'
import { planWeek } from '../lib/logic'
import { actions, toast, uid, useData } from '../lib/store'
import { STATIONS } from '../lib/defaults'
import type { AppData, DayPlan, RunType, SessionKind, SessionTemplate, StationId, Weekday } from '../lib/types'
import { distance, distanceToKm, distanceValue } from '../lib/units'
import { Badge, Button, confirm, cx, Field, IconButton, Input, NumberStepper, PageHeader, Section, Segmented, Select, Sheet, Textarea } from '../ui'
import { KIND_LABEL, KindIcon, KindTile, LinkButton, REPS_UNITS, RUN_TYPE_LABEL, RUN_TYPES, repsStep, type RepsUnit } from './workout/shared'
import { FeatureTour, TourButton } from '../ui/FeatureTour'

// A plain summary of what a session asks for (not tied to a date).
function templateSummary(t: SessionTemplate, s: AppData['settings']): string {
  if (t.kind === 'run') {
    if (t.runType === 'interval' && t.intervals) return `${t.intervals.count} × ${t.intervals.distanceM} m · ${formatDuration(t.intervals.recoveryS)} recovery`
    if (t.runType === 'long' && t.progressionKm?.length) return `${t.progressionKm.length}-week progression: ${t.progressionKm.map((k) => Math.round(distanceValue(k, s) * 10) / 10).join(', ')} ${s.distanceUnit}`
    if (t.targetMinutes) return `${t.targetMinutes[0]}–${t.targetMinutes[1]} min`
    return `${RUN_TYPE_LABEL[t.runType ?? 'other']} run`
  }
  if (t.kind === 'hyrox') return `${t.rounds ?? 3} rounds · ${t.exercises.length} stations · ${formatDuration(t.restBetweenRoundsS ?? 120)} rest`
  return `${t.exercises.length} ${t.exercises.length === 1 ? 'exercise' : 'exercises'}`
}

export default function WorkoutPlan(_props: PageProps) {
  const data = useData()
  const s = data.settings
  const now = today()
  const [day, setDay] = useState<DayPlan | null>(null)
  const [editing, setEditing] = useState<{ t: SessionTemplate; isNew: boolean } | null>(null)
  const closeDay = useCallback(() => setDay(null), [])
  const closeTpl = useCallback(() => setEditing(null), [])

  const usedOn = useMemo(() => {
    const m = new Map<string, Weekday[]>()
    for (const d of data.week) for (const id of d.sessionIds) m.set(id, [...(m.get(id) ?? []), d.weekday])
    return m
  }, [data])

  const started = s.planStart <= now
  const longRun = data.templates.find((t) => t.kind === 'run' && t.progressionKm?.length)

  const newSession = () =>
    setEditing({
      t: { id: uid(), kind: 'gym', title: '', purpose: '', exercises: [], steps: [] },
      isNew: true,
    })

  return (
    <>
      <PageHeader title="Training plan" subtitle="Your weekly schedule and the sessions in it" backTo="/workouts" actions={<TourButton id="plan" />} />
      <FeatureTour
        id="plan"
        steps={[
          { target: 'plan-week', title: 'Your week', text: 'Each day lists its sessions. Tap a day to change what is on it, or make it a rest day.' },
          { target: 'plan-sessions', title: 'Your sessions', text: 'Edit a session to change its exercises, sets, rounds and rest. Exercises that train a HYROX station have a Swap menu with other gym options.' },
        ]}
      />

      <div className="lg:grid lg:grid-cols-2 lg:items-start lg:gap-6">
        <div>
          {/* Plan start */}
          <div className="card p-4">
            <div className="flex items-start gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-workout/15 text-workout">
                <CalendarDays className="size-[18px]" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-[13px] text-muted">Plan start</div>
                <div className="text-[15px] font-semibold">{formatLong(s.planStart)}</div>
                <p className="mt-0.5 text-[13px] text-muted">
                  {started ? `You are in week ${planWeek(data, now)} of the plan.` : 'The plan has not started yet.'}
                  {longRun?.progressionKm && ` The long-run distances run for ${longRun.progressionKm.length} weeks, then repeat.`}
                </p>
              </div>
            </div>
            <LinkButton href="#/settings" className="mt-3 w-full sm:w-auto">
              Change in Settings
            </LinkButton>
          </div>

          <Section title="Weekly schedule" tip="plan-week">
            <ul className="flex flex-col gap-2">
              {data.week.map((d) => {
                const sessions = d.sessionIds.map((id) => data.templates.find((t) => t.id === id)).filter((t): t is SessionTemplate => Boolean(t))
                const rest = sessions.length === 0
                return (
                  <li key={d.weekday}>
                    <button
                      type="button"
                      onClick={() => setDay(d)}
                      className={cx('card flex w-full items-start gap-3 p-3 text-left transition-colors hover:border-faint/60 active:scale-[.995]', rest && 'bg-surface/50')}
                    >
                      <span className={cx('w-10 shrink-0 pt-0.5 text-sm font-semibold', rest ? 'text-faint' : 'text-text')}>{WEEKDAYS_SHORT[d.weekday]}</span>
                      <span className="min-w-0 flex-1">
                        <span className={cx('block text-[15px] font-medium', rest && 'text-muted')}>{d.label || (rest ? 'Rest day' : 'Training')}</span>
                        <span className="mt-1.5 flex flex-wrap gap-1.5">
                          {rest ? (
                            <Badge tone="rest">
                              <Moon className="size-3" aria-hidden /> Rest day
                            </Badge>
                          ) : (
                            sessions.map((t) => (
                              <Badge key={t.id} tone="workout">
                                <KindIcon kind={t.kind} className="size-3" /> {t.title}
                              </Badge>
                            ))
                          )}
                        </span>
                        {d.note && <span className="mt-1.5 block text-[13px] text-faint">{d.note}</span>}
                      </span>
                      <ChevronRight className="mt-1 size-4 shrink-0 text-faint" aria-hidden />
                    </button>
                  </li>
                )
              })}
            </ul>
          </Section>
        </div>

        <div className="lg:mt-0">
          <Section
            tip="plan-sessions"
            title="Sessions"
            className="lg:mt-0"
            action={
              <Button size="sm" icon={<Plus className="size-4" />} onClick={newSession} className="h-11">
                New session
              </Button>
            }
          >
            <p className="mb-3 flex items-start gap-2 text-[13px] text-muted">
              <Info className="mt-0.5 size-4 shrink-0 text-faint" aria-hidden />
              Changes apply to sessions you open from now on. Past logs keep what was done at the time.
            </p>
            {data.templates.length === 0 ? (
              <div className="card px-5 py-8 text-center">
                <div className="font-medium">No sessions yet</div>
                <p className="mt-1 text-sm text-muted">Create a session, then add it to a day in your weekly schedule.</p>
                <Button variant="primary" icon={<Plus className="size-4" />} onClick={newSession} className="mt-4">
                  New session
                </Button>
              </div>
            ) : (
              <ul className="flex flex-col gap-2">
                {data.templates.map((t) => {
                  const days = usedOn.get(t.id) ?? []
                  return (
                    <li key={t.id}>
                      <button
                        type="button"
                        onClick={() => setEditing({ t, isNew: false })}
                        className="card flex w-full items-start gap-3 p-3 text-left transition-colors hover:border-faint/60 active:scale-[.995]"
                      >
                        <KindTile kind={t.kind} />
                        <span className="min-w-0 flex-1">
                          <span className="block text-[15px] font-medium leading-snug">{t.title || 'Untitled session'}</span>
                          {t.purpose && <span className="mt-0.5 line-clamp-2 block text-[13px] text-muted">{t.purpose}</span>}
                          <span className="mt-1 block text-[13px] tabular-nums text-faint">{templateSummary(t, s)}</span>
                          <span className="mt-1.5 flex flex-wrap gap-1.5">
                            {days.length ? days.map((wd) => <Badge key={wd}>{WEEKDAYS_SHORT[wd]}</Badge>) : <Badge tone="rest">Not in your week</Badge>}
                          </span>
                        </span>
                        <ChevronRight className="mt-1 size-4 shrink-0 text-faint" aria-hidden />
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </Section>
        </div>
      </div>

      {day && <DaySheet key={day.weekday} day={day} templates={data.templates} onClose={closeDay} />}
      {editing && <TemplateEditor key={editing.t.id} initial={editing.t} isNew={editing.isNew} onClose={closeTpl} settings={s} />}
    </>
  )
}

// ---------------------------------------------------------------- one day

function DaySheet({ day, templates, onClose }: { day: DayPlan; templates: SessionTemplate[]; onClose: () => void }) {
  const [label, setLabel] = useState(day.label)
  const [note, setNote] = useState(day.note)
  const [ids, setIds] = useState<string[]>(day.sessionIds.filter((id) => templates.some((t) => t.id === id)))
  const toggle = (id: string) => setIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]))
  const save = () => {
    actions.setDayPlan({ weekday: day.weekday, label: label.trim() || (ids.length ? '' : 'Rest day'), note: note.trim(), sessionIds: ids })
    toast(`${WEEKDAYS[day.weekday]} saved`, 'success')
    onClose()
  }
  return (
    <Sheet
      open
      onClose={onClose}
      title={WEEKDAYS[day.weekday]}
      footer={
        <>
          <Button className="flex-1" onClick={onClose}>
            Cancel
          </Button>
          <Button className="flex-1" variant="primary" onClick={save}>
            Save
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Label" hint="A short name for the day, e.g. Lower body strength.">
          <Input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={60} placeholder={ids.length ? 'Training' : 'Rest day'} />
        </Field>
        <div>
          <span className="mb-1.5 block text-[13px] font-medium text-muted">Sessions</span>
          {templates.length === 0 ? (
            <p className="text-sm text-muted">You have no sessions yet. Create one under Sessions.</p>
          ) : (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Sessions on this day">
              {templates.map((t) => {
                const on = ids.includes(t.id)
                return (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggle(t.id)}
                    className={cx(
                      'inline-flex min-h-11 items-center gap-2 rounded-xl border px-3 py-2 text-left text-sm font-medium transition-colors',
                      on ? 'border-workout/60 bg-workout/15 text-text' : 'border-line bg-surface2 text-muted hover:text-text',
                    )}
                  >
                    <KindIcon kind={t.kind} className={cx('size-4 shrink-0', on && 'text-workout')} />
                    {t.title || 'Untitled session'}
                  </button>
                )
              })}
            </div>
          )}
          <p className="mt-2 text-xs text-faint">{ids.length ? `${ids.length} ${ids.length === 1 ? 'session' : 'sessions'}, in the order you picked them.` : 'Nothing picked: this is a rest day.'}</p>
        </div>
        <Field label="Note" hint="Shown under the day in your week.">
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder={ids.length ? 'e.g. Keep the run and the gym about 4 hours apart.' : 'e.g. Optional light walking or stretching.'} />
        </Field>
      </div>
    </Sheet>
  )
}

// --------------------------------------------------------- session editor

interface ExerciseDraft {
  id: string
  name: string
  sets: number | null
  reps: number | null
  repsUnit: RepsUnit
  note: string
  station?: StationId
  weighted?: boolean
}

const KINDS: { value: SessionKind; label: string }[] = [
  { value: 'gym', label: KIND_LABEL.gym },
  { value: 'run', label: KIND_LABEL.run },
  { value: 'hyrox', label: KIND_LABEL.hyrox },
  { value: 'mobility', label: KIND_LABEL.mobility },
]

function Label({ children }: { children: string }) {
  return <span className="mb-1.5 block text-[13px] font-medium text-muted">{children}</span>
}

function TemplateEditor({ initial, isNew, onClose, settings }: { initial: SessionTemplate; isNew: boolean; onClose: () => void; settings: AppData['settings'] }) {
  const s = settings
  const [title, setTitle] = useState(initial.title)
  const [purpose, setPurpose] = useState(initial.purpose)
  const [kind, setKind] = useState<SessionKind>(initial.kind)
  const [exercises, setExercises] = useState<ExerciseDraft[]>(initial.exercises.map((e) => ({ ...e })))
  const [stepsText, setStepsText] = useState(initial.steps.join('\n'))
  const [runType, setRunType] = useState<RunType>(initial.runType ?? 'easy')
  const [count, setCount] = useState<number | null>(initial.intervals?.count ?? 5)
  const [distM, setDistM] = useState<number | null>(initial.intervals?.distanceM ?? 800)
  const [recS, setRecS] = useState<number | null>(initial.intervals?.recoveryS ?? 120)
  const [minFrom, setMinFrom] = useState<number | null>(initial.targetMinutes?.[0] ?? 20)
  const [minTo, setMinTo] = useState<number | null>(initial.targetMinutes?.[1] ?? 30)
  const [progression, setProgression] = useState<(number | null)[]>(initial.progressionKm?.length ? [...initial.progressionKm] : [5])
  const [rounds, setRounds] = useState<number | null>(initial.rounds ?? 3)
  const [restS, setRestS] = useState<number | null>(initial.restBetweenRoundsS ?? 120)
  const [tried, setTried] = useState(false)

  const isHyrox = kind === 'hyrox'
  const titleError = tried && !title.trim()

  const patchEx = (i: number, patch: Partial<ExerciseDraft>) => setExercises((list) => list.map((e, k) => (k === i ? { ...e, ...patch } : e)))
  const moveEx = (i: number, dir: -1 | 1) =>
    setExercises((list) => {
      const j = i + dir
      if (j < 0 || j >= list.length) return list
      const next = [...list]
      ;[next[i], next[j]] = [next[j], next[i]]
      return next
    })
  const removeEx = (i: number) => setExercises((list) => list.filter((_, k) => k !== i))
  const addEx = () => setExercises((list) => [...list, { id: uid(), name: '', sets: isHyrox ? 1 : 3, reps: 10, repsUnit: 'reps', note: '' }])

  const save = () => {
    setTried(true)
    if (!title.trim()) return
    const out: SessionTemplate = {
      id: initial.id,
      kind,
      title: title.trim(),
      purpose: purpose.trim(),
      exercises:
        kind === 'run'
          ? []
          : exercises
              .filter((e) => e.name.trim())
              .map((e) => ({
                id: e.id,
                name: e.name.trim(),
                sets: isHyrox ? 1 : Math.max(1, Math.round(e.sets ?? 1)),
                reps: Math.max(0, e.reps ?? 1),
                repsUnit: e.repsUnit,
                note: e.note.trim(),
                // Keep the race station and weight field with the exercise.
                ...(e.station ? { station: e.station } : {}),
                ...(e.weighted ? { weighted: true } : {}),
              })),
      steps: stepsText
        .split('\n')
        .map((x) => x.trim())
        .filter(Boolean),
    }
    if (kind === 'run') {
      out.runType = runType
      if (runType === 'interval') out.intervals = { count: Math.max(1, Math.round(count ?? 1)), distanceM: Math.max(1, Math.round(distM ?? 400)), recoveryS: Math.max(0, Math.round(recS ?? 0)) }
      if (runType === 'easy' && (minFrom != null || minTo != null)) {
        const a = minFrom ?? minTo ?? 0
        const b = minTo ?? minFrom ?? 0
        out.targetMinutes = [Math.min(a, b), Math.max(a, b)]
      }
      if (runType === 'long') {
        const km = progression.filter((k): k is number => k != null && k > 0).map((k) => Math.round(k * 1000) / 1000)
        if (km.length) out.progressionKm = km
      }
    }
    if (isHyrox) {
      out.rounds = Math.max(1, Math.round(rounds ?? 3))
      out.restBetweenRoundsS = Math.max(0, Math.round(restS ?? 0))
    }
    actions.saveTemplate(out)
    toast(isNew ? 'Session created. Add it to a day in your weekly schedule.' : 'Session saved', 'success')
    onClose()
  }

  const remove = async () => {
    const ok = await confirm({
      title: `Delete “${initial.title || 'this session'}”?`,
      message: 'It is removed from your weekly schedule. Past logs stay in your history.',
      confirmLabel: 'Delete session',
      danger: true,
    })
    if (!ok) return
    actions.deleteTemplate(initial.id)
    toast('Session deleted')
    onClose()
  }

  return (
    <Sheet
      open
      wide
      onClose={onClose}
      title={isNew ? 'New session' : 'Edit session'}
      footer={
        <>
          {!isNew && (
            <IconButton label="Delete session" onClick={remove} className="size-11 shrink-0 bg-miss/15 text-miss hover:bg-miss/25 hover:text-miss">
              <Trash2 className="size-[18px]" />
            </IconButton>
          )}
          <Button className="flex-1" onClick={onClose}>
            Cancel
          </Button>
          <Button className="flex-1" variant="primary" onClick={save}>
            Save
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="rounded-xl bg-surface2/60 px-3.5 py-2.5 text-[13px] text-muted">Changes apply to sessions you open from now on. Past logs keep what was done at the time.</p>
        <div>
          <Field label="Title">
            <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} placeholder="e.g. Gym 5: Full body" aria-invalid={titleError || undefined} className={cx(titleError && 'border-miss/70')} />
          </Field>
          {titleError && <p className="mt-1 text-xs text-miss">Give the session a title.</p>}
        </div>
        <Field label="Purpose">
          <Textarea value={purpose} onChange={(e) => setPurpose(e.target.value)} rows={2} placeholder="What this session is for" />
        </Field>
        <div>
          <Label>Type</Label>
          <Segmented label="Session type" value={kind} onChange={setKind} options={KINDS} className="w-full" />
        </div>

        {kind === 'run' && (
          <div className="flex flex-col gap-4 rounded-2xl border border-line p-3.5">
            <div>
              <Label>Run type</Label>
              <Segmented label="Run type" value={runType} onChange={setRunType} options={RUN_TYPES} className="w-full" />
            </div>
            {runType === 'interval' && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <Label>Intervals</Label>
                  <NumberStepper value={count} onChange={setCount} min={1} max={30} decimals={0} label="Number of intervals" />
                </div>
                <div>
                  <Label>Distance (m)</Label>
                  <NumberStepper value={distM} onChange={setDistM} step={100} min={50} max={10000} decimals={0} label="Interval distance in metres" />
                </div>
                <div>
                  <Label>Recovery (s)</Label>
                  <NumberStepper value={recS} onChange={setRecS} step={15} max={1800} decimals={0} label="Recovery between intervals in seconds" />
                </div>
              </div>
            )}
            {runType === 'easy' && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>From (min)</Label>
                  <NumberStepper value={minFrom} onChange={setMinFrom} step={5} max={300} decimals={0} label="Target minutes, from" />
                </div>
                <div>
                  <Label>To (min)</Label>
                  <NumberStepper value={minTo} onChange={setMinTo} step={5} max={300} decimals={0} label="Target minutes, to" />
                </div>
              </div>
            )}
            {runType === 'long' && (
              <div>
                <Label>{`Distance per week (${s.distanceUnit})`}</Label>
                <p className="-mt-0.5 mb-2 text-xs text-faint">Week 1 starts on your plan start date. After the last week it starts again.</p>
                <ol className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {progression.map((km, i) => (
                    <li key={i} className="flex items-center gap-2">
                      <span className="w-14 shrink-0 text-sm tabular-nums text-muted">Week {i + 1}</span>
                      <NumberStepper
                        value={km == null ? null : Math.round(distanceValue(km, s) * 100) / 100}
                        onChange={(v) => setProgression((p) => p.map((x, k) => (k === i ? (v == null ? null : distanceToKm(v, s)) : x)))}
                        step={0.5}
                        max={100}
                        decimals={2}
                        label={`Week ${i + 1} distance in ${s.distanceUnit}`}
                        className="flex-1"
                      />
                      <IconButton label={`Remove week ${i + 1}`} onClick={() => setProgression((p) => p.filter((_, k) => k !== i))} disabled={progression.length <= 1} className="size-11 shrink-0 disabled:opacity-30">
                        <Trash2 className="size-4" />
                      </IconButton>
                    </li>
                  ))}
                </ol>
                <Button size="sm" variant="ghost" icon={<Plus className="size-4" />} onClick={() => setProgression((p) => [...p, p[p.length - 1] ?? 5])} className="mt-2 h-11">
                  Add week
                </Button>
                {progression.some((k) => k != null && k > 0) && (
                  <p className="mt-1 text-xs tabular-nums text-faint">Total over {progression.length} weeks: {distance(progression.reduce<number>((t, k) => t + (k ?? 0), 0), s, 1)}</p>
                )}
              </div>
            )}
          </div>
        )}

        {isHyrox && (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Rounds</Label>
              <NumberStepper value={rounds} onChange={setRounds} min={1} max={10} decimals={0} label="Rounds" />
            </div>
            <div>
              <Label>{`Rest between (${formatDuration(restS ?? 0)})`}</Label>
              <NumberStepper value={restS} onChange={setRestS} step={15} max={900} decimals={0} unit="s" label="Rest between rounds in seconds" />
            </div>
          </div>
        )}

        {kind !== 'run' && (
          <div>
            <div className="mb-2 flex items-baseline justify-between">
              <span className="text-[13px] font-medium text-muted">{isHyrox ? 'Stations (one round)' : 'Exercises'}</span>
              <span className="text-xs text-faint">{exercises.length}</span>
            </div>
            {exercises.length === 0 && <p className="mb-2 rounded-xl border border-dashed border-line px-3 py-4 text-center text-sm text-muted">No {isHyrox ? 'stations' : 'exercises'} yet.</p>}
            <ol className="flex flex-col gap-2">
              {exercises.map((e, i) => (
                <li key={e.id} className="rounded-xl border border-line bg-surface2/40 p-3">
                  <div className="flex items-center gap-2">
                    <span className="w-5 shrink-0 text-center text-sm tabular-nums text-faint">{i + 1}</span>
                    <Input value={e.name} onChange={(ev) => patchEx(i, { name: ev.target.value })} aria-label={`${isHyrox ? 'Station' : 'Exercise'} ${i + 1} name`} placeholder={isHyrox ? 'Station name' : 'Exercise name'} maxLength={80} />
                  </div>
                  {e.station && <SwapRow draft={e} isHyrox={isHyrox} onSwap={(next) => patchEx(i, next)} />}
                  <div className={cx('mt-2 grid gap-2', isHyrox ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-3')}>
                    {!isHyrox && (
                      <div>
                        <Label>Sets</Label>
                        <NumberStepper value={e.sets} onChange={(v) => patchEx(i, { sets: v })} min={1} max={20} decimals={0} label={`${e.name || 'Exercise'} sets`} />
                      </div>
                    )}
                    <div>
                      <Label>{isHyrox ? 'Target' : 'Per set'}</Label>
                      <NumberStepper value={e.reps} onChange={(v) => patchEx(i, { reps: v })} step={repsStep(e.repsUnit)} decimals={e.repsUnit === 'min' ? 1 : 0} max={10000} label={`${e.name || 'Exercise'} target`} />
                    </div>
                    <div className={cx(!isHyrox && 'col-span-2 sm:col-span-1')}>
                      <Label>Unit</Label>
                      <Select label={`${e.name || 'Exercise'} unit`} value={e.repsUnit} onChange={(v) => patchEx(i, { repsUnit: v })} options={REPS_UNITS} />
                    </div>
                  </div>
                  <div className="mt-2 flex items-center gap-1">
                    <Input value={e.note} onChange={(ev) => patchEx(i, { note: ev.target.value })} aria-label={`${e.name || 'Exercise'} note`} placeholder="Note (optional)" className="flex-1" />
                    <IconButton label={`Move ${e.name || 'exercise'} up`} onClick={() => moveEx(i, -1)} disabled={i === 0} className="size-11 shrink-0 disabled:opacity-30">
                      <ArrowUp className="size-4" />
                    </IconButton>
                    <IconButton label={`Move ${e.name || 'exercise'} down`} onClick={() => moveEx(i, 1)} disabled={i === exercises.length - 1} className="size-11 shrink-0 disabled:opacity-30">
                      <ArrowDown className="size-4" />
                    </IconButton>
                    <IconButton label={`Remove ${e.name || 'exercise'}`} onClick={() => removeEx(i)} className="size-11 shrink-0 hover:text-miss">
                      <Trash2 className="size-4" />
                    </IconButton>
                  </div>
                </li>
              ))}
            </ol>
            <Button icon={<Plus className="size-4" />} onClick={addEx} className="mt-2 w-full">
              Add {isHyrox ? 'station' : 'exercise'}
            </Button>
          </div>
        )}

        <Field label="Plan lines" hint="One per line, e.g. warm-up and cool-down. Shown with the session.">
          <Textarea value={stepsText} onChange={(e) => setStepsText(e.target.value)} rows={3} placeholder={'Warm-up: 10 minutes\nCool-down: 5 minutes'} />
        </Field>
      </div>
    </Sheet>
  )
}


// Swap a station exercise for another basic-gym substitute. Saved with the
// plan, so the choice is permanent (and syncs to your other devices).
function SwapRow({ draft, isHyrox, onSwap }: { draft: ExerciseDraft; isHyrox: boolean; onSwap: (next: Partial<ExerciseDraft>) => void }) {
  const station = STATIONS.find((x) => x.id === draft.station)
  if (!station) return null
  const options = station.alternatives.filter((a) => a.id !== draft.id || a.name !== draft.name)
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 pl-7 text-[13px]">
      <span className="text-muted">
        Trains for <span className="text-text">{station.name.replace(/ \(.*\)$/, '')}</span>
      </span>
      {options.length > 0 && (
        <select
          aria-label={`Swap ${draft.name} for another exercise`}
          value=""
          onChange={(ev) => {
            const a = station.alternatives.find((x) => x.id + '|' + x.name === ev.target.value)
            if (!a) return
            onSwap({ id: a.id, name: a.name, reps: a.reps, repsUnit: a.repsUnit, note: a.note, station: a.station, weighted: a.weighted, sets: isHyrox ? 1 : draft.sets })
          }}
          className="h-8 rounded-lg border border-line bg-surface2 px-2 text-[13px] text-workout"
        >
          <option value="">Swap…</option>
          {options.map((a) => (
            <option key={a.id + a.name} value={a.id + '|' + a.name}>
              {a.name} · {a.reps} {a.repsUnit}
            </option>
          ))}
        </select>
      )}
    </div>
  )
}
