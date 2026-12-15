// Every piece of saved data. Dates are local calendar dates as "YYYY-MM-DD"
// (see dates.ts); weekdays are 0 = Monday ... 6 = Sunday throughout.
// Distances are stored in km or metres and weights in kg; the Units setting
// only changes how they are shown.

export type ISODate = string
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6

export type HabitSchedule =
  | { type: 'daily' }
  | { type: 'days'; days: Weekday[] }
  | { type: 'weekly'; timesPerWeek: number }

// Some habits complete themselves from other data, e.g. "Drink sufficient
// water" once the water log reaches the target.
export type HabitLink = 'none' | 'workout' | 'run' | 'water' | 'sleep' | 'journal'

export interface Habit {
  id: string
  name: string
  icon: string // a key of HABIT_ICONS (ui/icons.tsx)
  schedule: HabitSchedule
  // 1 = a simple check. Above 1, the habit has a count to reach (e.g. 8 glasses).
  target: number
  unit: string
  link: HabitLink
  note: string
  archived: boolean
  order: number
  createdAt: ISODate
}

// One record per habit per day, keyed `${habitId}|${date}`, so a day can never
// hold two records for the same habit.
export interface HabitLog {
  habitId: string
  date: ISODate
  value: number
  done: boolean
  note: string
}

export type SessionKind = 'gym' | 'run' | 'hyrox' | 'mobility'
export type RunType = 'interval' | 'easy' | 'long' | 'other'

// The eight HYROX race stations plus the runs between them. An exercise
// tagged with a station is the gym substitute used to train for it.
export type StationId = 'run' | 'ski' | 'sledPush' | 'sledPull' | 'bbj' | 'row' | 'farmer' | 'lunges' | 'wallBall'

export interface ExerciseTemplate {
  id: string
  name: string
  station?: StationId
  // HYROX stations that use a weight show a weight field in the round tracker.
  weighted?: boolean
  sets: number
  // Reps per set, or seconds for a hold, or metres for a carry/lunge distance.
  reps: number
  repsUnit: 'reps' | 'steps' | 'reps each leg' | 'm' | 's' | 'min'
  note: string
}

export interface SessionTemplate {
  id: string
  kind: SessionKind
  title: string
  purpose: string
  // Gym and mobility sessions: exercises with sets. HYROX: the stations of one round.
  exercises: ExerciseTemplate[]
  steps: string[] // plain-language plan lines (warm-up, intervals, cool-down...)
  runType?: RunType
  intervals?: { count: number; distanceM: number; recoveryS: number }
  targetMinutes?: [number, number]
  // Long-run distance for week 1, 2, 3... of the plan (then it repeats).
  progressionKm?: number[]
  rounds?: number
  restBetweenRoundsS?: number
}

export interface DayPlan {
  weekday: Weekday
  label: string
  sessionIds: string[] // empty = rest day
  note: string
}

export interface SetLog {
  reps: number | null
  weightKg: number | null
  done: boolean
}

export interface ExerciseLog {
  exerciseId: string
  name: string
  targetSets: number
  targetReps: number
  repsUnit: ExerciseTemplate['repsUnit']
  sets: SetLog[]
  done: boolean
  note: string
}

export interface RoundLog {
  index: number
  items: { exerciseId: string; name: string; target: string; done: boolean; weightKg?: number | null }[]
  durationS: number | null
  restS: number | null
  done: boolean
}

// One record per session per day, keyed `${date}|${templateId}`.
export interface WorkoutLog {
  id: string
  date: ISODate
  templateId: string
  kind: SessionKind
  title: string
  startedAt: number | null // epoch ms, while a timer runs
  durationMin: number | null
  completed: boolean
  // How hard it felt, 1 (easy) to 10 (all out). Drives progression suggestions.
  rpe?: number | null
  notes: string
  exercises: ExerciseLog[]
  rounds: RoundLog[]
  updatedAt: number
}

export interface IntervalSplit {
  distanceM: number
  timeS: number
}

export interface RunLog {
  id: string
  date: ISODate
  type: RunType
  distanceKm: number
  durationS: number
  intervals: IntervalSplit[]
  notes: string
  templateId: string | null // the planned session it fulfils, if any
  createdAt: number
}

export interface DayLog {
  date: ISODate
  waterMl: number
  sleepHours: number | null
}

export interface JournalEntry {
  date: ISODate
  mood: 1 | 2 | 3 | 4 | 5 | null
  day: string
  accomplished: string
  workout: string
  energy: string
  improve: string
  notes: string
  updatedAt: number
}

export type ReminderCategory = 'morning' | 'gym' | 'run' | 'water' | 'sleep' | 'journal' | 'custom'

export interface Reminder {
  id: string
  label: string
  category: ReminderCategory
  time: string // "HH:MM", local
  days: Weekday[]
  enabled: boolean
}

export interface Settings {
  name: string
  theme: 'dark' | 'light' | 'system'
  distanceUnit: 'km' | 'mi'
  weightUnit: 'kg' | 'lb'
  // A day counts toward the consistency streak at or above this share of its
  // scheduled habits.
  dailyTargetPct: number
  waterTargetMl: number
  waterStepMl: number
  sleepTargetHours: number
  weeklyRunGoalKm: number
  monthlyRunGoalKm: number
  // Monday of week 1 of the training plan (drives the long-run progression).
  planStart: ISODate
  notificationsEnabled: boolean
  // First-run flow. Missing means done (data from before onboarding existed).
  // start: welcome screen; habits: name + habit picker; tour: guided tour.
  onboarding?: Onboarding
  // Workouts, running and the training plan. Missing means on (data from
  // before the switch existed); new starts begin with it off: a habit tracker.
  training?: boolean
  // Set when the person flips the switch themselves, so a deliberate "off" is
  // never undone by restoreTrainingIfHidden (store.ts).
  trainingChosen?: boolean
  // Feature tours already shown (ui/FeatureTour.tsx), so each shows once.
  tipsSeen?: string[]
}

export type Onboarding = 'start' | 'habits' | 'tour' | 'done'

export interface AppData {
  version: 1
  settings: Settings
  habits: Habit[]
  habitLogs: Record<string, HabitLog>
  templates: SessionTemplate[]
  week: DayPlan[] // always 7 entries, index = weekday
  workouts: Record<string, WorkoutLog>
  runs: RunLog[]
  days: Record<ISODate, DayLog>
  journal: Record<ISODate, JournalEntry>
  reminders: Reminder[]
  achievements: Record<string, ISODate> // id -> date first earned
  planVersion?: number // version of the built-in plan this data was upgraded to
  reminderFired: Record<string, ISODate> // reminder id -> last date it fired
}
