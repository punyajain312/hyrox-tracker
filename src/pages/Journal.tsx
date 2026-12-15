import { Annoyed, ChevronLeft, ChevronRight, Frown, Laugh, Meh, NotebookPen, Smile, Trash2, type LucideIcon } from 'lucide-react'
import { useEffect, useMemo, useState, type MouseEvent } from 'react'
import type { PageProps } from '../App'
import { addDays, formatLong, today, weekdayOf } from '../lib/dates'
import { isSessionDone, sessionsFor } from '../lib/logic'
import { navigate } from '../lib/router'
import { actions, toast, useData } from '../lib/store'
import type { AppData, ISODate, JournalEntry } from '../lib/types'
import { Button, Card, Field, IconButton, PageHeader, Textarea, confirm, cx, type Tone } from '../ui'
import { NotFound, isValidDate, relativeDay } from './home/habitHelpers'
import { FeatureTour, TourButton } from '../ui/FeatureTour'

type Mood = NonNullable<JournalEntry['mood']>
type TextKey = 'day' | 'accomplished' | 'workout' | 'energy' | 'improve' | 'notes'

const MOODS: { value: Mood; label: string; icon: LucideIcon; tone: Tone; text: string }[] = [
  { value: 1, label: 'Awful', icon: Frown, tone: 'miss', text: 'text-miss' },
  { value: 2, label: 'Low', icon: Annoyed, tone: 'remind', text: 'text-remind' },
  { value: 3, label: 'Okay', icon: Meh, tone: 'text', text: 'text-muted' },
  { value: 4, label: 'Good', icon: Smile, tone: 'done', text: 'text-done' },
  { value: 5, label: 'Great', icon: Laugh, tone: 'done', text: 'text-done' },
]

const MOOD_ON: Record<Tone, string> = {
  miss: 'border-miss/60 bg-miss/15 text-miss',
  remind: 'border-remind/60 bg-remind/15 text-remind',
  text: 'border-faint/70 bg-surface2 text-text',
  done: 'border-done/60 bg-done/15 text-done',
  workout: 'border-workout/60 bg-workout/15 text-workout',
  rest: 'border-line bg-surface2 text-muted',
}

const QUESTIONS: { key: Exclude<TextKey, 'notes'>; label: string }[] = [
  { key: 'day', label: 'How was my day?' },
  { key: 'accomplished', label: 'What did I accomplish?' },
  { key: 'workout', label: 'How was my workout?' },
  { key: 'energy', label: 'How was my energy?' },
  { key: 'improve', label: 'What can I improve tomorrow?' },
]
const TEXT_KEYS: TextKey[] = ['day', 'accomplished', 'workout', 'energy', 'improve', 'notes']

const journalPath = (d: ISODate) => (d === today() ? '/journal' : `/journal/${d}`)

export default function Journal({ params }: PageProps) {
  const now = today()
  const date = params.date ?? now
  if (!isValidDate(date) || date > now) {
    return (
      <div>
        <PageHeader title="Journal" />
        <NotFound
          title={isValidDate(date) ? 'That day has not happened yet' : 'Entry not found'}
          text={isValidDate(date) ? 'You can write about today or any day before it.' : 'That link does not point to a valid date.'}
          href="#/journal"
          linkLabel="Go to today's entry"
        />
      </div>
    )
  }
  return <JournalDay key={date} date={date} now={now} />
}

function JournalDay({ date, now }: { date: ISODate; now: ISODate }) {
  const data = useData()
  const saved = data.journal[date]
  const base = saved ?? actions.emptyJournal(date)
  const [draft, setDraft] = useState<JournalEntry>(() => (saved ? { ...saved } : actions.emptyJournal(date)))

  const dirty = draft.mood !== base.mood || TEXT_KEYS.some((k) => draft[k].trim() !== base[k].trim())
  const empty = !draft.mood && TEXT_KEYS.every((k) => !draft[k].trim())

  // A plain browser warning if the tab is closed with unsaved edits.
  useEffect(() => {
    if (!dirty) return
    const onBefore = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    addEventListener('beforeunload', onBefore)
    return () => removeEventListener('beforeunload', onBefore)
  }, [dirty])

  const leave = async (to: ISODate) => {
    if (dirty) {
      const ok = await confirm({ title: 'Discard unsaved changes?', message: 'Your edits to this entry have not been saved.', confirmLabel: 'Discard', danger: true })
      if (!ok) return
    }
    navigate(journalPath(to), { replace: true })
  }

  const save = () => {
    if (empty) {
      toast(saved ? 'The entry is empty. Delete it instead?' : 'Pick a mood or write a few words first')
      return
    }
    const entry: JournalEntry = { ...draft }
    for (const k of TEXT_KEYS) entry[k] = draft[k].trim()
    actions.saveJournal(entry)
    setDraft(entry)
    toast('Journal saved', 'success')
  }

  const remove = async () => {
    const ok = await confirm({ title: 'Delete this entry?', message: `Your journal entry for ${formatLong(date)} will be removed. This cannot be undone.`, confirmLabel: 'Delete entry', danger: true })
    if (!ok) return
    actions.deleteJournal(date)
    setDraft(actions.emptyJournal(date))
    toast('Entry deleted')
  }

  const set = (k: TextKey, v: string) => setDraft((d) => ({ ...d, [k]: v }))
  const workoutHint = useMemo(() => planHint(data, date), [data, date])

  let status: { text: string; className: string }
  if (dirty) status = { text: 'Unsaved changes', className: 'text-remind' }
  else if (saved) status = { text: `Saved${saved.updatedAt ? ' at ' + new Date(saved.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}`, className: 'text-muted' }
  else status = { text: 'Not written yet', className: 'text-faint' }

  return (
    <div>
      <PageHeader title="Journal" subtitle="A few honest lines at the end of the day." actions={<TourButton id="journal" />} />
      <FeatureTour
        id="journal"
        steps={[
          { target: 'journal-day', title: 'Pick the day', text: 'It opens on today. Use the arrows to go back and fill in a day you missed.' },
          { target: 'journal-entry', title: 'Two minutes is enough', text: 'Choose a mood and write a few lines: what went well, what to change. A habit linked to the journal ticks itself when you save.' },
        ]}
      />

      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start">
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault()
            save()
          }}
          className="min-w-0"
        >
          <Card className="mb-4 p-2" tip="journal-day">
            <div className="flex items-center justify-between gap-2">
              <IconButton label="Previous day" className="size-11" onClick={() => void leave(addDays(date, -1))}>
                <ChevronLeft className="size-5" />
              </IconButton>
              <div className="min-w-0 text-center">
                <div className="truncate font-medium">{relativeDay(date, now)}</div>
                <div className={cx('truncate text-xs', status.className)} aria-live="polite">
                  {date === now || date === addDays(now, -1) ? `${formatLong(date)} · ` : ''}
                  {status.text}
                </div>
              </div>
              <IconButton label="Next day" className="size-11 disabled:opacity-30" disabled={date >= now} onClick={() => void leave(addDays(date, 1))}>
                <ChevronRight className="size-5" />
              </IconButton>
            </div>
          </Card>

          <Card className="p-5" tip="journal-entry">
            <fieldset>
              <legend className="mb-2 text-[13px] font-medium text-muted">Mood</legend>
              <div role="radiogroup" aria-label="Mood" className="grid grid-cols-5 gap-2">
                {MOODS.map((m) => {
                  const on = draft.mood === m.value
                  const Icon = m.icon
                  return (
                    <button
                      key={m.value}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => setDraft((d) => ({ ...d, mood: on ? null : m.value }))}
                      className={cx(
                        'flex h-[72px] flex-col items-center justify-center gap-1.5 rounded-2xl border text-xs font-medium transition active:scale-[.97]',
                        on ? MOOD_ON[m.tone] : 'border-line bg-surface2 text-muted hover:text-text',
                      )}
                    >
                      <Icon className={cx('size-6', on && 'animate-pop')} strokeWidth={1.8} aria-hidden />
                      {m.label}
                    </button>
                  )
                })}
              </div>
            </fieldset>

            <div className="mt-6 flex flex-col gap-5">
              {QUESTIONS.map((q) => (
                <Field key={q.key} label={q.label} hint={q.key === 'workout' ? workoutHint : undefined}>
                  <Textarea value={draft[q.key]} onChange={(e) => set(q.key, e.target.value)} rows={2} maxLength={4000} />
                </Field>
              ))}
              <Field label="Notes" hint="Optional. Anything else worth remembering.">
                <Textarea value={draft.notes} onChange={(e) => set('notes', e.target.value)} rows={3} maxLength={8000} />
              </Field>
            </div>
          </Card>

          {/* Phones: actions sit above the bottom bar, in reach of the thumb. */}
          <div className="sticky bottom-[calc(61px+env(safe-area-inset-bottom))] z-20 -mx-4 mt-4 border-t border-line bg-bg/90 px-4 py-3 backdrop-blur-xl sm:-mx-6 sm:px-6 lg:static lg:mx-0 lg:border-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none">
            <div className="flex gap-2">
              {saved && (
                <Button variant="danger" icon={<Trash2 className="size-4" />} onClick={() => void remove()} aria-label="Delete entry" className="px-3.5 lg:px-4">
                  <span className="hidden sm:inline">Delete</span>
                </Button>
              )}
              <Button type="submit" variant="primary" className="flex-1 lg:flex-none lg:px-8" disabled={!dirty && Boolean(saved)}>
                {saved && !dirty ? 'Saved' : 'Save'}
              </Button>
            </div>
          </div>
        </form>

        <Recent data={data} date={date} now={now} dirty={dirty} />
      </div>
    </div>
  )
}

function planHint(data: AppData, date: ISODate): string {
  const sessions = sessionsFor(data, date)
  if (!sessions.length) return `Planned: ${data.week[weekdayOf(date)]?.label || 'rest day'}`
  const done = sessions.filter((t) => isSessionDone(data, date, t)).length
  return `Planned: ${data.week[weekdayOf(date)]?.label || sessions.map((t) => t.title).join(', ')} · ${done} of ${sessions.length} done`
}

function firstLine(e: JournalEntry): string {
  for (const k of TEXT_KEYS) {
    const t = e[k].trim()
    if (t) return t.split('\n')[0]
  }
  return ''
}

function Recent({ data, date, now, dirty }: { data: AppData; date: ISODate; now: ISODate; dirty: boolean }) {
  const entries = useMemo(
    () =>
      Object.values(data.journal)
        .sort((a, b) => (a.date < b.date ? 1 : -1))
        .slice(0, 14),
    [data],
  )

  const open = async (e: MouseEvent<HTMLAnchorElement>, to: ISODate) => {
    if (!dirty || to === date) return
    e.preventDefault()
    const ok = await confirm({ title: 'Discard unsaved changes?', message: 'Your edits to this entry have not been saved.', confirmLabel: 'Discard', danger: true })
    if (ok) navigate(journalPath(to))
  }

  return (
    <section className="lg:sticky lg:top-6">
      <h2 className="mb-3 text-[15px] font-semibold">Recent entries</h2>
      {entries.length ? (
        <div className="card divide-y divide-line/70 overflow-hidden">
          {entries.map((e) => {
            const mood = MOODS.find((m) => m.value === e.mood)
            const Icon = mood?.icon ?? NotebookPen
            const current = e.date === date
            const line = firstLine(e)
            return (
              <a
                key={e.date}
                href={`#${journalPath(e.date)}`}
                onClick={(ev) => void open(ev, e.date)}
                aria-current={current ? 'page' : undefined}
                className={cx('flex min-h-[60px] items-start gap-3 px-4 py-3 transition-colors hover:bg-surface2/60', current && 'bg-surface2')}
              >
                <Icon className={cx('mt-0.5 size-[18px] shrink-0', mood ? mood.text : 'text-faint')} strokeWidth={1.8} aria-hidden />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-sm font-medium">{relativeDay(e.date, now)}</span>
                    {mood && <span className="shrink-0 text-xs text-muted">{mood.label}</span>}
                  </div>
                  <p className="mt-0.5 truncate text-sm text-muted">{line || 'Mood only'}</p>
                </div>
              </a>
            )
          })}
        </div>
      ) : (
        <div className="card px-5 py-8 text-center">
          <NotebookPen className="mx-auto size-5 text-faint" aria-hidden />
          <p className="mt-2 text-sm font-medium">No entries yet</p>
          <p className="mt-1 text-sm text-muted">Saved entries show up here, newest first.</p>
        </div>
      )}
    </section>
  )
}
