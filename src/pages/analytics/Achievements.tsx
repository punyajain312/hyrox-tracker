// Badges from logic.ts ACHIEVEMENTS: earned ones with the date, locked ones
// dimmed with a progress hint.
import { Lock } from 'lucide-react'
import { useMemo } from 'react'
import { today } from '../../lib/dates'
import { ACHIEVEMENTS, trainingOn } from '../../lib/logic'
import type { AppData } from '../../lib/types'
import * as units from '../../lib/units'
import { Badge, cx, ProgressBar, Section } from '../../ui'
import { HabitIcon } from '../../ui/icons'
import { shortDate } from './bits'
import { achievementProgress } from './stats'

export function Achievements({ data }: { data: AppData }) {
  const now = today()
  const items = useMemo(() => {
    const fmtKm = (km: number) => units.distance(km, data.settings, 1)
    return ACHIEVEMENTS.filter((a) => !a.training || trainingOn(data)).map((a) => {
      const date = data.achievements[a.id] as string | undefined
      // Recorded on the change that earned it; a restored backup may not have
      // recorded it yet, so check the rule too.
      const earned = Boolean(date) || a.earned(data)
      return { a, date, earned, progress: earned ? null : achievementProgress(data, a.id, fmtKm, now) }
    })
  }, [data, now])
  const count = items.filter((i) => i.earned).length

  return (
    <Section
      title="Achievements"
      action={
        <Badge tone={count ? 'remind' : 'text'}>
          {count} of {items.length} earned
        </Badge>
      }
    >
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
        {items.map(({ a, date, earned, progress }) => (
          <li key={a.id} className={cx('card relative flex flex-col p-4', !earned && 'bg-surface/60')}>
            {!earned && <Lock className="absolute right-3.5 top-3.5 size-3.5 text-faint" aria-hidden />}
            <div className={cx('flex size-10 items-center justify-center rounded-xl', earned ? 'bg-remind/15 text-remind' : 'bg-surface2 text-faint')}>
              <HabitIcon name={a.icon} className="size-5" />
            </div>
            <div className={cx('mt-3 text-[15px] font-medium leading-snug', !earned && 'text-muted')}>{a.title}</div>
            <p className="mt-0.5 text-xs leading-relaxed text-faint">{a.description}</p>
            <div className="mt-auto pt-3">
              {earned ? (
                <div className="text-xs font-medium text-done">{date ? `Earned ${shortDate(date, now)}` : 'Earned'}</div>
              ) : progress ? (
                <>
                  <div className="text-xs tabular-nums text-muted">{progress.text}</div>
                  {progress.pct != null && <ProgressBar value={progress.pct} tone="remind" className="mt-1.5 h-1.5" label={`${a.title} progress`} />}
                </>
              ) : (
                <div className="text-xs text-faint">Not yet</div>
              )}
            </div>
            <span className="sr-only">{earned ? 'Earned' : 'Locked'}</span>
          </li>
        ))}
      </ul>
    </Section>
  )
}
