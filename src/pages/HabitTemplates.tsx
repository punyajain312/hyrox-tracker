// Add habits from templates at any time (the same picker as onboarding).
import { useState } from 'react'
import type { PageProps } from '../App'
import { navigate } from '../lib/router'
import { actions, toast, useData } from '../lib/store'
import { Button, PageHeader } from '../ui'
import { TemplatePicker } from './habits/TemplatePicker'
import { FeatureTour, TourButton } from '../ui/FeatureTour'

export default function HabitTemplates(_props: PageProps) {
  const data = useData()
  const [selected, setSelected] = useState<string[]>([])
  const add = () => {
    const n = actions.addHabitTemplates(selected)
    toast(n ? `Added ${n} ${n === 1 ? 'habit' : 'habits'}` : 'Those habits are already in your list', n ? 'success' : 'info')
    navigate('/habits')
  }
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Habit templates" subtitle="Popular routines and single habits, added in one tap" backTo="/habits" actions={<TourButton id="templates" />} />
      <FeatureTour
        id="templates"
        steps={[
          { target: 'routines', title: 'Whole routines in one tap', text: 'Each card is a popular routine. Tap it to pick all its habits; tap again to undo. Swipe for more.' },
          { target: 'singles', title: 'Or pick single habits', text: 'Browse by category and tick the ones you want. Habits you already have are marked.' },
          { title: 'Add them', text: 'Tap Add at the bottom. You can edit or remove any of them later.' },
        ]}
      />
      <TemplatePicker data={data} selected={selected} onChange={setSelected} />
      <div className="sticky bottom-[calc(76px+env(safe-area-inset-bottom))] z-20 mt-6 lg:bottom-6">
        <Button variant="done" size="lg" className="w-full shadow-[0_10px_40px_-10px_rgb(var(--done)/0.7)]" disabled={!selected.length} onClick={add}>
          {selected.length ? `Add ${selected.length} ${selected.length === 1 ? 'habit' : 'habits'}` : 'Pick habits to add'}
        </Button>
      </div>
    </div>
  )
}
