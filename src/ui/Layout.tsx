import { BarChart3, CalendarDays, Dumbbell, Flame, Footprints, Home, ListChecks, Settings as Cog, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { formatShort, today } from '../lib/dates'
import { currentStreak, trainingOn } from '../lib/logic'
import { usePath } from '../lib/router'
import { useData, useSaveError } from '../lib/store'
import { ConfirmHost, cx, Toaster } from './index'
import { useSyncStatus } from '../lib/sync'
import { SidebarSync, useSyncAttention } from './SyncStatus'
import { Tour } from './Tour'

export const NAV: { to: string; label: string; icon: LucideIcon }[] = [
  { to: '/', label: 'Home', icon: Home },
  { to: '/habits', label: 'Habits', icon: ListChecks },
  { to: '/workouts', label: 'Workouts', icon: Dumbbell },
  { to: '/running', label: 'Running', icon: Footprints },
  { to: '/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/calendar', label: 'Calendar', icon: CalendarDays },
  { to: '/settings', label: 'Settings', icon: Cog },
]

const isActive = (to: string, path: string) => (to === '/' ? path === '/' || path.startsWith('/journal') : path.startsWith(to))

const TRAINING_TABS = ['/workouts', '/running']

export function Layout({ children }: { children: ReactNode }) {
  const path = usePath()
  const data = useData()
  const nav = trainingOn(data) ? NAV : NAV.filter((n) => !TRAINING_TABS.includes(n.to))
  const saveError = useSaveError()
  const streak = currentStreak(data)
  const attention = useSyncAttention()
  const sync = useSyncStatus()
  // The sign-in welcome is a full screen on phones: no tab bar under it.
  const fullScreen = path.startsWith('/account') && (!sync.email || sync.phase === 'signed-out')
  return (
    <div className="min-h-dvh">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[232px] flex-col border-r border-line bg-bg px-3 py-5 lg:flex">
        <a href="#/" className="mb-6 flex items-center gap-2.5 px-3">
          <span className="flex size-8 items-center justify-center rounded-[10px] bg-done text-[15px] font-bold text-[#04170f]">S</span>
          <span className="text-[17px] font-semibold tracking-tight">Stride</span>
        </a>
        <nav aria-label="Main" className="flex flex-col gap-0.5">
          {nav.map(({ to, label, icon: Icon }) => {
            const on = isActive(to, path)
            return (
              <a
                key={to}
                href={'#' + to}
                aria-current={on ? 'page' : undefined}
                className={cx('flex h-10 items-center gap-3 rounded-xl px-3 text-[14.5px] font-medium transition-colors', on ? 'bg-surface2 text-text' : 'text-muted hover:bg-surface/80 hover:text-text')}
              >
                <Icon className={cx('size-[18px]', on && 'text-done')} strokeWidth={2} aria-hidden />
                {label}
              </a>
            )
          })}
        </nav>
        <div className="mt-auto rounded-2xl border border-line bg-surface px-4 py-3">
          <div className="text-xs text-muted">{formatShort(today())}</div>
          <div className="mt-0.5 flex items-center gap-1.5 text-sm font-medium">
            <Flame className={cx('size-4', streak > 0 ? 'text-remind' : 'text-faint')} aria-hidden />
            {streak} day streak
          </div>
          <SidebarSync />
        </div>
      </aside>

      <main className="mx-auto w-full max-w-[1080px] px-4 pb-[calc(88px+env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))] sm:px-6 lg:pb-12 lg:pl-[calc(232px+2rem)] lg:pr-8 xl:max-w-[1240px]">
        {saveError && <div className="mb-4 rounded-2xl border border-miss/40 bg-miss/10 px-4 py-3 text-sm text-miss">{saveError}</div>}
        <div key={path.split('?')[0]} className="animate-fadeUp">
          {children}
        </div>
      </main>

      {/* Phone bottom bar */}
      <nav aria-label="Main" className={cx('fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden', fullScreen && 'hidden')}>
        <div className={cx('mx-auto grid max-w-xl', nav.length === 7 ? 'grid-cols-7' : 'grid-cols-5')}>
          {nav.map(({ to, label, icon: Icon }) => {
            const on = isActive(to, path)
            return (
              <a key={to} href={'#' + to} aria-current={on ? 'page' : undefined} className={cx('relative flex h-[60px] min-w-0 flex-col items-center justify-center gap-1 text-[9.5px] font-medium min-[360px]:text-[10.5px]', on ? 'text-text' : 'text-faint')}>
                {to === '/settings' && attention && <span className="absolute right-[calc(50%-15px)] top-2.5 size-2 rounded-full bg-miss" aria-label="Sync needs attention" />}
                <Icon className={cx('size-[21px]', on && 'text-done')} strokeWidth={on ? 2.3 : 1.9} aria-hidden />
                {label}
              </a>
            )
          })}
        </div>
      </nav>

      {data.settings.onboarding === 'tour' && <Tour />}
      <Toaster />
      <ConfirmHost />
    </div>
  )
}
