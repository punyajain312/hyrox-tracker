// HYROX race prep with basic gym equipment: each official station, what the
// plan trains instead, how well that carries over, and what still needs
// practice outside a normal gym.
import { MapPin } from 'lucide-react'
import { useMemo } from 'react'
import type { PageProps } from '../App'
import { WEEKDAYS_SHORT } from '../lib/dates'
import { STATIONS, type Station } from '../lib/defaults'
import { useData } from '../lib/store'
import type { AppData, StationId } from '../lib/types'
import { Badge, Card, PageHeader, Section } from '../ui'

const CARRYOVER = {
  good: { tone: 'done', text: 'Good carryover' },
  partial: { tone: 'remind', text: 'Partial carryover' },
  low: { tone: 'miss', text: 'Low carryover' },
} as const

// Where each station is trained in the current plan: exercise and weekday.
function trainedIn(data: AppData, station: StationId): string[] {
  const out: string[] = []
  data.week.forEach((day, wd) => {
    for (const id of day.sessionIds) {
      const t = data.templates.find((x) => x.id === id)
      for (const e of t?.exercises ?? []) if (e.station === station) out.push(`${e.name} (${WEEKDAYS_SHORT[wd]})`)
    }
  })
  return [...new Set(out)]
}

const QUALITIES: [string, string][] = [
  ['Running between stations', 'Wednesday intervals, Friday easy run, Sunday long run, and the treadmill legs of every Saturday round.'],
  ['Leg strength and muscular endurance', 'Tuesday: squats, heavy leg press (sled push), Romanian deadlifts, step-ups.'],
  ['Upper-body pulling', 'Thursday: lat pulldowns and straight-arm pulldowns (SkiErg), seated cable rows (sled pull).'],
  ['Grip endurance', 'Dumbbell farmer carries on Thursday and Saturday.'],
  ['Core stability', 'Planks, dead bugs, side planks and mountain climbers.'],
  ['Lunge endurance', 'Walking lunges on Tuesday and in every Saturday round.'],
  ['Burpee conditioning', 'Burpees with forward jumps in every Saturday round.'],
  ['Wall ball movement', 'Dumbbell thrusters on Saturday and goblet squats on Sunday: the same squat-to-press pattern.'],
  ['Performance under fatigue', 'Saturday rounds: you run, then work, then run again, with short rest.'],
]

const OUTSIDE: [string, string][] = [
  ['Sled push and sled pull', 'The biggest gap: no gym machine feels like a heavy sled on turf. Book 2 to 3 sessions at a HYROX training club or a functional gym with sleds in the 6 weeks before the race.'],
  ['SkiErg', 'Learn the rhythm on a real SkiErg a few times. Many functional gyms and every HYROX club have one.'],
  ['Wall balls to a target', 'Throwing a 6 kg ball to a 3 m mark from a full squat is a skill. Use a medicine ball against a solid wall, or a gym with a target.'],
  ['Sandbag lunges', 'A sandbag sits on your shoulders, not in your hands. Try a few sets if you can borrow one.'],
  ['Burpee broad jumps over distance', 'Practise the full jump over 20 to 40 m outdoors or in a studio.'],
  ['Rowing', 'Only if your gym has no rower: do a few sessions elsewhere to learn the stroke.'],
  ['A race simulation with your partner', 'About 3 weeks out, do a half or full simulation together: practise who takes which reps, quick changeovers, and running as a pair.'],
]

function StationCard({ s, data }: { s: Station; data: AppData }) {
  const where = trainedIn(data, s.id)
  const c = CARRYOVER[s.carryover]
  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="text-[15px] font-semibold">{s.name}</h3>
        <Badge tone={c.tone}>{c.text}</Badge>
      </div>
      <p className="mt-1 text-sm text-muted">{s.race}</p>
      <div className="mt-3 text-[13px] text-faint">In your plan</div>
      <p className="text-sm">{where.length ? where.join(', ') : <span className="text-muted">Not trained yet. Add one of: {s.alternatives.map((a) => a.name).join(', ')}.</span>}</p>
      {s.outside && (
        <p className="mt-3 flex items-start gap-2 rounded-xl bg-remind/10 px-3 py-2 text-[13px] text-remind">
          <MapPin className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          {s.outside}
        </p>
      )}
    </Card>
  )
}

export default function RacePrep(_props: PageProps) {
  const data = useData()
  const stations = useMemo(() => STATIONS, [])
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Race prep" subtitle="HYROX Men's Doubles with basic gym equipment" backTo="/workouts" />

      <Card className="p-4">
        <p className="text-sm leading-relaxed">
          In Doubles you and your partner run all <b>8 × 1 km</b> together. At each station you split the work however you like, but only one of you works at a time. The
          substitutes below train the same muscles and energy systems as each station. They are <b>training substitutes, not exact replacements</b>, so the last
          section lists what to practise somewhere else before race day.
        </p>
        <p className="mt-2 text-xs text-faint">Weights shown are Men's Open, used in Men's Doubles. Check the current HYROX rulebook for your race, as they can change.</p>
      </Card>

      <Section title="The 8 stations, and what you train instead">
        <div className="grid gap-3 md:grid-cols-2">
          {stations.map((s) => (
            <StationCard key={s.id} s={s} data={data} />
          ))}
        </div>
        <p className="mt-3 text-sm text-muted">
          To change a substitute, open <a href="#/workouts/plan" className="text-workout underline-offset-2 hover:underline">Plan</a>, edit a session and use <b>Swap</b> under the exercise.
        </p>
      </Section>

      <Section title="What your week builds">
        <Card className="divide-y divide-line p-0">
          {QUALITIES.map(([q, how]) => (
            <div key={q} className="px-4 py-3">
              <div className="text-[15px] font-medium">{q}</div>
              <div className="mt-0.5 text-sm text-muted">{how}</div>
            </div>
          ))}
        </Card>
      </Section>

      <Section title="Practise outside your gym">
        <Card className="divide-y divide-line p-0">
          {OUTSIDE.map(([what, how]) => (
            <div key={what} className="flex items-start gap-3 px-4 py-3">
              <MapPin className="mt-0.5 size-4 shrink-0 text-remind" aria-hidden />
              <div>
                <div className="text-[15px] font-medium">{what}</div>
                <div className="mt-0.5 text-sm text-muted">{how}</div>
              </div>
            </div>
          ))}
        </Card>
        <p className="mt-3 text-sm text-muted">Build up gradually, keep Sunday easy, and step up Saturday only when the app suggests it.</p>
      </Section>
    </div>
  )
}
