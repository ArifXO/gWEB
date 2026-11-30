import { useEffect, useRef, useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { ExerciseBlock } from '../components/ExerciseBlock'
import { ExercisePicker } from '../components/ExercisePicker'
import { IChevronDown, IPlus } from '../components/icons'
import { Button, Sheet, useToast } from '../components/ui'
import { useNow } from '../components/useNow'
import { useExercises } from '../lib/exercises'
import { useRest } from '../lib/rest'
import { afterLayers, useGoBack } from '../lib/backstack'
import { unlockAudio } from '../lib/alerts'
import { groupRuns, makeEntry, normalizeGroups } from '../lib/session'
import { useStore } from '../lib/store'
import { doneSets, fmtDuration, totalSets } from '../lib/training'
import { uid, type Entry } from '../lib/types'

export default function Workout() {
  const active = useStore((s) => s.active)
  const setActive = useStore((s) => s.setActive)
  const finishActive = useStore((s) => s.finishActive)
  const { get } = useExercises()
  const nav = useNavigate()
  const now = useNow()
  const rest = useRest()
  const [picker, setPicker] = useState(false)
  const [confirm, setConfirm] = useState<null | 'finish' | 'discard'>(null)
  const [naming, setNaming] = useState(false)
  const leaving = useRef(false)
  const [toast, show] = useToast()
  const goBack = useGoBack('/')
  useWakeLock()

  // While finishing, the route change can land after the workout is cleared: don't bounce to Home then.
  if (!active) return leaving.current ? null : <Navigate to="/" replace />

  const update = (entries: Entry[]) => setActive({ ...active, entries: normalizeGroups(entries) })
  const runs = groupRuns(active.entries)
  const done = doneSets(active)
  const total = totalSets(active)

  const finish = () => {
    const id = active.id
    rest.stop()
    leaving.current = true
    // From the "Finish workout?" popup too: drop its history entry, then swap the workout for its summary.
    afterLayers(() => {
      nav(`/history/${id}?done=1`, { replace: true })
      finishActive()
    })
  }

  return (
    <div className="min-h-full pb-40">
      <header className="pt-safe sticky top-0 z-20 border-b border-line/60 bg-bg/95 backdrop-blur">
        <div className="flex h-16 items-center gap-2 px-3">
          <button aria-label="Back to app" onClick={goBack} className="grid size-11 place-items-center rounded-full text-mute active:bg-raised">
            <IChevronDown />
          </button>
          <button className="min-w-0 flex-1 text-left" onClick={() => setNaming(true)}>
            <div className="truncate text-[17px] font-semibold">{active.name}</div>
            <div className="num text-[13px] text-mute">
              {fmtDuration(now - active.startedAt)} · {done}/{total} sets
            </div>
          </button>
          <Button kind="primary" className="min-h-11 px-5" onClick={() => (done < total ? setConfirm('finish') : finish())} disabled={done === 0}>
            Finish
          </Button>
        </div>
        <div className="h-[3px] bg-line/50">
          <div className="h-full bg-accent transition-all" style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
        </div>
      </header>

      <main className="mx-auto flex max-w-[560px] flex-col gap-3 px-3 pt-3">
        {active.entries.length === 0 && (
          <div className="px-6 py-10 text-center text-mute">Add your first exercise to get going.</div>
        )}
        {runs.map((run) => {
          const block = (i: number) => {
            const e = active.entries[i]
            return (
              <ExerciseBlock
                key={`${e.exerciseId}-${i}`}
                entry={e}
                index={i}
                count={active.entries.length}
                workoutId={active.id}
                startedAt={active.startedAt}
                paired={run.length > 1}
                canPair={i < active.entries.length - 1}
                onPair={() => {
                  const a = [...active.entries]
                  if (run.length > 1) a[i] = { ...a[i], group: undefined }
                  else {
                    const g = a[i + 1].group ?? uid()
                    a[i] = { ...a[i], group: g }
                    a[i + 1] = { ...a[i + 1], group: g }
                  }
                  update(a)
                }}
                onChange={(ne) => update(active.entries.map((x, j) => (j === i ? ne : x)))}
                onRemove={() => update(active.entries.filter((_, j) => j !== i))}
                onMove={(d) => {
                  const a = [...active.entries]
                  ;[a[i], a[i + d]] = [a[i + d], a[i]]
                  update(a)
                }}
                onSwap={(id, toBackup) => {
                  // Only real work keeps the old exercise in the log; ticked warm-ups alone just move over.
                  const ticked = e.sets.some((s) => s.done && !s.warm) ? e.sets.filter((s) => s.done) : []
                  // Sets you've already ticked stay with the exercise you did them on; the new one gets the rest.
                  const left = ticked.length ? e.sets.filter((s) => !s.done && !s.warm) : e.sets.filter((s) => !s.warm)
                  const warmups = ticked.length ? 0 : e.sets.length - left.length
                  const n = makeEntry(get(id), { sets: left.length || (ticked.length ? 1 : 3), reps: e.targetReps ?? left[0]?.r ?? e.sets[0]?.r ?? 10, rest: e.rest, warmups, group: e.group })
                  // Swapping to the backup keeps the planned exercise as the way back.
                  // Warm-ups you'd already ticked stay ticked on the new exercise.
                  const warmDone = ticked.length ? 0 : e.sets.filter((s) => s.warm && s.done).length
                  let k = 0
                  const sets = n.sets.map((s) => (s.warm && k < warmDone ? (k++, { ...s, done: true }) : s))
                  const swapped = { ...n, sets, targetReps: e.targetReps, backup: toBackup ? e.exerciseId : e.backup }
                  update(active.entries.flatMap((x, j) => (j !== i ? [x] : ticked.length ? [{ ...x, sets: ticked, backup: undefined, group: undefined }, swapped] : [swapped])))
                  if (ticked.length) show(`Kept your ${ticked.length} ticked ${ticked.length === 1 ? 'set' : 'sets'} of ${get(e.exerciseId).name}`)
                }}
                onSetDone={(secs) => {
                  unlockAudio()
                  const pos = run.indexOf(i)
                  if (run.length > 1 && pos < run.length - 1) {
                    // In a superset you go straight to the next exercise and rest after the last one.
                    rest.stop()
                    show(`Now: ${get(active.entries[run[pos + 1]].exerciseId).name}`)
                  } else rest.start(secs)
                }}
              />
            )
          }
          if (run.length === 1) return block(run[0])
          return (
            <div key={`g-${run[0]}`} className="overflow-hidden rounded-2xl border border-accent/35 bg-surface">
              <div className="flex items-center gap-2 border-b border-line/60 bg-accent/[0.06] px-4 py-2 text-[12px] font-medium text-accent">
                Superset · do one set of each, then rest
              </div>
              <div className="divide-y divide-line/60">{run.map(block)}</div>
            </div>
          )
        })}
        <Button className="mt-1 w-full" onClick={() => setPicker(true)}>
          <IPlus size={18} /> Add exercise
        </Button>
        <button className="mt-4 h-12 text-[14px] text-mute" onClick={() => setConfirm('discard')}>
          Discard workout
        </button>
      </main>

      <RestBar />
      {toast}

      <ExercisePicker open={picker} onClose={() => setPicker(false)} onPick={(ids) => update([...active.entries, ...ids.map((id) => makeEntry(get(id)))])} />

      <Sheet open={naming} onClose={() => setNaming(false)} title="Workout name">
        <form onSubmit={(e) => (e.preventDefault(), setNaming(false))} className="flex flex-col gap-3">
          <input autoFocus value={active.name} onChange={(e) => setActive({ ...active, name: e.target.value })} className="h-12 rounded-xl bg-raised px-3 text-[16px] outline-none" />
          <Button kind="primary">Done</Button>
        </form>
      </Sheet>

      <Sheet open={confirm === 'finish'} onClose={() => setConfirm(null)} title="Finish workout?">
        <p className="text-[15px] text-mute">
          {total - done} {total - done === 1 ? 'set is' : 'sets are'} not ticked. Only ticked sets will be saved.
        </p>
        <div className="mt-5 flex gap-2">
          <Button className="flex-1" onClick={() => setConfirm(null)}>Keep going</Button>
          <Button kind="primary" className="flex-1" onClick={finish}>Finish</Button>
        </div>
      </Sheet>
      <Sheet open={confirm === 'discard'} onClose={() => setConfirm(null)} title="Discard this workout?">
        <p className="text-[15px] text-mute">Nothing from this session will be saved.</p>
        <div className="mt-5 flex gap-2">
          <Button className="flex-1" onClick={() => setConfirm(null)}>Cancel</Button>
          <Button
            kind="danger"
            className="flex-1"
            onClick={() => {
              rest.stop()
              leaving.current = true
              setActive(null)
              goBack()
            }}
          >
            Discard
          </Button>
        </div>
      </Sheet>
    </div>
  )
}

function RestBar() {
  const { end, total, add, stop } = useRest()
  const now = useNow(250, !!end)
  const left = end ? Math.ceil((end - now) / 1000) : 0
  if (!end || left <= 0) return null
  return (
    <div className="bar-up pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 backdrop-blur">
      <div className="h-[3px] bg-line/50">
        <div className="h-full bg-accent transition-[width] duration-200" style={{ width: `${(left / total) * 100}%` }} />
      </div>
      <div className="mx-auto flex max-w-[560px] items-center gap-2 px-4 py-3">
        <div className="flex-1">
          <div className="num text-[32px] font-semibold leading-none">{fmtDuration(left * 1000)}</div>
          <div className="mt-1 text-[12px] text-mute">Rest</div>
        </div>
        <Button className="min-h-11 px-3 num" onClick={() => add(-15)}>−15</Button>
        <Button className="min-h-11 px-3 num" onClick={() => add(15)}>+15</Button>
        <Button kind="primary" className="min-h-11 px-5" onClick={stop}>Skip</Button>
      </div>
    </div>
  )
}

/** Keeps the screen on while logging, where the browser allows it. */
function useWakeLock() {
  {
    useEffect(() => {
      let lock: { release: () => Promise<void> } | null = null
      const wl = (navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock
      const get = () => wl?.request('screen').then((l) => (lock = l)).catch(() => {})
      get()
      const onVis = () => document.visibilityState === 'visible' && get()
      document.addEventListener('visibilitychange', onVis)
      return () => {
        document.removeEventListener('visibilitychange', onVis)
        lock?.release().catch(() => {})
      }
    }, [])
  }
}
