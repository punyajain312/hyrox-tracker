// Home: a one-line look at your Doubles partner's week (only when linked).
import { ChevronRight } from 'lucide-react'
import { partnerName, usePartner } from '../../lib/partner'
import { today } from '../../lib/dates'
import { cx } from '../../ui'

export function PartnerStrip({ className }: { className?: string }) {
  const p = usePartner()
  if (!p.partner) return null
  const name = partnerName(p.partner)
  const s = p.partner.share
  const fresh = s && s.today === today()
  const parts = s
    ? [`${s.streak}-day streak`, fresh ? `${s.habitsToday.done}/${s.habitsToday.total} habits today` : null, s.training !== false && s.sessions.planned ? `${s.sessions.done}/${s.sessions.planned} sessions` : null].filter(Boolean)
    : ['waiting for their app to share']
  return (
    <a href="#/partner" className={cx('card flex items-center gap-3 p-3.5 transition-colors hover:border-faint/60 active:scale-[.995]', className)}>
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-workout text-[16px] font-semibold text-[#06131f] shadow-[0_0_24px_-4px_rgb(var(--workout)/0.7)]" aria-hidden>
        {name[0]?.toUpperCase()}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-medium">{name}, your partner</span>
        <span className="block truncate text-[13px] text-muted">{parts.join(' · ')}</span>
      </span>
      <ChevronRight className="size-5 shrink-0 text-faint" aria-hidden />
    </a>
  )
}
