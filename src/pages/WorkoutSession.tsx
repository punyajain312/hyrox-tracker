// One tracking page per workout: a gym or mobility session (exercises with
// sets) or HYROX conditioning (rounds of stations with a round and rest timer).
import { Check, Flag, Minus, Pause, Play, Plus, SkipForward, StickyNote, Trash2, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject, type ReactNode } from 'react'
import type { PageProps } from '../App'
import { formatDuration, formatLong, formatShort, startOfWeek, today } from '../lib/dates'
import { hyroxProgression, lastPerformance, sessionState, workoutKey } from '../lib/logic'
import { navigate } from '../lib/router'
import { actions, getData, toast, uid, useData } from '../lib/store'
import type { AppData, ExerciseLog, RoundLog, SessionTemplate, SetLog, WorkoutLog } from '../lib/types'
import * as units from '../lib/units'
import { weight, weightToKg, weightValue } from '../lib/units'
import { Badge, Button, CheckCircle, confirm, cx, EmptyState, Field, IconButton, Input, NumberStepper, PageHeader, ProgressBar, Select, Sheet, Switch, Textarea } from '../ui'
import {
  formatTarget,
  isISODate,
  logState,
  NotFound,
  progressText,
  REPS_UNITS,
  repsColumnLabel,
  repsStep,
  sessionHref,
  StateBadge,
  useCommittedText,
  useNow,
  workoutProgress,
  type RepsUnit,
} from './workout/shared'
import { FeatureTour, TourButton } from '../ui/FeatureTour'

// --------------------------------------------------------------- round timer

// The HYROX round/rest timer lives on this device (not in the saved data):
// only the finished round times and rests are saved. It survives leaving the
// page and reloads.
interface RoundTimer {
  phase: 'work' | 'rest'
  round: number // index into rounds
  startedAt: number
}

function readTimer(key: string): RoundTimer | null {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    const t = JSON.parse(raw) as Partial<RoundTimer>
    if ((t.phase === 'work' || t.phase === 'rest') && typeof t.round === 'number' && typeof t.startedAt === 'number' && Date.now() - t.startedAt < 12 * 3600_000) {
      return { phase: t.phase, round: t.round, startedAt: t.startedAt }
    }
  } catch {
    /* storage blocked: the timer still works for this visit */
  }
  return null
}

function useRoundTimer(id: string): [RoundTimer | null, (t: RoundTimer | null) => void] {
  const key = `stride-round-timer:${id}`
  const [timer, set] = useState<RoundTimer | null>(() => readTimer(key))
  const setTimer = useCallback(
    (t: RoundTimer | null) => {
      set(t)
      try {
        if (t) localStorage.setItem(key, JSON.stringify(t))
        else localStorage.removeItem(key)
      } catch {
        /* storage blocked: the timer still works for this visit */
      }
    },
    [key],
  )
  return [timer, setTimer]
}

function nextOpenRound(rounds: RoundLog[], after = -1): number {
  for (let i = after + 1; i < rounds.length; i++) if (!rounds[i].done) return i
  for (let i = 0; i <= after && i < rounds.length; i++) if (!rounds[i].done) return i
  return -1
}

// A 44 px tap area around a small control (e.g. a CheckCircle).
function TapTarget({ children, onTap }: { children: ReactNode; onTap?: () => void }) {
  return (
    <div className="flex size-11 shrink-0 cursor-pointer items-center justify-center" onClick={onTap}>
      {children}
    </div>
  )
}

// --------------------------------------------------------------------- page

export default function WorkoutSession({ params }: PageProps) {
  const data = useData()
  const date = params.date ?? ''
  const templateId = params.templateId ?? ''
  const validDate = isISODate(date)
  const template = data.templates.find((t) => t.id === templateId)
  const id = workoutKey(date, templateId)
  const log = validDate ? data.workouts[id] : undefined
  const leaving = useRef(false)
  const [timer, setTimer] = useRoundTimer(id)

  const hasTemplate = Boolean(template)
  const isRun = template?.kind === 'run'
  const hasLog = Boolean(log)
  useEffect(() => {
    if (!validDate || leaving.current || hasLog || !hasTemplate) return
    if (isRun) {
      // Runs are logged on the running pages.
      const d = getData()
      const t = d.templates.find((x) => x.id === templateId)
      if (t) navigate(sessionHref(d, date, t).slice(1), { replace: true })
      return
    }
    actions.ensureWorkout(date, templateId)
  }, [validDate, hasLog, hasTemplate, isRun, date, templateId])

  if (!validDate || (!template && !log)) {
    return <NotFound title="Session not found" text="This workout is not in your plan, or the link is broken." backTo="/workouts" backLabel="Back to workouts" />
  }
  if (!log) return <PageHeader title={template?.title ?? 'Workout'} subtitle={formatLong(date)} backTo="/workouts" />
  return <SessionView data={data} log={log} template={template} timer={timer} setTimer={setTimer} leaving={leaving} />
}

function SessionView({
  data,
  log,
  template,
  timer,
  setTimer,
  leaving,
}: {
  data: AppData
  log: WorkoutLog
  template: SessionTemplate | undefined
  timer: RoundTimer | null
  setTimer: (t: RoundTimer | null) => void
  leaving: MutableRefObject<boolean>
}) {
  const now = today()
  const id = log.id
  const date = log.date
  const isHyrox = log.kind === 'hyrox'
  const state = template ? sessionState(data, date, template, now) : logState(log, now)
  const running = log.startedAt != null
  const activeTimer = isHyrox && timer && timer.round < log.rounds.length ? timer : null
  const clock = useNow(running || activeTimer != null)
  const liveS = log.startedAt != null ? Math.max(0, (clock - log.startedAt) / 1000) : 0
  const totalS = (log.durationMin ?? 0) * 60 + liveS
  const restTarget = template?.restBetweenRoundsS ?? 120
  const progress = workoutProgress(log)
  const allTicked = isHyrox ? progress.roundsTotal > 0 && progress.roundsDone === progress.roundsTotal : progress.setsTotal > 0 && progress.setsDone === progress.setsTotal
  const pct = isHyrox ? (progress.roundsTotal ? (progress.roundsDone / progress.roundsTotal) * 100 : 0) : progress.setsTotal ? (progress.setsDone / progress.setsTotal) * 100 : 0

  const [adding, setAdding] = useState(false)
  const closeAdd = useCallback(() => setAdding(false), [])

  const upd = (recipe: (w: WorkoutLog) => void) => actions.updateWorkout(id, recipe)

  // ---- duration
  const bank = (w: WorkoutLog) => {
    if (w.startedAt) {
      w.durationMin = (w.durationMin ?? 0) + Math.round((Date.now() - w.startedAt) / 60000)
      w.startedAt = null
    }
  }
  // Save whatever the round timer was timing.
  const recordTimer = (w: WorkoutLog) => {
    if (!activeTimer) return
    const secs = Math.round((Date.now() - activeTimer.startedAt) / 1000)
    const r = w.rounds[activeTimer.round]
    if (!r) return
    if (activeTimer.phase === 'work') r.durationS = secs
    else r.restS = secs
  }
  const start = () => upd((w) => void (w.startedAt = Date.now()))
  const pause = () => upd(bank)
  const finish = () => {
    upd((w) => {
      recordTimer(w)
      bank(w)
      w.completed = true
    })
    setTimer(null)
    toast('Workout saved', 'success')
  }
  const markNotComplete = () => upd((w) => void (w.completed = false))

  // ---- HYROX rounds
  const startRound = (i: number) => {
    const t0 = Date.now()
    upd((w) => {
      if (activeTimer?.phase === 'rest') {
        const r = w.rounds[activeTimer.round]
        if (r) r.restS = Math.round((t0 - activeTimer.startedAt) / 1000)
      }
      if (!w.startedAt && !w.completed) w.startedAt = t0
    })
    setTimer({ phase: 'work', round: i, startedAt: t0 })
  }
  const finishRound = () => {
    if (activeTimer?.phase !== 'work') return
    const t0 = Date.now()
    const i = activeTimer.round
    upd((w) => {
      const r = w.rounds[i]
      if (!r) return
      r.durationS = Math.round((t0 - activeTimer.startedAt) / 1000)
      for (const it of r.items) it.done = true
      r.done = true
    })
    const rounds = log.rounds.map((r, k) => (k === i ? { ...r, done: true } : r))
    const next = nextOpenRound(rounds, i)
    if (next >= 0 && restTarget > 0) setTimer({ phase: 'rest', round: i, startedAt: t0 })
    else {
      setTimer(null)
      if (next < 0) toast('All rounds done', 'success')
    }
  }
  const endRest = () => {
    if (activeTimer?.phase !== 'rest') return
    upd(recordTimer)
    setTimer(null)
  }
  const cancelRound = () => setTimer(null)
  const toggleItem = (ri: number, ii: number, v: boolean) =>
    upd((w) => {
      const r = w.rounds[ri]
      if (!r?.items[ii]) return
      r.items[ii].done = v
      r.done = r.items.length > 0 && r.items.every((x) => x.done)
    })
  const toggleRound = (ri: number, v: boolean) =>
    upd((w) => {
      const r = w.rounds[ri]
      if (!r) return
      for (const it of r.items) it.done = v
      r.done = v
    })
  const addRound = () =>
    upd((w) => {
      const items = template?.exercises.length
        ? template.exercises.map((e) => ({ exerciseId: e.id, name: e.name, target: `${e.reps} ${e.repsUnit}`, done: false }))
        : (w.rounds[w.rounds.length - 1]?.items ?? []).map((x) => ({ ...x, done: false }))
      w.rounds.push({ index: w.rounds.length + 1, items, durationS: null, restS: null, done: false })
    })
  const removeLastRound = async () => {
    const last = log.rounds[log.rounds.length - 1]
    if (!last) return
    const used = last.done || last.durationS != null || last.items.some((x) => x.done)
    if (used && !(await confirm({ title: `Remove round ${log.rounds.length}?`, message: 'Its ticks and time are removed.', confirmLabel: 'Remove round', danger: true }))) return
    if (timer && timer.round >= log.rounds.length - 1) setTimer(null)
    upd((w) => void w.rounds.pop())
  }

  // Rest countdown; buzz once when it runs out.
  const restLeft = activeTimer?.phase === 'rest' ? restTarget - (clock - activeTimer.startedAt) / 1000 : null
  const restOver = restLeft != null && restLeft <= 0
  useEffect(() => {
    if (!restOver) return
    try {
      navigator.vibrate?.([180, 90, 180])
    } catch {
      /* not supported */
    }
  }, [restOver])

  // ---- exercises
  const addExercise = ({ name, sets, reps, unit, toPlan }: NewExercise) => {
    const exId = uid()
    const last = lastPerformance(getData(), exId, name, date)
    upd((w) => {
      w.exercises.push({
        exerciseId: exId,
        name,
        targetSets: sets,
        targetReps: reps,
        repsUnit: unit,
        sets: Array.from({ length: sets }, () => ({ reps, weightKg: last?.weightKg ?? null, done: false })),
        done: false,
        note: '',
      })
    })
    if (toPlan && template) {
      const fresh = getData().templates.find((t) => t.id === template.id)
      if (fresh) actions.saveTemplate({ ...fresh, exercises: [...fresh.exercises, { id: exId, name, sets, reps, repsUnit: unit, note: '' }] })
    }
    setAdding(false)
    toast(toPlan && template ? 'Added here and to your plan' : 'Exercise added', 'success')
  }
  const removeExercise = async (e: ExerciseLog) => {
    const ok = await confirm({ title: `Remove ${e.name}?`, message: 'It is removed from this session only. Your plan does not change.', confirmLabel: 'Remove', danger: true })
    if (ok) upd((w) => void (w.exercises = w.exercises.filter((x) => x.exerciseId !== e.exerciseId)))
  }

  // ---- notes and delete
  const notes = useCommittedText(log.notes, (v) => upd((w) => void (w.notes = v)))
  const deleteLog = async () => {
    const ok = await confirm({
      title: 'Delete this session’s log?',
      message: 'The sets, weights, rounds and notes saved for this day are removed. Your plan does not change.',
      confirmLabel: 'Delete log',
      danger: true,
    })
    if (!ok) return
    leaving.current = true
    setTimer(null)
    const wk = startOfWeek(date)
    navigate(wk === startOfWeek(today()) ? '/workouts' : `/workouts?week=${wk}`, { replace: true })
    actions.deleteWorkout(id)
    toast('Session log deleted')
  }

  // ---- floating live bar (between sets the phone is in one hand)
  let bar: { label: string; clock: string; tone?: 'remind'; action: ReactNode } | null = null
  if (activeTimer?.phase === 'work') {
    bar = {
      label: `Round ${activeTimer.round + 1}`,
      clock: formatDuration((clock - activeTimer.startedAt) / 1000),
      action: (
        <Button variant="workout" icon={<Flag className="size-4" />} onClick={finishRound}>
          Finish round
        </Button>
      ),
    }
  } else if (activeTimer?.phase === 'rest' && restLeft != null) {
    const next = nextOpenRound(log.rounds, activeTimer.round)
    bar = {
      label: restOver ? 'Rest is over' : 'Rest',
      clock: restOver ? `+${formatDuration(-restLeft)}` : formatDuration(Math.ceil(restLeft)),
      tone: restOver ? 'remind' : undefined,
      action:
        next >= 0 ? (
          <Button variant="workout" icon={<Play className="size-4" />} onClick={() => startRound(next)}>
            Round {next + 1}
          </Button>
        ) : (
          <Button onClick={endRest}>End rest</Button>
        ),
    }
  } else if (running) {
    bar = {
      label: 'Workout time',
      clock: formatDuration(totalS),
      action: (
        <Button variant="done" icon={<Flag className="size-4" />} onClick={finish}>
          Finish workout
        </Button>
      ),
    }
  }

  const steps = template?.steps.filter(Boolean) ?? []
  const roundTime = log.rounds.reduce((s, r) => s + (r.durationS ?? 0), 0)
  const restTime = log.rounds.reduce((s, r) => s + (r.restS ?? 0), 0)

  return (
    <>
      <FeatureTour
        id="workout-session"
        steps={[
          { title: 'Start when you begin', text: 'Tap Start to time the session. The timer keeps running if you leave this page.' },
          { title: 'Tick as you go', text: 'Tick each set or station when it is done; the numbers you used last time are shown to beat. HYROX rounds have their own round and rest timer.' },
          { title: 'Finish and rate it', text: 'Tap Finish workout, then rate how hard it felt. The app uses that to suggest when to step up.' },
        ]}
      />
      <PageHeader
        actions={<TourButton id="workout-session" />}
        title={log.title}
        backTo="/workouts"
        subtitle={
          <span className="inline-flex flex-wrap items-center gap-2">
            {formatLong(date)}
            <StateBadge state={state} />
          </span>
        }
      />
      {(template?.purpose || steps.length > 0) && (
        <div className="-mt-2 mb-5 max-w-2xl text-sm text-muted">
          {template?.purpose && <p>{template.purpose}</p>}
          {steps.length > 0 && <p className="mt-1 text-faint">{steps.join(' · ')}</p>}
        </div>
      )}
      {!template && <p className="mb-5 rounded-xl border border-line bg-surface2/50 px-4 py-3 text-sm text-muted">This session is no longer in your plan. Its log is kept as it was.</p>}
      {date > now && <p className="mb-5 rounded-xl border border-remind/30 bg-remind/10 px-4 py-3 text-sm text-remind">This session is on a future day. Anything you tick here is saved for {formatShort(date)}.</p>}

      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:grid-rows-[auto_1fr] lg:items-start lg:gap-x-6">
        {/* Duration and progress */}
        <aside className="mb-6 lg:col-start-2 lg:row-start-1 lg:mb-0">
          <div className="card p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[15px] font-semibold">Duration</h2>
              {running && (
                <Badge tone="remind">
                  <span className="size-1.5 animate-pulse rounded-full bg-remind" aria-hidden /> Timing
                </Badge>
              )}
              {!running && log.completed && <Badge tone="done">Completed</Badge>}
            </div>
            <div className={cx('mt-1.5 text-[40px] font-semibold leading-none tracking-tight tabular-nums', running ? 'text-text' : 'text-muted')} aria-live="off">
              {formatDuration(totalS)}
            </div>
            <div className="mt-4 flex gap-2">
              {running ? (
                <>
                  <Button icon={<Pause className="size-4" />} onClick={pause} className="shrink-0">
                    Pause
                  </Button>
                  <Button variant="done" icon={<Flag className="size-4" />} onClick={finish} className="flex-1">
                    Finish workout
                  </Button>
                </>
              ) : log.completed ? (
                <Button onClick={markNotComplete} className="flex-1">
                  Mark not complete
                </Button>
              ) : (
                <>
                  <Button variant="workout" icon={<Play className="size-4" />} onClick={start} className="shrink-0">
                    {log.durationMin ? 'Resume' : 'Start'}
                  </Button>
                  <Button icon={<Check className="size-4" />} onClick={finish} className="flex-1">
                    Mark complete
                  </Button>
                </>
              )}
            </div>
            <div className="mt-4 flex items-center justify-between gap-3 border-t border-line pt-4">
              <span className="text-sm text-muted">Minutes</span>
              <NumberStepper
                value={log.durationMin == null ? null : Math.round(log.durationMin)}
                onChange={(v) => upd((w) => void (w.durationMin = v == null ? null : Math.round(v)))}
                step={5}
                decimals={0}
                max={600}
                label="Duration in minutes"
                className="w-[150px]"
              />
            </div>
            {running && <p className="mt-2 text-xs text-faint">The timer keeps running if you leave this page.</p>}

            <div className="mt-4 border-t border-line pt-4">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-[15px] font-semibold">Progress</h2>
                <span className="text-sm tabular-nums text-muted">{progressText(log)}</span>
              </div>
              <ProgressBar value={pct} tone={allTicked ? 'done' : 'workout'} className="mt-2.5" label="Workout progress" />
              {isHyrox && (roundTime > 0 || restTime > 0) && (
                <p className="mt-2 text-[13px] tabular-nums text-muted">
                  Round time {formatDuration(roundTime)} · rest {formatDuration(restTime)}
                </p>
              )}
              {allTicked && !log.completed && (
                <div className="mt-3 rounded-xl bg-done/10 px-3 py-3">
                  <p className="text-sm text-done">Everything is ticked off. Finish to save the workout.</p>
                  <Button variant="done" icon={<Flag className="size-4" />} onClick={finish} className="mt-2.5 w-full">
                    Finish workout
                  </Button>
                </div>
              )}
            </div>
            {log.completed && <EffortPicker value={log.rpe ?? null} onChange={(v) => upd((w) => void (w.rpe = v))} />}
          </div>
        </aside>

        {/* Exercises or rounds */}
        <div className="lg:col-start-1 lg:row-span-2 lg:row-start-1">
          {isHyrox ? (
            <>
              <RoundTimerCard
                log={log}
                timer={activeTimer}
                clock={clock}
                restTarget={restTarget}
                restLeft={restLeft}
                onStart={startRound}
                onFinish={finishRound}
                onCancel={cancelRound}
                onEndRest={endRest}
              />
              {template && <NextStep data={data} template={template} date={date} />}
              <h2 className="mb-3 mt-6 text-[15px] font-semibold">Rounds</h2>
              {log.rounds.length === 0 ? (
                <EmptyState title="No rounds yet" text="Add a round to start ticking off stations." action={<Button onClick={addRound} icon={<Plus className="size-4" />}>Add round</Button>} />
              ) : (
                <div className="flex flex-col gap-3">
                  {log.rounds.map((r, ri) => (
                    <RoundCard
                      key={ri}
                      round={r}
                      ri={ri}
                      active={activeTimer?.phase === 'work' && activeTimer.round === ri}
                      liveS={activeTimer?.phase === 'work' && activeTimer.round === ri ? (clock - activeTimer.startedAt) / 1000 : null}
                      onItem={(ii, v) => toggleItem(ri, ii, v)}
                      onWeight={(ii, kg) =>
                        upd((w) => {
                          // This round and the later unfinished ones use the new weight.
                          w.rounds.forEach((r, k) => {
                            if (k >= ri && (k === ri || !r.done) && r.items[ii] && 'weightKg' in r.items[ii]) r.items[ii].weightKg = kg
                          })
                        })
                      }
                      onRound={(v) => toggleRound(ri, v)}
                    />
                  ))}
                </div>
              )}
              <div className="mt-3 flex gap-2">
                <Button icon={<Plus className="size-4" />} onClick={addRound} className="flex-1 sm:flex-none">
                  Add round
                </Button>
                {log.rounds.length > 0 && (
                  <Button variant="ghost" icon={<Minus className="size-4" />} onClick={removeLastRound} className="flex-1 sm:flex-none">
                    Remove last round
                  </Button>
                )}
              </div>
            </>
          ) : (
            <>
              <h2 className="mb-3 text-[15px] font-semibold">Exercises</h2>
              {log.exercises.length === 0 ? (
                <EmptyState
                  title="No exercises yet"
                  text="Add what you did today. You can also add exercises to this session in your plan."
                  action={
                    <Button onClick={() => setAdding(true)} icon={<Plus className="size-4" />}>
                      Add exercise
                    </Button>
                  }
                />
              ) : (
                <div className="flex flex-col gap-3">
                  {log.exercises.map((e, i) => (
                    <ExerciseCard key={e.exerciseId} data={data} log={log} e={e} index={i} onRemove={() => removeExercise(e)} />
                  ))}
                </div>
              )}
              {log.exercises.length > 0 && (
                <Button icon={<Plus className="size-4" />} onClick={() => setAdding(true)} className="mt-3 w-full sm:w-auto">
                  Add exercise
                </Button>
              )}
            </>
          )}
        </div>

        {/* Notes and delete */}
        <div className="mt-7 lg:col-start-2 lg:row-start-2 lg:mt-4">
          <h2 className="mb-3 text-[15px] font-semibold">Notes</h2>
          <Field label="Workout notes">
            <Textarea value={notes.text} onChange={(e) => notes.onChange(e.target.value)} onBlur={notes.flush} placeholder="How did it feel? Anything to change next time?" rows={4} />
          </Field>
          <Button variant="danger" icon={<Trash2 className="size-4" />} onClick={deleteLog} className="mt-5 w-full">
            Delete this session’s log
          </Button>
        </div>
      </div>

      {adding && <AddExerciseSheet onClose={closeAdd} onAdd={addExercise} planTitle={template?.title ?? null} />}

      {bar && (
        <>
          <div className="h-24" aria-hidden />
          <div className="fixed inset-x-0 bottom-[calc(68px+env(safe-area-inset-bottom))] z-20 px-3 lg:bottom-6 lg:left-auto lg:right-8 lg:w-[400px] lg:px-0">
            <div className="mx-auto flex max-w-xl animate-fadeUp items-center gap-3 rounded-2xl border border-line bg-surface/95 py-2.5 pl-4 pr-2.5 shadow-2xl backdrop-blur-xl">
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs text-muted">{bar.label}</div>
                <div className={cx('text-[22px] font-semibold leading-tight tabular-nums', bar.tone === 'remind' && 'text-remind')}>{bar.clock}</div>
              </div>
              {bar.action}
            </div>
          </div>
        </>
      )}
    </>
  )
}

// ---------------------------------------------------------------- exercises

function ExerciseCard({ data, log, e, index, onRemove }: { data: AppData; log: WorkoutLog; e: ExerciseLog; index: number; onRemove: () => void }) {
  const s = data.settings
  const last = useMemo(() => lastPerformance(data, e.exerciseId, e.name, log.date), [data, e.exerciseId, e.name, log.date])
  const [noteOpen, setNoteOpen] = useState(Boolean(e.note))
  const upd = (recipe: (x: ExerciseLog) => void) =>
    actions.updateWorkout(log.id, (w) => {
      const x = w.exercises[index]
      if (x) recipe(x)
    })
  const recompute = (x: ExerciseLog) => {
    x.done = x.sets.length > 0 && x.sets.every((st) => st.done)
  }
  const setSet = (j: number, patch: Partial<SetLog>) =>
    upd((x) => {
      const st = x.sets[j]
      if (!st) return
      Object.assign(st, patch)
      recompute(x)
    })
  const addSet = () =>
    upd((x) => {
      const prev = x.sets[x.sets.length - 1]
      x.sets.push({ reps: prev?.reps ?? x.targetReps, weightKg: prev?.weightKg ?? last?.weightKg ?? null, done: false })
      x.done = false
    })
  const removeSet = () =>
    upd((x) => {
      x.sets.pop()
      recompute(x)
    })
  const toggleAll = (v: boolean) =>
    upd((x) => {
      for (const st of x.sets) st.done = v
      x.done = v
    })
  const note = useCommittedText(e.note, (v) => upd((x) => void (x.note = v)))

  const showWeight = e.repsUnit !== 'min'
  const cols = showWeight ? 'grid-cols-[20px_minmax(0,1fr)_minmax(0,1.2fr)_44px]' : 'grid-cols-[20px_minmax(0,1fr)_44px]'
  const doneCount = e.sets.filter((x) => x.done).length
  const unitWord = repsColumnLabel(e.repsUnit).toLowerCase()
  const lastText = last
    ? last.weightKg != null
      ? `${weight(last.weightKg, s)}${last.reps != null ? ` × ${last.reps}` : ''} · ${formatShort(last.date)}`
      : `${last.reps ?? '–'} ${e.repsUnit} · ${formatShort(last.date)}`
    : null

  return (
    <article className={cx('card p-4', e.done && 'border-done/30')}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1 pt-0.5">
          <h3 className="text-base font-semibold leading-snug">{e.name}</h3>
          <p className="mt-0.5 text-[13px] tabular-nums text-muted">
            {formatTarget(e.targetSets, e.targetReps, e.repsUnit)}
            <span className="text-faint">
              {' '}
              · {doneCount} of {e.sets.length} done
            </span>
          </p>
          {lastText && <p className="mt-0.5 text-[13px] tabular-nums text-faint">Last time: {lastText}</p>}
        </div>
        <TapTarget onTap={() => toggleAll(!e.done)}>
          <CheckCircle checked={e.done} onChange={toggleAll} size="lg" label={`${e.name} done`} />
        </TapTarget>
      </div>

      {e.sets.length > 0 && (
        <div className="mt-3">
          <div className={cx('grid items-center gap-2 pb-1.5 text-center text-xs text-faint', cols)} aria-hidden>
            <span>Set</span>
            <span>{repsColumnLabel(e.repsUnit)}</span>
            {showWeight && <span>{s.weightUnit}</span>}
            <span>Done</span>
          </div>
          <ol className="flex flex-col gap-1.5">
            {e.sets.map((st, j) => (
              <li key={j} className={cx('grid items-center gap-2 rounded-xl transition-colors [&>*]:min-w-0', cols, st.done && 'bg-workout/5')}>
                <span className="text-center text-sm font-medium tabular-nums text-muted">{j + 1}</span>
                <NumberStepper
                  value={st.reps}
                  onChange={(v) => setSet(j, { reps: v })}
                  step={repsStep(e.repsUnit)}
                  decimals={e.repsUnit === 'min' ? 1 : 0}
                  label={`Set ${j + 1} ${unitWord}`}
                />
                {showWeight && (
                  <NumberStepper
                    value={weightValue(st.weightKg, s)}
                    onChange={(v) => setSet(j, { weightKg: weightToKg(v, s) })}
                    step={s.weightUnit === 'lb' ? 5 : 2.5}
                    decimals={2}
                    max={1000}
                    label={`Set ${j + 1} weight in ${s.weightUnit}`}
                  />
                )}
                <TapTarget onTap={() => setSet(j, { done: !st.done })}>
                  <CheckCircle checked={st.done} onChange={(v) => setSet(j, { done: v })} tone="workout" label={`Set ${j + 1} done`} />
                </TapTarget>
              </li>
            ))}
          </ol>
        </div>
      )}

      <div className="-ml-2 mt-2 flex items-center">
        <Button variant="ghost" size="sm" icon={<Plus className="size-4" />} onClick={addSet} className="h-11 whitespace-nowrap px-2.5">
          Add set
        </Button>
        <Button variant="ghost" size="sm" icon={<Minus className="size-4" />} onClick={removeSet} disabled={!e.sets.length} className="h-11 whitespace-nowrap px-2.5">
          Remove set
        </Button>
        <span className="min-w-0 flex-1" />
        {!noteOpen && (
          <IconButton label={`Add a note to ${e.name}`} onClick={() => setNoteOpen(true)} className="size-11 shrink-0">
            <StickyNote className="size-[18px]" />
          </IconButton>
        )}
        <IconButton label={`Remove ${e.name} from this session`} onClick={onRemove} className="-mr-2 size-11 shrink-0">
          <Trash2 className="size-[18px]" />
        </IconButton>
      </div>
      {noteOpen && (
        <Field label={`Note for ${e.name}`} className="mt-1">
          <Input value={note.text} onChange={(ev) => note.onChange(ev.target.value)} onBlur={note.flush} placeholder="Seat height, grip, how it felt" />
        </Field>
      )}
    </article>
  )
}

interface NewExercise {
  name: string
  sets: number
  reps: number
  unit: RepsUnit
  toPlan: boolean
}

function AddExerciseSheet({ onClose, onAdd, planTitle }: { onClose: () => void; onAdd: (x: NewExercise) => void; planTitle: string | null }) {
  const [name, setName] = useState('')
  const [sets, setSets] = useState<number | null>(3)
  const [reps, setReps] = useState<number | null>(10)
  const [unit, setUnit] = useState<RepsUnit>('reps')
  const [toPlan, setToPlan] = useState(false)
  const valid = name.trim().length > 0 && (sets ?? 0) >= 1 && (reps ?? 0) > 0
  const submit = () => {
    if (valid) onAdd({ name: name.trim(), sets: Math.round(sets ?? 1), reps: reps ?? 1, unit, toPlan })
  }
  return (
    <Sheet
      open
      onClose={onClose}
      title="Add exercise"
      footer={
        <>
          <Button className="flex-1" onClick={onClose}>
            Cancel
          </Button>
          <Button className="flex-1" variant="primary" disabled={!valid} onClick={submit}>
            Add exercise
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Name">
          <Input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()} placeholder="For example, sled push" maxLength={80} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <span className="mb-1.5 block text-[13px] font-medium text-muted">Sets</span>
            <NumberStepper value={sets} onChange={setSets} min={1} max={20} decimals={0} label="Sets" />
          </div>
          <div>
            <span className="mb-1.5 block text-[13px] font-medium text-muted">Per set</span>
            <NumberStepper value={reps} onChange={setReps} step={repsStep(unit)} decimals={unit === 'min' ? 1 : 0} label="Target per set" />
          </div>
        </div>
        <Field label="Unit">
          <Select value={unit} onChange={setUnit} options={REPS_UNITS} />
        </Field>
        {planTitle && (
          <div className="flex items-center justify-between gap-3 rounded-xl bg-surface2/60 px-3.5 py-3">
            <div className="min-w-0">
              <div className="text-sm font-medium">Also add to my plan</div>
              <div className="text-xs text-faint">Future “{planTitle}” sessions will include it.</div>
            </div>
            <Switch checked={toPlan} onChange={setToPlan} label="Also add to my plan" />
          </div>
        )}
      </div>
    </Sheet>
  )
}

// ------------------------------------------------------------------- HYROX

function RoundTimerCard({
  log,
  timer,
  clock,
  restTarget,
  restLeft,
  onStart,
  onFinish,
  onCancel,
  onEndRest,
}: {
  log: WorkoutLog
  timer: RoundTimer | null
  clock: number
  restTarget: number
  restLeft: number | null
  onStart: (i: number) => void
  onFinish: () => void
  onCancel: () => void
  onEndRest: () => void
}) {
  const next = nextOpenRound(log.rounds, timer?.round ?? -1)
  const done = log.rounds.filter((r) => r.done).length

  if (!timer) {
    if (next < 0) {
      return (
        <div className="card flex items-center gap-3 border-done/30 p-4">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-done/15 text-done">
            <Check className="size-5" aria-hidden />
          </span>
          <div className="min-w-0">
            <div className="text-[15px] font-semibold">
              {done} of {log.rounds.length} rounds done
            </div>
            <p className="text-[13px] text-muted">Add a round if you want to keep going.</p>
          </div>
        </div>
      )
    }
    return (
      <div className="card p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold">Round timer</h2>
            <p className="mt-0.5 text-[13px] text-muted">
              Times each round, then counts down {formatDuration(restTarget)} of rest. {done} of {log.rounds.length} rounds done.
            </p>
          </div>
        </div>
        <Button variant="workout" size="lg" icon={<Play className="size-[18px]" />} onClick={() => onStart(next)} className="mt-3 w-full">
          Start round {next + 1}
        </Button>
      </div>
    )
  }

  if (timer.phase === 'work') {
    return (
      <div className="card border-workout/50 p-4">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-[15px] font-semibold text-workout">Round {timer.round + 1}</h2>
          <span className="text-[13px] text-muted">
            {log.rounds[timer.round]?.items.filter((x) => x.done).length ?? 0} of {log.rounds[timer.round]?.items.length ?? 0} stations
          </span>
        </div>
        <div className="mt-1 text-[44px] font-semibold leading-none tracking-tight tabular-nums">{formatDuration((clock - timer.startedAt) / 1000)}</div>
        <div className="mt-4 flex gap-2">
          <Button variant="ghost" icon={<X className="size-4" />} onClick={onCancel} className="shrink-0">
            Cancel
          </Button>
          <Button variant="workout" icon={<Flag className="size-4" />} onClick={onFinish} className="flex-1">
            Finish round
          </Button>
        </div>
      </div>
    )
  }

  const left = restLeft ?? 0
  const over = left <= 0
  return (
    <div className={cx('card p-4', over ? 'border-remind/50' : 'border-line')}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className={cx('text-[15px] font-semibold', over && 'text-remind')}>{over ? 'Rest is over' : 'Rest'}</h2>
        <span className="text-[13px] text-muted">After round {timer.round + 1}</span>
      </div>
      <div className={cx('mt-1 text-[44px] font-semibold leading-none tracking-tight tabular-nums', over && 'text-remind')}>{over ? `+${formatDuration(-left)}` : formatDuration(Math.ceil(left))}</div>
      <ProgressBar value={over || restTarget <= 0 ? 100 : ((restTarget - left) / restTarget) * 100} tone="remind" className="mt-3" label="Rest elapsed" />
      <div className="mt-4 flex gap-2">
        <Button variant="ghost" icon={<SkipForward className="size-4" />} onClick={onEndRest} className="shrink-0">
          End rest
        </Button>
        {next >= 0 && (
          <Button variant="workout" icon={<Play className="size-4" />} onClick={() => onStart(next)} className="flex-1">
            Start round {next + 1}
          </Button>
        )}
      </div>
    </div>
  )
}

function RoundCard({
  round,
  ri,
  active,
  liveS,
  onItem,
  onRound,
  onWeight,
}: {
  round: RoundLog
  ri: number
  active: boolean
  liveS: number | null
  onItem: (ii: number, v: boolean) => void
  onRound: (v: boolean) => void
  onWeight: (ii: number, kg: number | null) => void
}) {
  const s = useData().settings
  const [editing, setEditing] = useState<number | null>(null)
  const closeEdit = useCallback(() => setEditing(null), [])
  const doneItems = round.items.filter((x) => x.done).length
  const meta = [`${doneItems} of ${round.items.length} stations`, round.durationS != null ? formatDuration(round.durationS) : null, round.restS != null ? `rest ${formatDuration(round.restS)}` : null].filter(Boolean).join(' · ')
  return (
    <article className={cx('card p-4 pb-2', active ? 'border-workout/60' : round.done && 'border-done/30')}>
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-semibold">Round {ri + 1}</h3>
          <p className="text-[13px] tabular-nums text-muted">{meta}</p>
        </div>
        {liveS != null && <span className="text-lg font-semibold tabular-nums text-workout">{formatDuration(liveS)}</span>}
        <TapTarget onTap={() => onRound(!round.done)}>
          <CheckCircle checked={round.done} onChange={onRound} size="lg" label={`Round ${ri + 1} done`} />
        </TapTarget>
      </div>
      <ul className="mt-1 divide-y divide-line/60">
        {round.items.map((it, ii) => (
          <li key={ii} className="flex min-h-[52px] cursor-pointer items-center gap-3 py-1.5" onClick={() => onItem(ii, !it.done)}>
            <CheckCircle checked={it.done} onChange={(v) => onItem(ii, v)} tone="workout" label={`${it.name}, round ${ri + 1}`} />
            <span className={cx('min-w-0 flex-1 text-[15px]', it.done && 'text-muted')}>{it.name}</span>
            {'weightKg' in it && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  setEditing(ii)
                }}
                className={cx('shrink-0 rounded-lg border px-2 py-1 text-xs font-medium tabular-nums', it.weightKg != null ? 'border-line bg-surface2 text-text' : 'border-dashed border-line text-faint')}
                aria-label={`Weight for ${it.name}`}
              >
                {it.weightKg != null ? units.weight(it.weightKg, s) : '+ kg'}
              </button>
            )}
            <span className="shrink-0 text-sm tabular-nums text-muted">{it.target}</span>
          </li>
        ))}
      </ul>
      <Sheet open={editing != null} onClose={closeEdit} title={editing != null ? `${round.items[editing]?.name ?? ''} weight` : ''} footer={<Button variant="primary" className="flex-1" onClick={closeEdit}>Done</Button>}>
        {editing != null && (
          <>
            <p className="mb-3 text-sm text-muted">For dumbbells, enter the weight of one dumbbell. It applies to this round and the rounds after it, and is remembered for next time.</p>
            <NumberStepper
              value={units.weightValue(round.items[editing]?.weightKg ?? null, s)}
              onChange={(v) => onWeight(editing, units.weightToKg(v, s))}
              step={s.weightUnit === 'lb' ? 5 : 2.5}
              min={0}
              max={500}
              decimals={1}
              unit={s.weightUnit}
              label="Weight"
            />
          </>
        )}
      </Sheet>
    </article>
  )
}

// How hard a finished session felt. Progression suggestions use it, so the
// plan gets harder only when you are recovering well.
const EFFORT = [
  { v: 3, label: 'Easy' },
  { v: 5, label: 'Steady' },
  { v: 7, label: 'Hard' },
  { v: 8, label: 'Very hard' },
  { v: 10, label: 'All out' },
] as const

function EffortPicker({ value, onChange }: { value: number | null; onChange: (v: number) => void }) {
  return (
    <div className="mt-4 border-t border-line pt-4">
      <h2 className="text-[15px] font-semibold">How hard was it?</h2>
      <div role="radiogroup" aria-label="How hard was it" className="mt-2.5 grid grid-cols-5 gap-1.5">
        {EFFORT.map((e) => (
          <button
            key={e.v}
            type="button"
            role="radio"
            aria-checked={value === e.v}
            onClick={() => onChange(e.v)}
            className={cx(
              'h-11 rounded-xl border text-[12.5px] font-medium leading-tight transition-colors',
              value === e.v ? (e.v >= 8 ? 'border-transparent bg-remind text-[#1f0d00]' : 'border-transparent bg-done text-[#04170f]') : 'border-line bg-surface2 text-muted hover:text-text',
            )}
          >
            {e.label}
          </button>
        ))}
      </div>
      {value == null && <p className="mt-2 text-xs text-faint">Rate it, so the app knows when you are ready for more.</p>}
    </div>
  )
}

// The next step for HYROX conditioning, from your last finished sessions.
function NextStep({ data, template, date }: { data: AppData; template: SessionTemplate; date: string }) {
  const p = useMemo(() => hyroxProgression(data, template, date), [data, template, date])
  if (!p) return null
  const apply = () => {
    const t = structuredClone(template)
    if (p.kind === 'rounds') t.rounds = p.rounds
    if (p.kind === 'distance') {
      const e = t.exercises.find((x) => x.id === p.exerciseId)
      if (e) e.reps = p.metres
    }
    actions.saveTemplate(t)
    toast('Plan updated for your next session', 'success')
  }
  const up = p.kind === 'rounds' || p.kind === 'distance' || p.kind === 'weight'
  return (
    <div className={cx('mt-4 rounded-card border p-4', up ? 'border-done/35 bg-done/[.06]' : 'border-line bg-surface')}>
      <div className="text-[13px] font-medium text-muted">Next step</div>
      <p className="mt-1 text-[15px]">{p.text}</p>
      {(p.kind === 'rounds' || p.kind === 'distance') && (
        <Button variant="done" size="sm" className="mt-3" onClick={apply}>
          Apply to my plan
        </Button>
      )}
    </div>
  )
}
