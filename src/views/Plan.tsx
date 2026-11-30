import { Fragment, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { BodyMap } from '../components/BodyMap'
import { ExercisePicker } from '../components/ExercisePicker'
import { ExerciseInfo } from '../components/ExerciseInfo'
import { ModePicker, Toggle } from '../components/ExerciseBlock'
import { ExerciseAnim } from '../components/anim/ExerciseAnim'
import { IChevronRight, IDown, IPlus, ITrash, IUp } from '../components/icons'
import { Button, Card, DiscardSheet, Header, NumberField, Sheet, useToast } from '../components/ui'
import { useBackLayer, useGoBack } from '../lib/backstack'
import { useExercises } from '../lib/exercises'
import { muscleLoad } from '../lib/muscles'
import { groupRuns, nextRoutine, normalizeGroups, rotation } from '../lib/session'
import { encodePlan, planFor, sendLink, shareUrl } from '../lib/share'
import { STARTERS } from '../lib/starters'
import { useStore } from '../lib/store'
import { finished, modeFor, sidesFor, plural } from '../lib/training'
import { uid, type Routine, type RoutineItem } from '../lib/types'

const letter = (i: number) => (i < 26 ? String.fromCharCode(65 + i) : String(i + 1))

/** Rough length of a routine in minutes: each set plus its rest. */
export function routineMinutes(r: Pick<Routine, 'items'>) {
  const secs = r.items.reduce((a, i) => {
    const work = i.mode === 'cardio' ? i.reps * 60 : i.mode === 'time' ? i.reps : 40
    return a + (i.sets + (i.warmups ?? 0)) * (work + (i.group ? 0 : i.rest)) + (i.group ? i.rest * i.sets * 0.5 : 0)
  }, 0)
  return Math.max(5, Math.round(secs / 60 / 5) * 5)
}

export function Plan() {
  const routines = useStore((s) => s.routines)
  const workouts = useStore((s) => s.workouts)
  const settings = useStore((s) => s.settings)
  const save = useStore((s) => s.saveRoutine)
  const { get } = useExercises()
  const nav = useNavigate()
  const [params] = useSearchParams()
  const [starters, setStarters] = useState(false)
  const [reorder, setReorder] = useState(false)
  const [link, setLink] = useState<string | null>(null)
  const [toast, show] = useToast()
  const list = useMemo(() => rotation(routines), [routines])
  const next = useMemo(() => nextRoutine(routines, finished(workouts), settings), [routines, workouts, settings])
  const added = params.get('added') === '1'

  const move = (i: number, d: -1 | 1) => {
    const a = [...list]
    ;[a[i], a[i + d]] = [a[i + d], a[i]]
    a.forEach((r, j) => r.order !== j && save({ ...r, order: j }))
  }

  const share = async () => {
    const url = shareUrl(await encodePlan(planFor(list, get)))
    const res = await sendLink(url, 'My workout plan')
    if (res === 'copied') show('Link copied. Send it to a friend.')
    if (res === 'failed') setLink(url)
  }

  return (
    <div className="mx-auto max-w-[560px] pb-28">
      <Header title="Plan" right={<Button kind="primary" className="min-h-10 px-3.5 text-[14px]" onClick={() => nav('/plan/new')}><IPlus size={16} /> Routine</Button>} />
      <div className="px-4">
        {added && <div className="slide-in mt-2 rounded-2xl border border-accent/40 bg-accent/[0.06] px-4 py-3 text-[14px]">Added the shared routines to the end of your plan.</div>}

        <section className="mt-2" aria-label="Routines">
          {list.length === 0 ? (
            <Card className="p-5">
              <div className="text-[17px] font-semibold">No routines yet</div>
              <p className="mt-1 text-[15px] text-mute">A routine is a list of exercises, like “Push” or “Legs”. Your routines take turns: after you finish one, the next one is up, on whatever day you train.</p>
              <div className="mt-4 flex gap-2">
                <Button kind="primary" className="flex-1" onClick={() => nav('/plan/new')}>Make one</Button>
                <Button className="flex-1" onClick={() => setStarters(true)}>Use a ready plan</Button>
              </div>
            </Card>
          ) : (
            <>
              <div className="mb-2 flex items-baseline justify-between">
                <h2 className="text-[13px] font-medium uppercase tracking-[0.08em] text-mute">Your rotation</h2>
                {list.length > 1 && (
                  <button className="h-8 px-1 text-[14px] text-mute active:text-ink" onClick={() => setReorder(!reorder)}>
                    {reorder ? 'Done' : 'Reorder'}
                  </button>
                )}
              </div>
              <p className="mb-3 text-[14px] text-mute">Routines take turns in this order. Train whenever you like: the next one is always the one after your last.</p>
            </>
          )}
          <ul className="flex flex-col gap-2">
            {list.map((r, i) => {
              const isNext = next?.id === r.id
              const body = (
                <Card className={`flex items-center gap-4 p-4 ${reorder ? '' : 'active:bg-raised'} ${isNext ? 'border-accent/45' : ''}`}>
                  <span className={`num grid size-8 shrink-0 place-items-center rounded-full text-[14px] font-semibold ${isNext ? 'bg-accent text-accent-ink' : 'bg-raised text-mute'}`}>{letter(i)}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-2">
                      <span className="truncate text-[17px] font-medium">{r.name}</span>
                      {isNext && <span className="shrink-0 text-[12px] font-medium text-accent">Up next</span>}
                    </div>
                    <div className="mt-0.5 text-[13px] text-mute">{plural(r.items.length, 'exercise')} · about {routineMinutes(r)} min</div>
                  </div>
                  {reorder ? (
                    <div className="flex">
                      <button aria-label={`Move ${r.name} up`} disabled={i === 0} onClick={() => move(i, -1)} className="grid size-10 place-items-center rounded-full text-mute disabled:opacity-25"><IUp size={18} /></button>
                      <button aria-label={`Move ${r.name} down`} disabled={i === list.length - 1} onClick={() => move(i, 1)} className="grid size-10 place-items-center rounded-full text-mute disabled:opacity-25"><IDown size={18} /></button>
                    </div>
                  ) : (
                    <>
                      <BodyMap load={muscleLoad(r.items.map((it) => ({ ex: get(it.exerciseId), sets: it.sets })))} full={4} size={56} />
                      <IChevronRight className="text-faint" />
                    </>
                  )}
                </Card>
              )
              return <li key={r.id}>{reorder ? body : <Link to={`/plan/${r.id}`}>{body}</Link>}</li>
            })}
          </ul>
          {list.length > 0 && (
            <div className="mt-3 flex gap-2">
              <Button className="flex-1 text-[14px]" onClick={share}>Share plan</Button>
              <Button className="flex-1 text-[14px]" onClick={() => setStarters(true)}>Add a ready plan</Button>
            </div>
          )}
        </section>
      </div>

      <Sheet open={starters} onClose={() => setStarters(false)} title="Ready-made plans">
        <p className="mb-3 text-[14px] text-mute">These are added as normal routines you can change.</p>
        <div className="flex flex-col gap-2">
          {STARTERS.map((p) => (
            <button
              key={p.name}
              className="rounded-2xl border border-line bg-raised/40 p-4 text-left active:bg-raised"
              onClick={() => {
                let order = list.length
                for (const r of p.routines) save({ id: uid(), ...r, order: order++ })
                setStarters(false)
              }}
            >
              <div className="text-[16px] font-medium">{p.name}</div>
              <div className="text-[13px] text-mute">{p.blurb} {p.routines.map((r) => r.name).join(', ')}.</div>
            </button>
          ))}
        </div>
      </Sheet>
      <LinkSheet url={link} onClose={() => setLink(null)} />
      {toast}
    </div>
  )
}

export function RoutineEdit() {
  const { id } = useParams()
  const isNew = id === 'new'
  const existing = useStore((s) => (id ? s.routines[id] : undefined))
  const routines = useStore((s) => s.routines)
  const save = useStore((s) => s.saveRoutine)
  const remove = useStore((s) => s.deleteRoutine)
  const setSettings = useStore((s) => s.setSettings)
  const defaultRest = useStore((s) => s.settings.defaultRest)
  const { get } = useExercises()
  const draft = (useLocation().state as { draft?: Omit<Routine, 'updatedAt'> } | null)?.draft
  const [start] = useState<Omit<Routine, 'updatedAt'>>(() => existing ?? ((isNew && draft) || { id: uid(), name: '', items: [], order: rotation(routines).length }))
  const [r, setR] = useState(start)
  const goBack = useGoBack('/plan')
  const [leaving, setLeaving] = useState(false)
  const [askDiscard, setAskDiscard] = useState(false)
  const dirty = JSON.stringify(r) !== JSON.stringify(start)
  // Phone back with unsaved changes asks first instead of throwing them away.
  useBackLayer(dirty && !leaving && !askDiscard, () => setAskDiscard(true))
  const leave = () => (setLeaving(true), goBack())
  const cancel = () => (dirty ? setAskDiscard(true) : leave())
  const [picker, setPicker] = useState(false)
  const [backupFor, setBackupFor] = useState<number | null>(null)
  const [more, setMore] = useState<number | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [link, setLink] = useState<string | null>(null)
  const [toast, show] = useToast()

  if (!isNew && (!existing || existing.deleted)) return <Header title="Routine not found" back="/plan" />

  const items = (a: RoutineItem[]) => setR({ ...r, items: normalizeGroups(a) })
  const setItem = (i: number, p: Partial<RoutineItem>) => items(r.items.map((x, j) => (j === i ? { ...x, ...p } : x)))
  const move = (i: number, d: -1 | 1) => {
    const a = [...r.items]
    ;[a[i], a[i + d]] = [a[i + d], a[i]]
    items(a)
  }
  const pair = (i: number) => {
    const a = [...r.items]
    const together = a[i].group && a[i].group === a[i + 1].group
    if (together) {
      // split the superset between i and i+1
      const g = uid()
      for (let j = i + 1; j < a.length && a[j].group === a[i].group; j++) a[j] = { ...a[j], group: g }
    } else {
      const g = a[i].group ?? a[i + 1].group ?? uid()
      a[i] = { ...a[i], group: g }
      a[i + 1] = { ...a[i + 1], group: g }
    }
    items(a)
  }
  const canSave = r.name.trim().length > 0
  const doSave = () => {
    save({ ...r, name: r.name.trim(), days: undefined })
    leave()
  }
  const share = async () => {
    const url = shareUrl(await encodePlan(planFor([{ ...r, updatedAt: 0 }], get)))
    const res = await sendLink(url, r.name || 'Routine')
    if (res === 'copied') show('Link copied. Send it to a friend.')
    if (res === 'failed') setLink(url)
  }
  const runs = groupRuns(r.items)
  const inGroup = new Set(runs.filter((x) => x.length > 1).flat())

  return (
    <div className="mx-auto max-w-[560px] pb-40">
      <Header
        title={isNew ? 'New routine' : 'Edit routine'}
        back="/plan"
        onBack={cancel}
        right={!isNew && r.items.length > 0 && <Button kind="ghost" className="min-h-10 px-3 text-[15px]" onClick={share}>Share</Button>}
      />
      <div className="flex flex-col gap-6 px-4 pt-2">
        <label className="flex flex-col gap-1.5">
          <span className="text-[13px] text-mute">Name</span>
          <input autoFocus={isNew} value={r.name} onChange={(e) => setR({ ...r, name: e.target.value })} placeholder="e.g. Push, Legs, Upper body" className="h-12 rounded-xl bg-raised px-3 text-[17px] outline-none placeholder:text-faint" />
        </label>

        <section>
          <div className="mb-2 text-[13px] text-mute">Exercises</div>
          <ol className="flex flex-col">
            {r.items.map((it, i) => {
              const ex = get(it.exerciseId)
              const mode = it.mode ?? modeFor(ex)
              const linked = i < r.items.length - 1 && it.group && it.group === r.items[i + 1].group
              const extras = [
                it.warmups ? `${it.warmups} warm-up${it.warmups > 1 ? 's' : ''}` : '',
                it.sides ? 'left & right' : '',
                it.backup ? `backup: ${get(it.backup).name}` : '',
              ].filter(Boolean)
              return (
                <Fragment key={`${it.exerciseId}-${i}`}>
                  <li>
                    <Card className={`p-3 ${inGroup.has(i) ? 'border-accent/35' : ''}`}>
                      <div className="flex items-center gap-1">
                        <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => setInfo(ex.id)} aria-label={`How to do ${ex.name}`}>
                          <span className="shrink-0 rounded-xl bg-raised/70">
                            <ExerciseAnim ex={ex} size={48} />
                          </span>
                          <span className="min-w-0">
                            <span className="block text-[16px] font-medium leading-tight">{ex.name}</span>
                            <span className="block text-[12px] text-mute">{ex.muscle} · <span className="whitespace-nowrap text-ink/70 underline decoration-line underline-offset-2">How to</span></span>
                          </span>
                        </button>
                        <button aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)} className="grid size-10 shrink-0 place-items-center rounded-full text-mute disabled:opacity-25"><IUp size={18} /></button>
                        <button aria-label="Move down" disabled={i === r.items.length - 1} onClick={() => move(i, 1)} className="grid size-10 shrink-0 place-items-center rounded-full text-mute disabled:opacity-25"><IDown size={18} /></button>
                        <button aria-label={`Remove ${ex.name}`} onClick={() => items(r.items.filter((_, j) => j !== i))} className="grid size-10 shrink-0 place-items-center rounded-full text-mute"><ITrash size={18} /></button>
                      </div>
                      <div className="mt-2 grid grid-cols-3 gap-2">
                        <Field label="Sets"><NumberField compact label="Sets" value={it.sets} step={1} min={1} onChange={(v) => setItem(i, { sets: Math.max(1, Math.round(v)) })} /></Field>
                        <Field label={mode === 'time' ? 'Seconds' : mode === 'cardio' ? 'Minutes' : 'Reps'}>
                          <NumberField compact label={mode === 'time' ? 'Seconds' : mode === 'cardio' ? 'Minutes' : 'Reps'} value={it.reps} step={mode === 'time' ? 5 : 1} min={1} onChange={(v) => setItem(i, { reps: Math.round(v) })} />
                        </Field>
                        <Field label="Rest (sec)"><NumberField compact label="Rest seconds" value={it.rest} step={15} onChange={(v) => setItem(i, { rest: Math.round(v) })} /></Field>
                      </div>
                      <button className="mt-2 flex h-9 w-full items-center gap-2 px-1 text-left text-[13px] text-mute active:text-ink" onClick={() => setMore(i)}>
                        <span className="flex-1 truncate">{extras.length ? extras.join(' · ') : 'Warm-ups, backup, more'}</span>
                        <IChevronRight size={16} className="text-faint" />
                      </button>
                    </Card>
                  </li>
                  {i < r.items.length - 1 && (
                    <li className="flex justify-center py-1">
                      <button
                        onClick={() => pair(i)}
                        aria-pressed={!!linked}
                        className={`flex h-8 items-center gap-1.5 rounded-full px-3 text-[12px] font-medium ${linked ? 'bg-accent/15 text-accent' : 'text-faint active:bg-raised'}`}
                      >
                        <span aria-hidden className={`h-3 w-px ${linked ? 'bg-accent' : 'bg-line'}`} />
                        {linked ? 'Superset (tap to split)' : 'Make a superset'}
                      </button>
                    </li>
                  )}
                </Fragment>
              )
            })}
          </ol>
          <ExerciseInfo id={info} onClose={() => setInfo(null)} />
          <Button className="mt-2 w-full" onClick={() => setPicker(true)}>
            <IPlus size={18} /> Add exercises
          </Button>
        </section>

        {!isNew && (
          <div className="flex flex-col">
            <button
              className="h-12 text-[14px] text-mute active:text-ink"
              onClick={() => {
                setSettings({ nextRoutine: r.id, nextAt: Date.now() })
                show(`${r.name} is up next`)
              }}
            >
              Do this one next
            </button>
            <button className="h-12 text-[14px] text-[#ff6b6b]" onClick={() => setConfirmDelete(true)}>Delete routine</button>
          </div>
        )}
      </div>

      <div className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg/95 backdrop-blur">
        <div className="mx-auto flex max-w-[560px] gap-2 px-4 py-3">
          <Button className="flex-1" onClick={cancel}>Cancel</Button>
          <Button kind="primary" className="flex-[2]" disabled={!canSave} onClick={doSave}>Save routine</Button>
        </div>
      </div>

      <ExercisePicker
        open={picker}
        onClose={() => setPicker(false)}
        onPick={(ids) =>
          items([
            ...r.items,
            ...ids.map((exerciseId) => {
              const ex = get(exerciseId)
              const mode = modeFor(ex)
              return { exerciseId, sets: mode === 'cardio' ? 1 : 3, reps: mode === 'cardio' ? 20 : mode === 'time' ? 30 : 10, rest: mode === 'cardio' ? 0 : defaultRest, ...(sidesFor(ex) ? { sides: true } : {}) }
            }),
          ])
        }
      />

      <Sheet open={more !== null} onClose={() => setMore(null)} title={more !== null ? get(r.items[more]?.exerciseId ?? '').name : ''}>
        {more !== null && r.items[more] && (() => {
          const it = r.items[more]
          const ex = get(it.exerciseId)
          const mode = it.mode ?? modeFor(ex)
          return (
            <div className="flex flex-col">
              <div className="border-b border-line/50 pb-3">
                <div className="mb-2 text-[14px] text-mute">Count this by</div>
                <ModePicker
                  value={mode}
                  suggested={modeFor(ex)}
                  onChange={(m) => setItem(more, { mode: m, reps: m === mode ? it.reps : m === 'time' ? 30 : m === 'cardio' ? 20 : 10, sides: m === 'reps' ? it.sides : undefined, warmups: m === 'reps' ? it.warmups : undefined })}
                />
              </div>
              {mode === 'reps' && (
                <div className="flex items-center justify-between gap-3 border-b border-line/50 py-3">
                  <span>
                    <span className="block text-[16px]">Warm-up sets</span>
                    <span className="block text-[13px] text-mute">Lighter sets first. They don't count toward your bests.</span>
                  </span>
                  <div className="w-32 shrink-0"><NumberField label="Warm-up sets" value={it.warmups ?? 0} step={1} onChange={(v) => setItem(more, { warmups: Math.min(5, Math.round(v)) || undefined })} /></div>
                </div>
              )}
              {mode === 'reps' && <Toggle label="Count left and right separately" hint="For one arm or one leg at a time." on={!!it.sides} onChange={(on) => setItem(more, { sides: on || undefined })} />}
              <button className="flex items-center gap-3 border-b border-line/50 py-3.5 text-left" onClick={() => setBackupFor(more)}>
                <span className="flex-1">
                  <span className="block text-[16px]">Backup exercise</span>
                  <span className="block text-[13px] text-mute">{it.backup ? get(it.backup).name : 'For when the machine is taken. One tap swaps it in.'}</span>
                </span>
                <IChevronRight size={18} className="text-faint" />
              </button>
              {it.backup && (
                <button className="py-3.5 text-left text-[15px] text-[#ff6b6b]" onClick={() => setItem(more, { backup: undefined })}>Remove backup</button>
              )}
              <Button kind="primary" className="mt-4" onClick={() => setMore(null)}>Done</Button>
            </div>
          )
        })()}
      </Sheet>

      {/* After the options sheet, so the list opens on top of it. */}
      <ExercisePicker
        open={backupFor !== null}
        multi={false}
        title="Backup exercise"
        initialMuscle={backupFor !== null ? get(r.items[backupFor].exerciseId).muscle : undefined}
        onClose={() => setBackupFor(null)}
        onPick={([x]) => backupFor !== null && setItem(backupFor, { backup: x })}
      />
      <DiscardSheet open={askDiscard} onKeep={() => setAskDiscard(false)} onDiscard={() => (setAskDiscard(false), leave())} />
      <Sheet open={confirmDelete} onClose={() => setConfirmDelete(false)} title={`Delete ${r.name || 'routine'}?`}>
        <p className="text-[15px] text-mute">Past workouts stay in your history.</p>
        <div className="mt-5 flex gap-2">
          <Button className="flex-1" onClick={() => setConfirmDelete(false)}>Cancel</Button>
          <Button kind="danger" className="flex-1" onClick={() => (remove(r.id), leave())}>Delete</Button>
        </div>
      </Sheet>
      <LinkSheet url={link} onClose={() => setLink(null)} />
      {toast}
    </div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-center text-[11px] text-faint">{label}</span>
      {children}
    </div>
  )
}

/** Shown when the link couldn't be shared or copied: the link itself, ready to select and copy. */
function LinkSheet({ url, onClose }: { url: string | null; onClose: () => void }) {
  return (
    <Sheet open={!!url} onClose={onClose} title="Copy this link">
      <p className="mb-3 text-[14px] text-mute">Your browser didn't let the app copy it. Press and hold the link to copy it, then send it to a friend.</p>
      <textarea readOnly value={url ?? ''} onFocus={(e) => e.currentTarget.select()} rows={4} className="w-full resize-none rounded-xl bg-raised p-3 text-[13px] text-ink outline-none" />
      <Button kind="primary" className="mt-3 w-full" onClick={onClose}>Done</Button>
    </Sheet>
  )
}
