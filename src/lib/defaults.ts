// The preloaded HYROX plan, starter habits, reminders and settings.
import { startOfWeek, today } from './dates'
import type { AppData, DayPlan, ExerciseTemplate, Habit, Reminder, SessionTemplate, Settings } from './types'

const ex = (id: string, name: string, sets: number, reps: number, repsUnit: ExerciseTemplate['repsUnit'] = 'reps', note = ''): ExerciseTemplate => ({
  id,
  name,
  sets,
  reps,
  repsUnit,
  note,
})

export const DEFAULT_TEMPLATES: SessionTemplate[] = [
  {
    id: 'lower',
    kind: 'gym',
    title: 'Gym 1: Lower body strength',
    purpose: 'Leg strength, sled push preparation and lunge endurance.',
    exercises: [
      ex('squat', 'Barbell squats', 4, 8),
      ex('legpress', 'Leg press', 3, 12),
      ex('rdl', 'Romanian deadlift', 3, 12),
      ex('walklunge', 'Dumbbell walking lunges', 3, 20, 'steps'),
      ex('stepup', 'Dumbbell step-ups', 3, 10, 'reps each leg'),
      ex('calf', 'Standing calf raises', 3, 15),
    ],
    steps: [],
  },
  {
    id: 'intervals',
    kind: 'run',
    title: 'Run 1: Speed intervals',
    purpose: 'Running speed and cardiovascular fitness.',
    exercises: [],
    steps: ['Warm-up jog: 10 minutes', 'Intervals: 5 × 800 m', 'Recovery jog or walk: 2 minutes between intervals', 'Cool-down: 5 to 10 minutes'],
    runType: 'interval',
    intervals: { count: 5, distanceM: 800, recoveryS: 120 },
  },
  {
    id: 'upper',
    kind: 'gym',
    title: 'Gym 2: Upper body strength',
    purpose: 'SkiErg preparation, sled pull preparation, grip and core strength.',
    exercises: [
      ex('latpull', 'Lat pulldown', 4, 12),
      ex('cablerow', 'Seated cable row', 3, 15),
      ex('straightarm', 'Straight-arm cable pulldown', 3, 15),
      ex('dbpress', 'Dumbbell shoulder press', 3, 12),
      ex('farmer', 'Dumbbell farmer carry', 4, 40, 'm'),
      ex('facepull', 'Face pulls', 3, 15),
      ex('plank', 'Plank', 3, 45, 's'),
    ],
    steps: [],
  },
  {
    id: 'easyrun',
    kind: 'run',
    title: 'Run 2: Easy recovery run',
    purpose: 'Recovery and aerobic base. Conversational pace, no sprinting or intervals.',
    exercises: [],
    steps: ['20 to 30 minutes of easy running', 'Conversational pace', 'No sprinting or intervals', '5 to 10 minutes of stretching'],
    runType: 'easy',
    targetMinutes: [20, 30],
  },
  {
    id: 'hyrox',
    kind: 'hyrox',
    title: 'Gym 3: HYROX conditioning',
    purpose: 'Race simulation: running under fatigue between stations.',
    exercises: [
      ex('h-run', 'Treadmill run', 1, 500, 'm'),
      ex('h-thruster', 'Dumbbell thrusters', 1, 15),
      ex('h-bbj', 'Burpee broad jumps', 1, 15, 'm'),
      ex('h-farmer', 'Farmer carry', 1, 50, 'm'),
      ex('h-lunge', 'Walking lunges', 1, 20, 'steps'),
      ex('h-row', 'Seated cable rows', 1, 15),
      ex('h-climber', 'Mountain climbers', 1, 30),
    ],
    steps: ['3 rounds of all 7 stations', 'Rest 2 minutes between rounds'],
    rounds: 3,
    restBetweenRoundsS: 120,
  },
  {
    id: 'longrun',
    kind: 'run',
    title: 'Run 3: Easy long run',
    purpose: 'Aerobic endurance. Keep the pace conversational the whole way.',
    exercises: [],
    steps: ['Easy long run at conversational pace', 'Distance follows the 8-week progression'],
    runType: 'long',
    progressionKm: [5, 6, 7, 5, 7, 8, 9, 6],
  },
  {
    id: 'easygym',
    kind: 'mobility',
    title: 'Gym 4: Easy gym',
    purpose: 'Light strength and mobility. Keep it easy, 4 to 6 hours after the run.',
    exercises: [
      ex('goblet', 'Light goblet squats', 2, 15),
      ex('facepull2', 'Cable face pulls', 2, 15),
      ex('latpull2', 'Light lat pulldowns', 2, 15),
      ex('deadbug', 'Dead bugs', 2, 12),
      ex('sideplank', 'Side plank', 2, 30, 's'),
      ex('hipmob', 'Hip mobility', 1, 10, 'min'),
    ],
    steps: [],
  },
]

export const DEFAULT_WEEK: DayPlan[] = [
  { weekday: 0, label: 'Complete rest', sessionIds: [], note: 'No gym, no running. Optional light walking or stretching.' },
  { weekday: 1, label: 'Lower body strength', sessionIds: ['lower'], note: '' },
  { weekday: 2, label: 'Speed intervals', sessionIds: ['intervals'], note: '' },
  { weekday: 3, label: 'Upper body strength', sessionIds: ['upper'], note: '' },
  { weekday: 4, label: 'Easy recovery run', sessionIds: ['easyrun'], note: '' },
  { weekday: 5, label: 'HYROX conditioning', sessionIds: ['hyrox'], note: '' },
  { weekday: 6, label: 'Easy long run + easy gym', sessionIds: ['longrun', 'easygym'], note: 'Keep the run and the gym session about 4 to 6 hours apart.' },
]

function habit(id: string, name: string, icon: string, order: number, extra: Partial<Habit> = {}): Habit {
  return {
    id,
    name,
    icon,
    schedule: { type: 'daily' },
    target: 1,
    unit: '',
    link: 'none',
    note: '',
    archived: false,
    order,
    createdAt: today(),
    ...extra,
  }
}

export const DEFAULT_HABITS: Habit[] = [
  habit('wake', 'Wake up on time', 'alarm', 0),
  habit('water', 'Drink sufficient water', 'droplet', 1, { link: 'water', note: 'Completes itself when the water log reaches your daily target.' }),
  habit('stretch', 'Morning stretching', 'stretch', 2),
  habit('workout', 'Follow my workout schedule', 'dumbbell', 3, {
    schedule: { type: 'days', days: [1, 3, 5, 6] },
    link: 'workout',
    note: 'Completes itself when the day’s gym sessions are finished.',
  }),
  habit('run', 'Complete my running session', 'footprints', 4, {
    schedule: { type: 'days', days: [2, 4, 6] },
    link: 'run',
    note: 'Completes itself when you log the day’s run.',
  }),
  habit('food', 'Eat healthy', 'salad', 5),
  habit('read', 'Read for 20 minutes', 'book', 6, { target: 20, unit: 'min' }),
  habit('screen', 'Avoid unnecessary screen time', 'phone-off', 7),
  habit('sleep', 'Sleep on time', 'moon', 8),
  habit('journal', 'Daily journaling', 'pen', 9, { link: 'journal', note: 'Completes itself when you save a journal entry.' }),
]

const everyDay = [0, 1, 2, 3, 4, 5, 6] as const

export const DEFAULT_REMINDERS: Reminder[] = [
  { id: 'r-morning', label: 'Morning habits: wake up, stretch, water', category: 'morning', time: '06:30', days: [...everyDay], enabled: true },
  { id: 'r-gym', label: 'Gym session today', category: 'gym', time: '17:30', days: [1, 3, 5, 6], enabled: true },
  { id: 'r-run', label: 'Running session today', category: 'run', time: '06:45', days: [2, 4, 6], enabled: true },
  { id: 'r-water1', label: 'Drink water', category: 'water', time: '11:00', days: [...everyDay], enabled: true },
  { id: 'r-water2', label: 'Drink water', category: 'water', time: '15:30', days: [...everyDay], enabled: true },
  { id: 'r-journal', label: 'Write today’s journal', category: 'journal', time: '21:30', days: [...everyDay], enabled: true },
  { id: 'r-sleep', label: 'Wind down for sleep', category: 'sleep', time: '22:30', days: [...everyDay], enabled: true },
]

export function defaultSettings(): Settings {
  return {
    name: '',
    theme: 'dark',
    distanceUnit: 'km',
    weightUnit: 'kg',
    dailyTargetPct: 80,
    waterTargetMl: 3000,
    waterStepMl: 250,
    sleepTargetHours: 8,
    weeklyRunGoalKm: 20,
    monthlyRunGoalKm: 80,
    planStart: startOfWeek(today()),
    notificationsEnabled: false,
  }
}

export function defaultData(): AppData {
  return {
    version: 1,
    settings: defaultSettings(),
    habits: structuredClone(DEFAULT_HABITS),
    habitLogs: {},
    templates: structuredClone(DEFAULT_TEMPLATES),
    week: structuredClone(DEFAULT_WEEK),
    workouts: {},
    runs: [],
    days: {},
    journal: {},
    reminders: structuredClone(DEFAULT_REMINDERS),
    achievements: {},
    reminderFired: {},
  }
}
