import { Archive, ArchiveRestore, Trash2 } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'
import type { PageProps } from '../App'
import { back, navigate } from '../lib/router'
import { actions, toast, useData } from '../lib/store'
import type { Habit, HabitLink, HabitSchedule, Weekday } from '../lib/types'
import { Badge, Button, Card, DayPicker, Field, Input, NumberStepper, PageHeader, Segmented, Textarea, confirm, cx } from '../ui'
import { HABIT_ICONS, HabitIcon } from '../ui/icons'
import { trainingOn } from '../lib/logic'
import { LINKS, NotFound, linkInfo, scheduleSummary } from './home/habitHelpers'
import { FeatureTour, TourButton } from '../ui/FeatureTour'

type SchedType = HabitSchedule['type']
type Mode = 'check' | 'count'

export default function HabitEditor({ params }: PageProps) {
  const data = useData()
  const id = params.id
  const existing = id ? data.habits.find((h) => h.id === id) : undefined
  if (id && !existing) {
    return (
      <div>
        <PageHeader title="Edit habit" backTo="/habits" />
        <NotFound title="Habit not found" text="It may have been deleted. Your other habits are still here." href="#/habits?tab=all" linkLabel="Back to habits" />
      </div>
    )
  }
  return <EditorForm key={id ?? 'new'} initial={existing} />
}

const iconLabel = (k: string) => {
  const s = k.replace(/-/g, ' ')
  return s.charAt(0).toUpperCase() + s.slice(1)
}

function EditorForm({ initial }: { initial?: Habit }) {
  const data = useData()
  const isNew = !initial
  const uid = useId()
  const [draft, setDraft] = useState<Habit>(() => (initial ? structuredClone(initial) : actions.newHabit()))
  const [schedType, setSchedType] = useState<SchedType>(initial?.schedule.type ?? 'daily')
  const [days, setDays] = useState<Weekday[]>(initial?.schedule.type === 'days' ? initial.schedule.days : [0, 2, 4])
  const [times, setTimes] = useState<number | null>(initial?.schedule.type === 'weekly' ? initial.schedule.timesPerWeek : 3)
  const [mode, setMode] = useState<Mode>(initial && initial.target > 1 ? 'count' : 'check')
  const [target, setTarget] = useState<number | null>(initial && initial.target > 1 ? initial.target : 10)
  const [unit, setUnit] = useState(initial && initial.target > 1 ? initial.unit : '')
  const [tried, setTried] = useState(false)

  // The saved record, which may have been archived or restored meanwhile.
  const saved = initial ? data.habits.find((h) => h.id === initial.id) : undefined
  const set = <K extends keyof Habit>(k: K, v: Habit[K]) => setDraft((d) => ({ ...d, [k]: v }))

  const schedule: HabitSchedule = schedType === 'daily' ? { type: 'daily' } : schedType === 'days' ? { type: 'days', days } : { type: 'weekly', timesPerWeek: Math.round(times ?? 0) }

  const errors: Partial<Record<'name' | 'days' | 'times' | 'target' | 'unit', string>> = {}
  if (!draft.name.trim()) errors.name = 'Give the habit a name.'
  else if (draft.name.trim().length > 60) errors.name = 'Keep the name under 60 characters.'
  if (schedType === 'days' && days.length === 0) errors.days = 'Pick at least one day.'
  if (schedType === 'weekly' && (times == null || !Number.isInteger(times) || times < 1 || times > 7)) errors.times = 'Choose between 1 and 7 times a week.'
  if (mode === 'count' && (target == null || !Number.isInteger(target) || target < 2)) errors.target = 'Use a whole number of 2 or more. For a single tick, choose Simple check.'
  if (mode === 'count' && target != null && target > 10000) errors.target = 'That target is too large.'
  if (mode === 'count' && unit.trim().length > 20) errors.unit = 'Keep the unit short, like "min" or "glasses".'
  const valid = Object.keys(errors).length === 0
  const err = (k: keyof typeof errors) => (tried ? errors[k] : undefined)

  const save = () => {
    setTried(true)
    if (!valid) {
      toast('Check the highlighted fields', 'error')
      return
    }
    const habit: Habit = {
      ...draft,
      name: draft.name.trim(),
      schedule,
      target: mode === 'count' ? Math.round(target ?? 1) : 1,
      unit: mode === 'count' ? unit.trim() : '',
      note: draft.note.trim(),
      archived: saved?.archived ?? false,
      order: saved?.order ?? draft.order,
      createdAt: saved?.createdAt ?? draft.createdAt,
    }
    actions.saveHabit(habit)
    toast(isNew ? 'Habit added' : 'Habit saved', 'success')
    navigate(`/habits/${habit.id}`, { replace: true })
  }

  const toggleArchive = () => {
    if (!saved) return
    if (saved.archived) {
      actions.archiveHabit(saved.id, false)
      toast('Habit restored', 'success')
    } else {
      navigate('/habits?tab=all', { replace: true })
      actions.archiveHabit(saved.id, true)
      toast('Habit archived. Its history is kept.', 'success')
    }
  }

  const remove = async () => {
    if (!saved) return
    const ok = await confirm({
      title: 'Delete this habit?',
      message: `“${saved.name}” and its whole history will be removed. This cannot be undone. Archive it instead if you want to keep the history.`,
      confirmLabel: 'Delete habit',
      danger: true,
    })
    if (!ok) return
    // Leave first so this page never renders the deleted habit as "not found".
    navigate('/habits?tab=all', { replace: true })
    actions.deleteHabit(saved.id)
    toast('Habit deleted')
  }

  const preview = (
    <div className="flex items-center gap-3">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-surface2 text-text">
        <HabitIcon name={draft.icon} className="size-5" />
      </span>
      <div className="min-w-0">
        <div className={cx('truncate font-medium', !draft.name.trim() && 'text-faint')}>{draft.name.trim() || 'Habit name'}</div>
        <div className="truncate text-xs text-muted">
          {scheduleSummary(schedule)}
          {mode === 'count' && target && target > 1 ? ` · ${target}${unit.trim() ? ' ' + unit.trim() : ''} a day` : ''}
          {draft.link !== 'none' ? ` · Auto: ${linkInfo(draft.link, data.settings).label.toLowerCase()}` : ''}
        </div>
      </div>
    </div>
  )

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <PageHeader
        title={isNew ? 'New habit' : 'Edit habit'}
        actions={isNew ? <TourButton id="habit-new" /> : undefined}
        subtitle={saved?.archived ? <Badge tone="rest">Archived</Badge> : undefined}
        backTo={isNew ? '/habits' : `/habits/${initial?.id}`}
      />
      <FeatureTour
        id="habit-new"
        enabled={isNew}
        steps={[
          { target: 'name', title: 'Name your habit', text: 'Small and specific works best, like “Read 10 pages” or “Walk after lunch”. Pick an icon to spot it at a glance.' },
          { target: 'schedule', title: 'Choose when it is due', text: 'Every day, chosen days, or a number of times a week. It only shows on Home on the days it is due.' },
          { target: 'target', title: 'A tick or a count', text: 'Leave the target at 1 for a simple tick. Set a number and a unit, like 8 glasses, to count up through the day.' },
          { target: 'link', title: 'Let it tick itself', text: 'Link it to your water, sleep or journal log and it completes on its own when you reach the goal.' },
          { title: 'Save it', text: 'Tap Add habit. It shows on Home today, and your streak starts with the first tick.' },
        ]}
      />

      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start lg:gap-6">
        <div className="flex flex-col gap-6">
          <Card className="p-5" tip="name">
            <Field label="Name">
              <Input
                value={draft.name}
                onChange={(e) => set('name', e.target.value)}
                placeholder="e.g. Morning stretching"
                maxLength={80}
                autoFocus={isNew}
                autoComplete="off"
                aria-invalid={Boolean(err('name'))}
                aria-describedby={err('name') ? `${uid}-name` : undefined}
                className={cx(err('name') && 'border-miss/70')}
              />
            </Field>
            <ErrorText id={`${uid}-name`} text={err('name')} />

            <Group label="Icon" className="mt-5">
              <div className="grid grid-cols-6 gap-2 sm:grid-cols-10">
                {Object.keys(HABIT_ICONS).map((k) => {
                  const on = draft.icon === k
                  return (
                    <button
                      key={k}
                      type="button"
                      aria-pressed={on}
                      aria-label={iconLabel(k)}
                      title={iconLabel(k)}
                      onClick={() => set('icon', k)}
                      className={cx('flex h-11 items-center justify-center rounded-xl border transition-colors', on ? 'border-transparent bg-text text-bg' : 'border-line bg-surface2 text-muted hover:text-text')}
                    >
                      <HabitIcon name={k} className="size-5" />
                    </button>
                  )
                })}
              </div>
            </Group>
          </Card>

          <Card className="p-5" tip="schedule">
            <Group label="Schedule">
              <Segmented<SchedType>
                label="Schedule"
                value={schedType}
                onChange={setSchedType}
                options={[
                  { value: 'daily', label: 'Every day' },
                  { value: 'days', label: <Short short="Some days" long="Specific days" /> },
                  { value: 'weekly', label: <Short short="Per week" long="Times per week" /> },
                ]}
                className="w-full"
              />
              <div className="mt-4">
                {schedType === 'daily' && <p className="text-sm text-muted">Shows up every day.</p>}
                {schedType === 'days' && (
                  <>
                    <DayPicker value={days} onChange={setDays} label="Days the habit is due" />
                    <ErrorText text={err('days')} />
                    {!err('days') && <p className="mt-2 text-sm text-muted">Shows up only on these days.</p>}
                  </>
                )}
                {schedType === 'weekly' && (
                  <>
                    <div className="mb-1.5 text-[13px] font-medium text-muted">Times per week</div>
                    <NumberStepper value={times} onChange={setTimes} step={1} min={1} max={7} decimals={0} label="Times per week" className="w-40" />
                    <ErrorText text={err('times')} />
                    {!err('times') && <p className="mt-2 text-sm text-muted">Shows up each day until you have done it {times ?? 0} {times === 1 ? 'time' : 'times'} that week.</p>}
                  </>
                )}
              </div>
            </Group>
          </Card>

          <Card className="p-5" tip="target">
            <Group label="Daily target">
              <Segmented<Mode>
                label="Daily target"
                value={mode}
                onChange={setMode}
                options={[
                  { value: 'check', label: 'Simple check' },
                  { value: 'count', label: 'Count' },
                ]}
                className="w-full sm:w-auto sm:min-w-[260px]"
              />
              {mode === 'check' ? (
                <p className="mt-3 text-sm text-muted">Done with one tick.</p>
              ) : (
                <div className="mt-4">
                  <div className="grid grid-cols-[minmax(0,10rem)_minmax(0,1fr)] gap-3">
                    <div>
                      <div className="mb-1.5 text-[13px] font-medium text-muted">Target</div>
                      <NumberStepper value={target} onChange={setTarget} step={1} min={0} max={10000} decimals={0} label="Target per day" />
                    </div>
                    <Field label="Unit">
                      <Input value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="min, glasses, pages" maxLength={30} autoComplete="off" />
                    </Field>
                  </div>
                  <ErrorText text={err('target') ?? err('unit')} />
                  {!err('target') && !err('unit') && target != null && target > 1 && (
                    <p className="mt-2 text-sm text-muted">
                      Done when you reach {target}
                      {unit.trim() ? ` ${unit.trim()}` : ''} in a day. Count up with − and + from Home.
                    </p>
                  )}
                </div>
              )}
            </Group>
          </Card>

          <Card className="p-5" tip="link">
            <Group label="Auto-complete" hint="Tick this habit for you from what you already log.">
              <div role="radiogroup" aria-label="Auto-complete" className="-mx-2 flex flex-col">
                {LINKS.filter((l) => trainingOn(data) || (l !== 'workout' && l !== 'run') || draft.link === l).map((l: HabitLink) => {
                  const on = draft.link === l
                  const info = linkInfo(l, data.settings)
                  return (
                    <button
                      key={l}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => set('link', l)}
                      className={cx('flex min-h-[56px] w-full items-start gap-3 rounded-xl px-2 py-2.5 text-left transition-colors', on ? 'bg-surface2' : 'hover:bg-surface2/60')}
                    >
                      <span className={cx('mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border-2', on ? 'border-done' : 'border-faint/70')} aria-hidden>
                        {on && <span className="size-2.5 rounded-full bg-done" />}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-[15px]">{l === 'none' ? 'Off' : info.label}</span>
                        <span className="block text-[13px] text-muted">{info.text}</span>
                      </span>
                    </button>
                  )
                })}
              </div>
            </Group>
          </Card>

          <Card className="p-5">
            <Field label="Note" hint="Optional. Shown on the habit's page.">
              <Textarea value={draft.note} onChange={(e) => set('note', e.target.value)} placeholder="Why it matters, or how you do it" maxLength={500} />
            </Field>
          </Card>
        </div>

        <div className="flex flex-col gap-4 lg:sticky lg:top-6">
          <Card className="hidden p-5 lg:block">
            <div className="mb-3 text-[13px] font-medium text-muted">Preview</div>
            {preview}
            <div className="mt-5 flex flex-col gap-2">
              <Button type="submit" variant="primary">
                {isNew ? 'Add habit' : 'Save changes'}
              </Button>
              <Button variant="ghost" onClick={() => back(isNew ? '/habits' : `/habits/${initial?.id}`)}>
                Cancel
              </Button>
            </div>
          </Card>

          {saved && (
            <Card className="p-5">
              <div className="text-[15px] font-semibold">Manage</div>
              <p className="mt-1 text-sm text-muted">{saved.archived ? 'This habit is archived. Restore it to see it on your days again.' : 'Archive hides the habit from your days and keeps its history.'}</p>
              <div className="mt-4 flex flex-col gap-2">
                <Button icon={saved.archived ? <ArchiveRestore className="size-4" /> : <Archive className="size-4" />} onClick={toggleArchive}>
                  {saved.archived ? 'Restore habit' : 'Archive habit'}
                </Button>
                <Button variant="danger" icon={<Trash2 className="size-4" />} onClick={() => void remove()}>
                  Delete habit
                </Button>
              </div>
            </Card>
          )}
        </div>
      </div>

      {/* Phones: save sits above the bottom bar, in reach of the thumb. */}
      <div className="sticky bottom-[calc(61px+env(safe-area-inset-bottom))] z-20 -mx-4 mt-6 border-t border-line bg-bg/90 px-4 py-3 backdrop-blur-xl sm:-mx-6 sm:px-6 lg:hidden">
        <div className="flex gap-2">
          <Button variant="ghost" className="flex-1" onClick={() => back(isNew ? '/habits' : `/habits/${initial?.id}`)}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" className="flex-[2]">
            {isNew ? 'Add habit' : 'Save changes'}
          </Button>
        </div>
      </div>
    </form>
  )
}

// A shorter label on phones, the full one from sm up.
function Short({ short, long }: { short: string; long: string }) {
  return (
    <>
      <span className="sm:hidden">{short}</span>
      <span className="hidden sm:inline">{long}</span>
    </>
  )
}

function Group({ label, hint, children, className }: { label: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <fieldset className={cx('min-w-0', className)}>
      <legend className="mb-1.5 text-[13px] font-medium text-muted">{label}</legend>
      {hint && <p className="-mt-0.5 mb-3 text-sm text-faint">{hint}</p>}
      {children}
    </fieldset>
  )
}

function ErrorText({ text, id }: { text?: string; id?: string }) {
  if (!text) return null
  return (
    <p id={id} role="alert" className="mt-1.5 text-[13px] text-miss">
      {text}
    </p>
  )
}
