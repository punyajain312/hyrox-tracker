import type { ComponentType } from 'react'
import { useReminders } from './lib/reminders'
import { match, usePath } from './lib/router'
import { useData, useLoadState } from './lib/store'
import Account, { FirstRun } from './pages/Account'
import Analytics from './pages/Analytics'
import Calendar from './pages/Calendar'
import HabitDetail from './pages/HabitDetail'
import HabitEditor from './pages/HabitEditor'
import HabitTemplates from './pages/HabitTemplates'
import Habits from './pages/Habits'
import Home from './pages/Home'
import Journal from './pages/Journal'
import { Privacy, Terms } from './pages/Legal'
import Onboarding from './pages/Onboarding'
import Partner from './pages/Partner'
import RacePrep from './pages/RacePrep'
import Running from './pages/Running'
import RunEditor from './pages/RunEditor'
import Settings from './pages/Settings'
import WorkoutHistory from './pages/WorkoutHistory'
import WorkoutPlan from './pages/WorkoutPlan'
import Workouts from './pages/Workouts'
import WorkoutSession from './pages/WorkoutSession'
import { Button, ConfirmHost, Toaster } from './ui'
import { Layout } from './ui/Layout'

export type PageProps = { params: Record<string, string> }

// First match wins, so fixed paths come before ":param" ones.
const ROUTES: [string, ComponentType<PageProps>][] = [
  ['/', Home],
  ['/habits', Habits],
  ['/habits/new', HabitEditor],
  ['/habits/templates', HabitTemplates],
  ['/habits/:id/edit', HabitEditor],
  ['/habits/:id', HabitDetail],
  ['/journal', Journal],
  ['/journal/:date', Journal],
  ['/workouts', Workouts],
  ['/workouts/history', WorkoutHistory],
  ['/workouts/plan', WorkoutPlan],
  ['/workouts/race', RacePrep],
  ['/workouts/:date/:templateId', WorkoutSession],
  ['/running', Running],
  ['/running/new', RunEditor],
  ['/running/:id', RunEditor],
  ['/analytics', Analytics],
  ['/calendar', Calendar],
  ['/settings', Settings],
  ['/settings/:section', Settings],
  ['/account', Account],
  ['/partner', Partner],
  ['/privacy', () => <Privacy />],
  ['/terms', () => <Terms />],
]

function Router() {
  const path = usePath()
  for (const [pattern, Page] of ROUTES) {
    const params = match(pattern, path)
    if (params) return <Page params={params} />
  }
  return (
    <div className="py-20 text-center">
      <p className="text-muted">That page does not exist.</p>
      <a href="#/" className="mt-4 inline-block text-workout">
        Go to Home
      </a>
    </div>
  )
}

export default function App() {
  const load = useLoadState()
  const onboarding = useData().settings.onboarding
  const path = usePath()
  useReminders()
  if (load.status === 'loading') {
    return (
      <div className="flex min-h-dvh items-center justify-center" aria-busy="true">
        <div className="flex flex-col items-center gap-3 text-sm text-muted">
          <span className="size-8 animate-spin rounded-full border-2 border-line border-t-done" />
          Loading your data
        </div>
      </div>
    )
  }
  if (load.status === 'error') {
    return (
      <div className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
        <h1 className="text-xl font-semibold">Your data could not be opened</h1>
        <p className="text-sm text-muted">The browser blocked storage for this page ({load.message}). Private browsing modes often do this. Open the app in a normal window, then reload.</p>
        <Button variant="primary" onClick={() => location.reload()}>
          Reload
        </Button>
      </div>
    )
  }
  // First run: the welcome screen, then name, units and habits, full screen.
  // The guided tour after that runs inside the normal layout (ui/Tour.tsx).
  if (onboarding === 'start' || onboarding === 'habits') {
    // The privacy policy and terms are readable before an account exists.
    const legal = path === '/privacy' ? <Privacy bare /> : path === '/terms' ? <Terms bare /> : null
    return (
      <>
        {legal ? <main className="px-4 pt-[max(1rem,env(safe-area-inset-top))] sm:px-6">{legal}</main> : onboarding === 'start' ? <FirstRun /> : <Onboarding />}
        <Toaster />
        <ConfirmHost />
      </>
    )
  }
  return (
    <Layout>
      <Router />
    </Layout>
  )
}
