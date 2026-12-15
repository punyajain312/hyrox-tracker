// Ready-made habits and routines for a clean start. New accounts begin with no
// habits; these are offered during onboarding and on the Habits page.
import { DEFAULT_HABITS, DEFAULT_REMINDERS } from './defaults'
import type { AppData, Habit, HabitLink, HabitSchedule, ISODate, SessionKind, Settings, Weekday } from './types'

export type HabitCategory = 'morning' | 'health' | 'fitness' | 'mind' | 'focus' | 'evening'

export const CATEGORIES: { id: HabitCategory; label: string }[] = [
  { id: 'morning', label: 'Morning' },
  { id: 'health', label: 'Health' },
  { id: 'fitness', label: 'Fitness' },
  { id: 'mind', label: 'Mind' },
  { id: 'focus', label: 'Focus' },
  { id: 'evening', label: 'Evening' },
]

export interface HabitTemplate {
  id: string
  training?: true // needs workouts and running switched on
  name: string
  icon: string // a key of HABIT_ICONS
  category: HabitCategory
  // Daily unless set. 'plan-gym' and 'plan-run' follow the training plan.
  schedule?: HabitSchedule | 'plan-gym' | 'plan-run'
  target?: number
  unit?: string
  link?: HabitLink
  note?: string
  // Adding the habit raises the daily water / sleep goal to this.
  waterMl?: number
  sleepHours?: number
}

export const HABIT_TEMPLATES: HabitTemplate[] = [
  // Morning
  { id: 'wake-5', name: 'Wake up at 5 AM', icon: 'alarm', category: 'morning' },
  { id: 'wake-time', name: 'Wake up on time', icon: 'alarm', category: 'morning' },
  { id: 'make-bed', name: 'Make my bed', icon: 'bed', category: 'morning' },
  { id: 'no-phone-hour', name: 'No phone for the first hour', icon: 'phone-off', category: 'morning' },
  { id: 'sunlight', name: 'Morning sunlight: 10 minutes', icon: 'sunrise', category: 'morning' },
  { id: 'cold-shower', name: 'Cold shower', icon: 'snowflake', category: 'morning' },
  { id: 'stretch', name: 'Morning stretching', icon: 'stretch', category: 'morning' },
  // Health
  { id: 'water', name: 'Drink enough water', icon: 'droplet', category: 'health', link: 'water', note: 'Completes itself when the water log reaches your daily target.' },
  { id: 'water-gallon', name: 'Drink a gallon of water (3.8 L)', icon: 'droplet', category: 'health', link: 'water', waterMl: 3800, note: 'Completes itself when the water log reaches 3.8 L.' },
  { id: 'eat-clean', name: 'Eat clean, no junk food', icon: 'salad', category: 'health' },
  { id: 'diet', name: 'Follow my diet, no cheat meals', icon: 'utensils', category: 'health' },
  { id: 'no-sugar', name: 'No added sugar', icon: 'candy-off', category: 'health' },
  { id: 'no-alcohol', name: 'No alcohol', icon: 'wine-off', category: 'health' },
  { id: 'protein', name: 'Hit my protein target', icon: 'beef', category: 'health' },
  { id: 'vitamins', name: 'Take my vitamins', icon: 'pill', category: 'health' },
  { id: 'skincare-am', name: 'Morning skincare', icon: 'sparkles', category: 'health' },
  { id: 'skincare-pm', name: 'Night skincare', icon: 'gem', category: 'health' },
  // Fitness
  { id: 'workout-plan', name: 'Follow my workout plan', icon: 'dumbbell', category: 'fitness', training: true, schedule: 'plan-gym', link: 'workout', note: 'Completes itself when the day’s gym sessions are finished.' },
  { id: 'run-plan', name: 'Complete my running session', icon: 'footprints', category: 'fitness', training: true, schedule: 'plan-run', link: 'run', note: 'Completes itself when you log the day’s run.' },
  { id: 'workout-45', name: 'Workout: 45 minutes', icon: 'dumbbell', category: 'fitness' },
  { id: 'outdoor-45', name: 'Outdoor workout: 45 minutes', icon: 'trees', category: 'fitness' },
  { id: 'move-20', name: 'Move for 20 minutes', icon: 'zap', category: 'fitness' },
  { id: 'steps', name: 'Walk 10,000 steps', icon: 'footprints', category: 'fitness' },
  { id: 'walk-30', name: 'Walk outside: 30 minutes', icon: 'trees', category: 'fitness' },
  { id: 'mobility', name: 'Mobility: 10 minutes', icon: 'stretch', category: 'fitness' },
  // Mind
  { id: 'meditate', name: 'Meditate: 10 minutes', icon: 'brain', category: 'mind' },
  { id: 'journal', name: 'Journal', icon: 'pen', category: 'mind', link: 'journal', note: 'Completes itself when you save a journal entry.' },
  { id: 'gratitude', name: 'Write 3 things I am grateful for', icon: 'heart', category: 'mind' },
  { id: 'read-10', name: 'Read 10 pages', icon: 'book', category: 'mind', target: 10, unit: 'pages' },
  { id: 'read-20', name: 'Read for 20 minutes', icon: 'book', category: 'mind', target: 20, unit: 'min' },
  { id: 'learn-20', name: 'Learn something: 20 minutes', icon: 'graduation-cap', category: 'mind' },
  { id: 'progress-photo', name: 'Take a progress photo', icon: 'camera', category: 'mind' },
  // Focus
  { id: 'deep-work', name: 'Deep work: 2 hours', icon: 'target', category: 'focus', target: 2, unit: 'h' },
  { id: 'no-social', name: 'No social media', icon: 'ban', category: 'focus' },
  { id: 'no-reels', name: 'No short videos or reels', icon: 'eye-off', category: 'focus' },
  { id: 'screen-2h', name: 'Screen time under 2 hours', icon: 'hourglass', category: 'focus' },
  { id: 'plan-tomorrow', name: 'Plan tomorrow', icon: 'list-todo', category: 'focus' },
  // Evening
  { id: 'sleep-time', name: 'Sleep on time', icon: 'moon', category: 'evening' },
  { id: 'bed-10', name: 'In bed by 10 PM', icon: 'moon', category: 'evening' },
  { id: 'sleep-8', name: 'Sleep 8 hours', icon: 'bed', category: 'evening', link: 'sleep', sleepHours: 8, note: 'Completes itself when you log 8 hours of sleep or more.' },
  { id: 'no-screens-bed', name: 'No screens an hour before bed', icon: 'phone-off', category: 'evening' },
]

export interface Routine {
  id: string
  training?: true
  name: string
  tagline: string
  habits: string[] // template ids
  note?: string
}

// The routines people share in reels and shorts, made trackable.
export const ROUTINES: Routine[] = [
  {
    id: '75',
    name: '75-day challenge',
    tagline: 'The viral hard mode. Every item, every day, for 75 days.',
    habits: ['workout-45', 'outdoor-45', 'diet', 'no-alcohol', 'water-gallon', 'read-10', 'progress-photo'],
    note: 'The usual rule: miss one item and you start again from day 1.',
  },
  {
    id: 'monk',
    name: 'Monk mode',
    tagline: 'Cut the noise and do the work that matters.',
    habits: ['wake-5', 'no-social', 'deep-work', 'meditate', 'workout-45', 'read-20', 'eat-clean', 'bed-10'],
  },
  {
    id: '5am',
    name: '5 AM club',
    tagline: 'Win the morning: 20 minutes to move, reflect and learn.',
    habits: ['wake-5', 'move-20', 'journal', 'learn-20', 'no-phone-hour', 'sunlight'],
  },
  {
    id: 'detox',
    name: 'Dopamine detox',
    tagline: 'Less scrolling, more living.',
    habits: ['no-phone-hour', 'no-reels', 'screen-2h', 'walk-30', 'read-20', 'journal', 'no-screens-bed'],
  },
  {
    id: 'glow',
    name: 'Glow up',
    tagline: 'Look after yourself, inside and out.',
    habits: ['skincare-am', 'skincare-pm', 'water', 'steps', 'eat-clean', 'vitamins', 'sleep-8', 'gratitude'],
  },
  {
    id: 'athlete',
    training: true,
    name: 'Hybrid athlete',
    tagline: 'Train like you race: gym, runs and recovery.',
    habits: ['workout-plan', 'run-plan', 'protein', 'mobility', 'steps', 'water', 'sleep-8'],
  },
  {
    id: 'fit',
    name: 'Fit and healthy',
    tagline: 'Move every day, eat well, sleep well.',
    habits: ['workout-45', 'steps', 'protein', 'water', 'no-sugar', 'sleep-8'],
  },
]

export const templateById = (id: string) => HABIT_TEMPLATES.find((t) => t.id === id)

const GYM_KINDS: SessionKind[] = ['gym', 'hyrox', 'mobility']

// Weekdays of the training plan that have a session of the given kinds.
function planDays(data: AppData, kinds: SessionKind[]): Weekday[] {
  return data.week
    .filter((day) => day.sessionIds.some((id) => kinds.includes(data.templates.find((t) => t.id === id)?.kind as SessionKind)))
    .map((day) => day.weekday)
}

export function templateSchedule(data: AppData, t: HabitTemplate): HabitSchedule {
  if (t.schedule === 'plan-gym' || t.schedule === 'plan-run') {
    const days = planDays(data, t.schedule === 'plan-gym' ? GYM_KINDS : ['run'])
    return days.length ? { type: 'days', days } : { type: 'weekly', timesPerWeek: 3 }
  }
  return t.schedule ?? { type: 'daily' }
}

const norm = (s: string) => s.trim().toLowerCase()

// True when an active habit with the template's name already exists.
export function hasTemplate(data: AppData, t: HabitTemplate): boolean {
  return data.habits.some((h) => !h.archived && norm(h.name) === norm(t.name))
}

// Adds the chosen templates as habits, in order, skipping ones that already
// exist. Returns how many were added. Mutates `d` (use inside update()).
export function addTemplates(d: AppData, ids: string[], date: ISODate, makeId: () => string): number {
  let order = d.habits.length ? Math.max(...d.habits.map((h) => h.order)) + 1 : 0
  let added = 0
  const patch: Partial<Settings> = {}
  for (const id of [...new Set(ids)]) {
    const t = templateById(id)
    if (!t || hasTemplate(d, t)) continue
    const habit: Habit = {
      id: makeId(),
      name: t.name,
      icon: t.icon,
      schedule: templateSchedule(d, t),
      target: t.target ?? 1,
      unit: t.unit ?? '',
      link: t.link ?? 'none',
      note: t.note ?? '',
      archived: false,
      order: order++,
      createdAt: date,
    }
    d.habits.push(habit)
    added++
    if (t.waterMl) patch.waterTargetMl = Math.max(patch.waterTargetMl ?? 0, t.waterMl)
    if (t.sleepHours) patch.sleepTargetHours = Math.max(patch.sleepTargetHours ?? 0, t.sleepHours)
  }
  if (patch.waterTargetMl && patch.waterTargetMl > d.settings.waterTargetMl) d.settings.waterTargetMl = patch.waterTargetMl
  if (patch.sleepTargetHours && patch.sleepTargetHours > d.settings.sleepTargetHours) d.settings.sleepTargetHours = patch.sleepTargetHours
  return added
}

// Nothing has been logged on this device and the only habits are the
// built-in ones from before new accounts started empty.
export function isUntouched(d: AppData): boolean {
  const defaults = new Map(DEFAULT_HABITS.map((h) => [h.id, h.name]))
  return (
    Object.keys(d.habitLogs).length === 0 &&
    Object.keys(d.workouts).length === 0 &&
    d.runs.length === 0 &&
    Object.keys(d.days).length === 0 &&
    Object.keys(d.journal).length === 0 &&
    d.habits.every((h) => defaults.get(h.id) === h.name)
  )
}

// The built-in morning reminder names habits a new account no longer has.
const MORNING = DEFAULT_REMINDERS.find((r) => r.id === 'r-morning')!

// Turns untouched data into a clean start: no habits, and no reminder that
// refers to them. Mutates `d`.
export function cleanStart(d: AppData): void {
  d.habits = []
  d.settings.training = false
  d.reminders = d.reminders.filter((r) => !(r.id === MORNING.id && r.label === MORNING.label))
}
