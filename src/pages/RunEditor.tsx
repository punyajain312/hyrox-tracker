// Log a new run or edit one: date, type, distance, time, live pace, the
// planned session it fulfils and, for intervals, each split.
import { Plus, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { PageProps } from '../App'
import { formatDuration, formatLong, parseDuration, today } from '../lib/dates'
import { isSessionDone, longRunKm, planWeek, runsOn, sessionsFor } from '../lib/logic'
import { navigate, useQuery } from '../lib/router'
import { actions, toast, uid, useData } from '../lib/store'
import type { AppData, RunLog, RunType, SessionTemplate } from '../lib/types'
import { distance, distanceToKm, distanceValue, pace } from '../lib/units'
import { Button, confirm, cx, DateTimeInput, Field, IconButton, Input, PageHeader, Segmented, Select, Textarea } from '../ui'
import { isISODate, NotFound, parseSplitTime, planLine, RUN_TYPES, trimNum } from './workout/shared'
import { FeatureTour, TourButton } from '../ui/FeatureTour'

function parseNum(text: string): number | null {
  const t = text.trim().replace(',', '.')
  if (!t) return null
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}

interface SplitDraft {
  key: string
  dist: string // metres
  time: string // "3:20"
}

const prefillSplits = (t: SessionTemplate | undefined): SplitDraft[] =>
  t?.intervals ? Array.from({ length: t.intervals.count }, () => ({ key: uid(), dist: String(t.intervals!.distanceM), time: '' })) : []

export default function RunEditor({ params }: PageProps) {
  const data = useData()
  const query = useQuery()
  const now = today()
  const savedRef = useRef(false)
  const id = params.id

  // New run: ?date=YYYY-MM-DD&template=<id> when opened from the plan.
  const qDate = query.get('date')
  const newDate = isISODate(qDate) && qDate <= now ? qDate : now
  const qTemplate = query.get('template')
  const template = !id && qTemplate ? data.templates.find((t) => t.id === qTemplate && t.kind === 'run') : undefined
  const dupId = !id && template ? runsOn(data, newDate).find((r) => r.templateId === template.id)?.id : undefined

  // One run per planned session per day: open the existing one instead.
  useEffect(() => {
    if (dupId && !savedRef.current) navigate(`/running/${encodeURIComponent(dupId)}`, { replace: true })
  }, [dupId])

  const fresh = useMemo(() => {
    const r = actions.newRun(newDate)
    // From the plan, or else the one run planned that day that is not done yet.
    let t = template
    if (!t && !qTemplate) {
      const open = sessionsFor(data, newDate).filter((x) => x.kind === 'run' && !isSessionDone(data, newDate, x))
      if (open.length === 1) t = open[0]
    }
    if (t) {
      r.type = t.runType ?? 'easy'
      r.templateId = t.id
      if (t.runType === 'interval' && t.intervals) r.intervals = Array.from({ length: t.intervals.count }, () => ({ distanceM: t!.intervals!.distanceM, timeS: 0 }))
    }
    return r
    // Built once per date + session; later data changes must not reset the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newDate, template?.id, qTemplate])

  const markSaved = () => {
    savedRef.current = true
  }

  if (id) {
    const run = data.runs.find((r) => r.id === id)
    if (!run) return <NotFound title="Run not found" text="This run may have been deleted, or the link is broken." backTo="/running" backLabel="Back to running" />
    return <RunForm key={run.id} initial={run} isNew={false} data={data} onSaved={markSaved} />
  }
  if (dupId && !savedRef.current) return null
  return <RunForm key={`${newDate}|${fresh.templateId ?? ''}`} initial={fresh} isNew data={data} onSaved={markSaved} />
}

function RunForm({ initial, isNew, data, onSaved }: { initial: RunLog; isNew: boolean; data: AppData; onSaved: () => void }) {
  const s = data.settings
  const now = today()
  const [base] = useState(initial)
  const [date, setDate] = useState(initial.date)
  const [type, setType] = useState<RunType>(initial.type)
  const [distText, setDistText] = useState(initial.distanceKm > 0 ? trimNum(distanceValue(initial.distanceKm, s)) : '')
  const [timeText, setTimeText] = useState(initial.durationS > 0 ? formatDuration(initial.durationS) : '')
  const [templateId, setTemplateId] = useState(initial.templateId ?? '')
  const [splits, setSplits] = useState<SplitDraft[]>(() => initial.intervals.map((x) => ({ key: uid(), dist: x.distanceM ? String(x.distanceM) : '', time: x.timeS ? formatDuration(x.timeS) : '' })))
  const [notes, setNotes] = useState(initial.notes)
  const [tried, setTried] = useState(false)

  const validDate = isISODate(date)

  // ---- main fields
  const distNum = parseNum(distText)
  const distKm = distNum != null && distNum > 0 ? distanceToKm(distNum, s) : 0
  const durS = parseDuration(timeText)
  const paceS = distKm > 0 && durS ? durS / distKm : null
  const dateProblem = !validDate ? 'Pick a date.' : date > now ? 'The date cannot be in the future.' : null
  const distProblem = distText.trim() && distNum == null ? 'Enter a number, for example 5.2.' : !(distKm > 0) ? 'Enter a distance above 0.' : null
  const timeProblem = timeText.trim() && durS == null ? 'Use mm:ss or h:mm:ss, for example 28:30.' : !(durS && durS > 0) ? 'Enter the total time.' : null
  // Unreadable text shows at once; missing values only after a save attempt.
  const distError = distText.trim() && distNum == null ? distProblem : tried ? distProblem : null
  const timeError = timeText.trim() && durS == null ? timeProblem : tried ? timeProblem : null

  // ---- planned session
  const daySessions = validDate ? sessionsFor(data, date).filter((t) => t.kind === 'run') : []
  const options = [{ value: '', label: 'Not a planned session' }, ...daySessions.map((t) => ({ value: t.id, label: t.title }))]
  if (templateId && !daySessions.some((t) => t.id === templateId)) {
    const t = data.templates.find((x) => x.id === templateId)
    options.push({ value: templateId, label: t ? `${t.title} (not planned this day)` : 'A deleted session' })
  }
  const tpl = data.templates.find((t) => t.id === templateId)
  const clash = templateId && validDate ? runsOn(data, date).find((r) => r.templateId === templateId && r.id !== base.id) : undefined
  const longT = tpl?.progressionKm?.length ? tpl : type === 'long' ? data.templates.find((t) => t.kind === 'run' && t.progressionKm?.length) : undefined
  const plannedKm = longT && validDate && (type === 'long' || tpl?.runType === 'long') ? longRunKm(data, longT, date) : null

  // ---- splits
  const parsed = splits.map((x) => {
    const d = parseNum(x.dist)
    const t = parseSplitTime(x.time)
    return {
      d,
      t,
      distErr: Boolean(x.dist.trim()) && (d == null || d <= 0),
      timeErr: Boolean(x.time.trim()) && t == null,
      pace: d && d > 0 && t && t > 0 ? t / (d / 1000) : null,
    }
  })
  const goodSplits = parsed.filter((p) => p.pace != null)
  const splitProblem = type === 'interval' && parsed.some((p) => p.distErr || p.timeErr)
  const fastestIdx = parsed.reduce((best, p, i) => (p.pace != null && (best < 0 || p.pace < (parsed[best].pace ?? Infinity)) ? i : best), -1)
  const splitDist = goodSplits.reduce((t, p) => t + (p.d ?? 0), 0)
  const splitTime = goodSplits.reduce((t, p) => t + (p.t ?? 0), 0)
  const avgSplitPace = splitDist > 0 ? splitTime / (splitDist / 1000) : null

  const setSplit = (i: number, patch: Partial<SplitDraft>) => setSplits((list) => list.map((x, k) => (k === i ? { ...x, ...patch } : x)))
  const addSplit = () => setSplits((list) => [...list, { key: uid(), dist: list[list.length - 1]?.dist ?? (tpl?.intervals ? String(tpl.intervals.distanceM) : '400'), time: '' }])
  const removeSplit = (i: number) => setSplits((list) => list.filter((_, k) => k !== i))

  const changeDate = (v: string) => {
    setDate(v)
    if (templateId && isISODate(v) && !sessionsFor(data, v).some((t) => t.id === templateId)) setTemplateId('')
  }
  const changeTemplate = (v: string) => {
    setTemplateId(v)
    const t = data.templates.find((x) => x.id === v)
    if (t?.runType) setType(t.runType)
    if (t?.runType === 'interval' && splits.every((x) => !x.time.trim())) setSplits(prefillSplits(t))
  }
  const changeType = (v: RunType) => {
    setType(v)
    if (v === 'interval' && splits.length === 0) {
      const src = tpl?.intervals ? tpl : daySessions.find((t) => t.intervals) ?? data.templates.find((t) => t.kind === 'run' && t.runType === 'interval' && t.intervals)
      setSplits(src ? prefillSplits(src) : [{ key: uid(), dist: '400', time: '' }])
    }
  }

  const save = () => {
    setTried(true)
    if (dateProblem || distProblem || timeProblem || splitProblem || clash || !durS) {
      toast('Check the highlighted fields', 'error')
      return
    }
    const intervals = type === 'interval' ? goodSplits.map((p) => ({ distanceM: Math.round(p.d ?? 0), timeS: p.t ?? 0 })) : []
    actions.saveRun({
      ...base,
      date,
      type,
      distanceKm: Math.round(distKm * 1000) / 1000,
      durationS: durS,
      intervals,
      notes: notes.trim(),
      templateId: templateId || null,
    })
    onSaved()
    toast(isNew ? 'Run saved' : 'Run updated', 'success')
    navigate('/running', { replace: true })
  }

  const remove = async () => {
    const ok = await confirm({
      title: 'Delete this run?',
      message: `${distance(base.distanceKm, s)} on ${formatLong(base.date)} will be removed. This cannot be undone.`,
      confirmLabel: 'Delete run',
      danger: true,
    })
    if (!ok) return
    onSaved()
    navigate('/running', { replace: true })
    actions.deleteRun(base.id)
    toast('Run deleted')
  }

  const errorText = (msg: string | null) => (msg ? <p className="mt-1 text-xs text-miss">{msg}</p> : null)

  return (
    <>
      <PageHeader title={isNew ? 'Log run' : 'Edit run'} subtitle={isNew ? 'Distance and time are all you need.' : formatLong(base.date)} backTo="/running" actions={isNew ? <TourButton id="run-new" /> : undefined} />
      <FeatureTour
        id="run-new"
        enabled={isNew}
        steps={[
          { target: 'run-basics', title: 'Distance and time', text: 'Enter how far and how long. Your pace is worked out for you, and personal bests update by themselves.' },
          { target: 'run-plan', title: 'Link it to your plan', text: 'Pick the planned run it was, so that day counts as done on Home and in your week.' },
        ]}
      />

      <div className="lg:grid lg:grid-cols-2 lg:items-start lg:gap-6">
        <div className="flex flex-col gap-3">
          <div className="card flex flex-col gap-4 p-4" data-tip="run-basics">
            <div>
              <Field label="Date">
                <DateTimeInput type="date" value={date} max={now} onChange={changeDate} invalid={Boolean(dateProblem)} />
              </Field>
              {errorText(dateProblem)}
            </div>
            <div>
              <span className="mb-1.5 block text-[13px] font-medium text-muted">Type</span>
              <Segmented label="Run type" value={type} onChange={changeType} options={RUN_TYPES} className="w-full" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Field label={`Distance (${s.distanceUnit})`}>
                  <Input
                    inputMode="decimal"
                    autoComplete="off"
                    value={distText}
                    onChange={(e) => setDistText(e.target.value)}
                    placeholder={s.distanceUnit === 'km' ? '5.0' : '3.1'}
                    aria-invalid={Boolean(distError) || undefined}
                    className={cx('tabular-nums', distError && 'border-miss/70')}
                  />
                </Field>
                {errorText(distError)}
              </div>
              <div>
                <Field label="Total time">
                  <Input
                    autoComplete="off"
                    value={timeText}
                    onChange={(e) => setTimeText(e.target.value)}
                    placeholder="28:30"
                    aria-invalid={Boolean(timeError) || undefined}
                    className={cx('tabular-nums', timeError && 'border-miss/70')}
                  />
                </Field>
                {errorText(timeError)}
              </div>
            </div>
            {plannedKm != null && (
              <div className="-mt-1 flex flex-wrap items-center gap-2 text-[13px] text-muted">
                <span>
                  Planned long run: <span className="font-medium tabular-nums text-text">{distance(plannedKm, s)}</span> (week {planWeek(data, date)})
                </span>
                {distKm === 0 && (
                  <button type="button" onClick={() => setDistText(trimNum(distanceValue(plannedKm, s)))} className="min-h-9 rounded-lg px-2 font-medium text-workout hover:bg-workout/10">
                    Use {distance(plannedKm, s)}
                  </button>
                )}
              </div>
            )}
            <div className="flex items-center justify-between gap-3 rounded-xl bg-surface2/60 px-4 py-3">
              <span className="text-sm text-muted">Average pace</span>
              <span className={cx('text-xl font-semibold tabular-nums', paceS ? 'text-workout' : 'text-faint')} aria-live="polite">
                {paceS ? pace(paceS, s) : '–'}
              </span>
            </div>
          </div>

          <div className="card p-4">
            <Field tip="run-plan" label="Planned session" hint={daySessions.length ? undefined : 'No run is planned on this day.'}>
              <Select value={templateId} onChange={changeTemplate} options={options} />
            </Field>
            {clash && (
              <p className="mt-2 text-xs text-miss">
                This session already has a run on this day.{' '}
                <a href={`#/running/${encodeURIComponent(clash.id)}`} className="font-medium underline">
                  Open that run
                </a>
              </p>
            )}
            {tpl && (
              <div className="mt-3 rounded-xl bg-surface2/50 px-3.5 py-3 text-[13px]">
                <div className="font-medium">{tpl.title}</div>
                {validDate && <div className="mt-0.5 font-medium tabular-nums text-workout">{planLine(data, tpl, date, s)}</div>}
                {tpl.purpose && <p className="mt-1 text-muted">{tpl.purpose}</p>}
                {tpl.steps.length > 0 && (
                  <ul className="mt-1.5 flex flex-col gap-0.5 text-muted">
                    {tpl.steps.map((x, i) => (
                      <li key={i} className="flex gap-2">
                        <span className="mt-[7px] size-1 shrink-0 rounded-full bg-faint" aria-hidden />
                        {x}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="mt-3 flex flex-col gap-3 lg:mt-0">
          {type === 'interval' && (
            <div className="card p-4">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-[15px] font-semibold">Intervals</h2>
                <span className="text-xs text-faint">Empty rows are skipped</span>
              </div>
              {splits.length > 0 && (
                <>
                  <div className="mt-3 grid grid-cols-[24px_minmax(0,1fr)_minmax(0,1fr)_44px] gap-2 text-xs text-faint" aria-hidden>
                    <span />
                    <span>Distance (m)</span>
                    <span>Time</span>
                    <span />
                  </div>
                  <ol className="mt-1.5 flex flex-col gap-2">
                    {splits.map((x, i) => {
                      const p = parsed[i]
                      return (
                        <li key={x.key} className="grid grid-cols-[24px_minmax(0,1fr)_minmax(0,1fr)_44px] items-start gap-2">
                          <span className={cx('pt-3 text-center text-sm font-medium tabular-nums', i === fastestIdx && goodSplits.length > 1 ? 'text-done' : 'text-muted')}>{i + 1}</span>
                          <div>
                            <Input
                              inputMode="numeric"
                              autoComplete="off"
                              value={x.dist}
                              onChange={(e) => setSplit(i, { dist: e.target.value })}
                              aria-label={`Interval ${i + 1} distance in metres`}
                              aria-invalid={p.distErr || undefined}
                              className={cx('tabular-nums', p.distErr && 'border-miss/70')}
                            />
                          </div>
                          <div>
                            <Input
                              autoComplete="off"
                              value={x.time}
                              onChange={(e) => setSplit(i, { time: e.target.value })}
                              placeholder="3:20"
                              aria-label={`Interval ${i + 1} time`}
                              aria-invalid={p.timeErr || undefined}
                              className={cx('tabular-nums', p.timeErr && 'border-miss/70')}
                            />
                            <span className={cx('mt-0.5 block text-[11.5px] tabular-nums', p.timeErr ? 'text-miss' : 'text-faint')}>{p.timeErr ? 'Use m:ss' : p.pace != null ? pace(p.pace, s) : ' '}</span>
                          </div>
                          <IconButton label={`Remove interval ${i + 1}`} onClick={() => removeSplit(i)} className="size-11">
                            <Trash2 className="size-4" />
                          </IconButton>
                        </li>
                      )
                    })}
                  </ol>
                </>
              )}
              <Button size="sm" variant="ghost" icon={<Plus className="size-4" />} onClick={addSplit} className="mt-2 h-11">
                Add interval
              </Button>
              {goodSplits.length > 0 && (
                <dl className="mt-3 grid grid-cols-2 gap-2 border-t border-line pt-3 text-sm">
                  <div>
                    <dt className="text-xs text-muted">Fastest</dt>
                    <dd className="font-semibold tabular-nums text-done">
                      {fastestIdx >= 0 ? `#${fastestIdx + 1} · ${formatDuration(parsed[fastestIdx].t ?? 0)}` : '–'}
                    </dd>
                    {fastestIdx >= 0 && <dd className="text-xs tabular-nums text-faint">{pace(parsed[fastestIdx].pace, s)}</dd>}
                  </div>
                  <div>
                    <dt className="text-xs text-muted">Average split pace</dt>
                    <dd className="font-semibold tabular-nums">{pace(avgSplitPace, s)}</dd>
                    <dd className="text-xs tabular-nums text-faint">
                      {goodSplits.length} {goodSplits.length === 1 ? 'interval' : 'intervals'} · {Math.round(splitDist)} m
                    </dd>
                  </div>
                </dl>
              )}
            </div>
          )}

          <div className="card p-4">
            <Field label="Notes">
              <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={4} placeholder="How did it feel? Route, weather, effort." />
            </Field>
          </div>
        </div>
      </div>

      <div className="mt-5 flex gap-2">
        {!isNew && (
          <Button variant="danger" icon={<Trash2 className="size-4" />} onClick={remove} className="shrink-0">
            Delete
          </Button>
        )}
        <Button variant="primary" size="lg" onClick={save} className="flex-1 sm:max-w-xs">
          {isNew ? 'Save run' : 'Save changes'}
        </Button>
      </div>
    </>
  )
}
