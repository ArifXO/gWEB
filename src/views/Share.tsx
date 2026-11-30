import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { BodyMap } from '../components/BodyMap'
import { Button, Card, Empty, Header } from '../components/ui'
import { useExercises } from '../lib/exercises'
import { muscleLoad } from '../lib/muscles'
import { rotation } from '../lib/session'
import { decodePlan, type SharedPlan } from '../lib/share'
import { useStore } from '../lib/store'
import { uid } from '../lib/types'
import { useGoBack } from '../lib/backstack'

/** Opened from a shared link: shows the plan and adds it to yours. */
export function ShareImport() {
  const nav = useNavigate()
  const [plan, setPlan] = useState<SharedPlan | null | 'bad'>(null)
  const { get } = useExercises()
  const { hash } = useLocation()
  const goBack = useGoBack('/plan')

  useEffect(() => {
    const code = hash.slice(1)
    setPlan(null)
    if (!code) return setPlan('bad')
    let live = true
    decodePlan(code).then((p) => live && setPlan(p), () => live && setPlan('bad'))
    return () => void (live = false)
  }, [hash])

  if (plan === null) return <Header title="Shared plan" back="/plan" />
  if (plan === 'bad')
    return (
      <div className="mx-auto max-w-[560px]">
        <Header title="Shared plan" back="/plan" />
        <Empty title="This link doesn't work">It may have been cut short when it was copied. Ask for it again.</Empty>
      </div>
    )

  const lookup = (id: string) => plan.exercises.find((e) => e.id === id) ?? get(id)

  const add = () => {
    const st = useStore.getState()
    for (const e of plan.exercises) if (!st.exercises[e.id] || st.exercises[e.id].deleted) st.saveExercise({ ...e, custom: true })
    let order = rotation(st.routines).reduce((m, r, i) => Math.max(m, r.order ?? i), -1) + 1
    for (const r of plan.routines) st.saveRoutine({ id: uid(), name: r.name, items: r.items, order: order++ })
    history.replaceState(null, '', '/share')
    nav('/plan?added=1', { replace: true })
  }

  return (
    <div className="mx-auto max-w-[560px] pb-32">
      <Header title="Shared plan" back="/plan" sub={`${plan.routines.length} ${plan.routines.length === 1 ? 'routine' : 'routines'}`} />
      <div className="flex flex-col gap-2 px-4 pt-2">
        <p className="mb-1 text-[14px] text-mute">Someone shared this with you. Adding it puts these routines at the end of your plan. Nothing you already have changes.</p>
        {plan.routines.map((r, i) => (
          <Card key={i} className="p-4">
            <div className="flex gap-4">
              <div className="min-w-0 flex-1">
                <div className="text-[17px] font-semibold">{r.name}</div>
                <ul className="mt-2 space-y-1 text-[14px] text-ink/85">
                  {r.items.map((it, j) => (
                    <li key={j} className="truncate">
                      <span className="num text-mute">{it.sets}×{it.reps}</span>&nbsp; {lookup(it.exerciseId).name}
                    </li>
                  ))}
                </ul>
              </div>
              <BodyMap load={muscleLoad(r.items.map((it) => ({ ex: lookup(it.exerciseId), sets: it.sets })))} full={4} size={80} />
            </div>
          </Card>
        ))}
      </div>
      <div className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg/95 backdrop-blur">
        <div className="mx-auto flex max-w-[560px] gap-2 px-4 py-3">
          <Button className="flex-1" onClick={goBack}>Not now</Button>
          <Button kind="primary" className="flex-[2]" onClick={add}>Add to my plan</Button>
        </div>
      </div>
    </div>
  )
}
