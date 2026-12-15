// The preloaded HYROX plan, starter habits, reminders and settings.
import { startOfWeek, today } from './dates'
import type { AppData, DayPlan, ExerciseTemplate, Habit, Reminder, SessionTemplate, Settings, StationId } from './types'

const ex = (id: string, name: string, sets: number, reps: number, repsUnit: ExerciseTemplate['repsUnit'] = 'reps', note = '', extra: Partial<ExerciseTemplate> = {}): ExerciseTemplate => ({
  id,
  name,
  sets,
  reps,
  repsUnit,
  note,
  ...extra,
})

// ------------------------------------------------------------ HYROX stations
// The official race, and what an ordinary gym can do instead. No SkiErg,
// sled or wall-ball target is assumed. Substitutes train the same muscles
// and energy systems; they are not exact replacements.

export interface Station {
  id: StationId
  name: string // the official station
  race: string // what it is on race day (Men's Open weights, used in Men's Doubles)
  carryover: 'good' | 'partial' | 'low' // how well the gym substitutes prepare you
  outside: string // what to practise outside a normal gym, if anything
  alternatives: ExerciseTemplate[] // gym substitutes, best first
}

export const STATIONS: Station[] = [
  {
    id: 'run',
    name: 'Running (8 × 1 km)',
    race: '1 km before each station, 8 km in all. In Doubles both partners run every kilometre together.',
    carryover: 'good',
    outside: 'Run outdoors now and then: the treadmill pace does not match road running exactly.',
    alternatives: [ex('h-run', 'Treadmill run', 1, 500, 'm', '', { station: 'run' }), ex('alt-run1000', 'Treadmill run', 1, 1000, 'm', '', { station: 'run' }), ex('alt-bike', 'Stationary bike, hard', 1, 2, 'min', 'When your legs need a break from impact.', { station: 'run' })],
  },
  {
    id: 'ski',
    name: 'SkiErg (1,000 m)',
    race: 'A standing pull-down machine; uses lats, triceps, core and legs.',
    carryover: 'partial',
    outside: 'The SkiErg rhythm is a skill. Try a few sessions on a real SkiErg (some gyms and every HYROX training club have one).',
    alternatives: [
      ex('straightarm', 'Straight-arm cable pulldown', 3, 15, 'reps', '', { station: 'ski' }),
      ex('alt-latpull', 'Lat pulldown', 3, 12, 'reps', '', { station: 'ski' }),
      ex('alt-bandpull', 'Resistance band pull-downs', 3, 20, 'reps', 'Fast and rhythmic, like skiing.', { station: 'ski' }),
    ],
  },
  {
    id: 'sledPush',
    name: 'Sled push (50 m)',
    race: '4 × 12.5 m, 152 kg including the sled.',
    carryover: 'partial',
    outside: 'Pushing a sled on turf feels very different. Do at least 2 to 3 sled sessions before race day at a HYROX club or a functional gym.',
    alternatives: [
      ex('legpress', 'Heavy leg press', 3, 12, 'reps', 'Sled-push substitute: heavy, slow, full control.', { station: 'sledPush' }),
      ex('walklunge', 'Dumbbell walking lunges', 3, 20, 'steps', '', { station: 'sledPush' }),
      ex('alt-wallsit', 'Wall sit', 3, 45, 's', 'Builds the burning-quads endurance of a long push.', { station: 'sledPush' }),
    ],
  },
  {
    id: 'sledPull',
    name: 'Sled pull (50 m)',
    race: '4 × 12.5 m, 103 kg including the sled, pulled hand over hand with a rope.',
    carryover: 'partial',
    outside: 'Practise the rope pull and footwork on a real sled before race day.',
    alternatives: [
      ex('h-row', 'Seated cable rows', 1, 15, 'reps', '', { station: 'sledPull', weighted: true }),
      ex('alt-cablepull', 'Heavy standing cable pulls', 1, 12, 'reps', 'Step back and pull hand over hand if your cable allows.', { station: 'sledPull', weighted: true }),
      ex('alt-bandrow', 'Resistance band rows', 1, 20, 'reps', '', { station: 'sledPull' }),
    ],
  },
  {
    id: 'bbj',
    name: 'Burpee broad jumps (80 m)',
    race: 'A burpee, then a two-footed jump forward, repeated for 80 m.',
    carryover: 'good',
    outside: 'If there is space (outdoors or a studio), do the full broad jump over a distance once a week.',
    alternatives: [
      ex('h-burpee', 'Burpees with forward jumps', 1, 10, 'reps', '', { station: 'bbj' }),
      ex('alt-burpee', 'Burpees', 1, 12, 'reps', '', { station: 'bbj' }),
      ex('alt-broadjump', 'Broad jumps', 1, 8, 'reps', '', { station: 'bbj' }),
    ],
  },
  {
    id: 'row',
    name: 'Rowing (1,000 m)',
    race: 'An indoor rowing machine.',
    carryover: 'good',
    outside: 'If your gym has no rower, row a few times elsewhere: the stroke technique matters.',
    alternatives: [ex('alt-row', 'Rowing machine', 1, 500, 'm', 'If your gym has one.', { station: 'row' }), ex('alt-bike-row', 'Stationary bike, hard', 1, 2, 'min', '', { station: 'row' })],
  },
  {
    id: 'farmer',
    name: 'Farmers carry (200 m)',
    race: 'Two kettlebells, 24 kg each.',
    carryover: 'good',
    outside: '',
    alternatives: [
      ex('h-farmer', 'Dumbbell farmer carry', 1, 50, 'm', 'Heavy dumbbells, one in each hand.', { station: 'farmer', weighted: true }),
      ex('alt-kbcarry', 'Kettlebell farmer carry', 1, 50, 'm', 'If your gym has kettlebells.', { station: 'farmer', weighted: true }),
    ],
  },
  {
    id: 'lunges',
    name: 'Sandbag lunges (100 m)',
    race: 'Walking lunges with a 20 kg sandbag on your shoulders.',
    carryover: 'good',
    outside: 'If you can, try a few lunges with a sandbag: it sits differently from dumbbells.',
    alternatives: [
      ex('h-lunge', 'Walking lunges', 1, 20, 'steps', 'Dumbbells or bodyweight.', { station: 'lunges', weighted: true }),
      ex('alt-gobletlunge', 'Goblet reverse lunges', 1, 10, 'reps each leg', '', { station: 'lunges', weighted: true }),
    ],
  },
  {
    id: 'wallBall',
    name: 'Wall balls (100 reps)',
    race: 'A 6 kg ball thrown to a 3 m target from a full squat.',
    carryover: 'partial',
    outside: 'The throw and catch need practice: use a medicine ball and a solid wall or target (some gyms have one).',
    alternatives: [
      ex('h-thruster', 'Dumbbell thrusters', 1, 15, 'reps', '', { station: 'wallBall', weighted: true }),
      ex('alt-goblet', 'Goblet squats', 1, 15, 'reps', '', { station: 'wallBall', weighted: true }),
      ex('alt-kbthruster', 'Kettlebell thrusters', 1, 15, 'reps', 'If your gym has kettlebells.', { station: 'wallBall', weighted: true }),
    ],
  },
]

const alt = (station: StationId, id: string): ExerciseTemplate => structuredClone(STATIONS.find((x) => x.id === station)!.alternatives.find((a) => a.id === id)!)

export const DEFAULT_TEMPLATES: SessionTemplate[] = [
  {
    id: 'lower',
    kind: 'gym',
    title: 'Gym 1: Lower body strength',
    purpose: 'Leg strength, sled push preparation and lunge endurance.',
    exercises: [
      ex('squat', 'Barbell squats', 4, 8),
      ex('legpress', 'Leg press', 3, 12, 'reps', 'Sled-push substitute: go heavy, slow and controlled.', { station: 'sledPush' }),
      ex('rdl', 'Romanian deadlift', 3, 12),
      ex('walklunge', 'Dumbbell walking lunges', 3, 20, 'steps', '', { station: 'lunges' }),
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
      ex('latpull', 'Lat pulldown', 4, 12, 'reps', '', { station: 'ski' }),
      ex('cablerow', 'Seated cable row', 3, 15, 'reps', 'Sled-pull substitute.', { station: 'sledPull' }),
      ex('straightarm', 'Straight-arm cable pulldown', 3, 15, 'reps', 'SkiErg substitute.', { station: 'ski' }),
      ex('dbpress', 'Dumbbell shoulder press', 3, 12),
      ex('farmer', 'Dumbbell farmer carry', 4, 40, 'm', '', { station: 'farmer' }),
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
    purpose: 'Race practice with basic gym equipment: running under fatigue between stations.',
    exercises: [
      alt('run', 'h-run'),
      alt('wallBall', 'h-thruster'),
      alt('bbj', 'h-burpee'),
      alt('farmer', 'h-farmer'),
      alt('lunges', 'h-lunge'),
      alt('sledPull', 'h-row'),
      ex('h-climber', 'Mountain climbers', 1, 30, 'reps', 'Core under fatigue.'),
    ],
    steps: ['3 rounds of all 7 stations', 'Rest 2 minutes between rounds', 'Add difficulty only when recovered: the app suggests when'],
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

// The habits built in before new accounts started empty. Still used to tell
// untouched old data apart (habitTemplates.isUntouched) and by tests.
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
    // New starts have no habits: they pick from templates (habitTemplates.ts).
    habits: [],
    habitLogs: {},
    templates: structuredClone(DEFAULT_TEMPLATES),
    week: structuredClone(DEFAULT_WEEK),
    workouts: {},
    runs: [],
    days: {},
    journal: {},
    reminders: structuredClone(DEFAULT_REMINDERS.filter((r) => r.id !== 'r-morning')),
    achievements: {},
    reminderFired: {},
    planVersion: PLAN_VERSION,
  }
}

// ---------------------------------------------------------- plan upgrades
// Version 2 (Dec 2026): basic gym equipment only. Upgrades a saved plan in
// place, changing only items that still have the old built-in values, so
// anything the user edited stays as they left it. Safe to run repeatedly.
export const PLAN_VERSION = 2

export function upgradePlan(d: AppData): AppData {
  if ((d.planVersion ?? 1) >= PLAN_VERSION) return d
  const fresh = new Map(DEFAULT_TEMPLATES.map((t) => [t.id, t]))
  for (const t of d.templates) {
    const def = fresh.get(t.id)
    if (!def) continue
    if (t.id === 'hyrox') {
      t.exercises = t.exercises.map((e) => {
        if (e.id === 'h-bbj' && e.name === 'Burpee broad jumps') return alt('bbj', 'h-burpee')
        const next = def.exercises.find((x) => x.id === e.id)
        if (!next) return e
        const sameAsOld = e.name === next.name || (e.id === 'h-farmer' && e.name === 'Farmer carry')
        return sameAsOld ? { ...e, name: next.name, station: next.station, weighted: next.weighted, note: e.note || next.note } : e
      })
      if (t.purpose === 'Race simulation: running under fatigue between stations.') t.purpose = def.purpose
      if (t.steps.join('|') === '3 rounds of all 7 stations|Rest 2 minutes between rounds') t.steps = [...def.steps]
    } else {
      // Other built-in sessions: tag the station each exercise trains.
      t.exercises = t.exercises.map((e) => {
        const next = def.exercises.find((x) => x.id === e.id)
        return next && !e.station && next.station ? { ...e, station: next.station, note: e.note || next.note } : e
      })
    }
  }
  d.planVersion = PLAN_VERSION
  return d
}
