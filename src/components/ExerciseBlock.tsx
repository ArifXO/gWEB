import { useEffect, useMemo, useRef, useState } from 'react'
import { ExerciseAnim } from './anim/ExerciseAnim'
import { stepFor, useExercises } from '../lib/exercises'
import { useStore } from '../lib/store'
import { bests, finished, fmtDuration, fmtNum, lastPerformance, modeFor, prsFor, suggest } from '../lib/training'
import type { Entry, Mode, SetLog } from '../lib/types'
import { ICheck, IDown, IMinus, IMore, IPlay, IPlus, ITrash, IUp } from './icons'
import { NumberField, Sheet, useToast } from './ui'
import { ExerciseInfo } from './ExerciseInfo'
import { ExercisePicker } from './ExercisePicker'
import { IRefresh } from './icons'

interface Props {
  entry: Entry
  index: number
  count: number
  workoutId: string
  startedAt: number
  onChange: (e: Entry) => void
  onRemove: () => void
  onMove: (dir: -1 | 1) => void
  onSwap?: (exerciseId: string, keepBackup?: boolean) => void
  /** a set was ticked: `rest` is the rest that set asks for */
  onSetDone?: (rest: number) => void
  /** superset with the next exercise, or leave the superset */
  onPair?: () => void
  paired?: boolean
  canPair?: boolean
  /** editing a saved workout: sets are already done, no rest timer */
  editing?: boolean
}

export function ExerciseBlock({ entry, index, count, workoutId, startedAt, onChange, onRemove, onMove, onSwap, onSetDone, onPair, paired, canPair, editing }: Props) {
  const { get } = useExercises()
  const ex = get(entry.exerciseId)
  const unit = useStore((s) => s.settings.unit)
  const workouts = useStore((s) => s.workouts)
  const [menu, setMenu] = useState(false)
  const [info, setInfo] = useState(false)
  const [swap, setSwap] = useState<null | 'swap' | 'backup'>(null)
  const [justDone, setJustDone] = useState<number | null>(null)
  const [timer, setTimer] = useState<{ i: number; end: number; total: number } | null>(null)
  const [toast, show] = useToast()
  const step = stepFor(unit, ex)
  const mode: Mode = entry.mode ?? 'reps'
  const dist = unit === 'lb' ? 'mi' : 'km'

  const hist = useMemo(() => finished(workouts), [workouts])
  const last = useMemo(() => lastPerformance(hist, ex.id, startedAt, workoutId), [hist, ex.id, startedAt, workoutId])
  const prev = useMemo(() => bests(hist.filter((w) => w.startedAt < startedAt), ex.id, workoutId), [hist, ex.id, startedAt, workoutId])
  const sug = !editing && mode === 'reps' && entry.targetReps ? suggest(last?.sets ?? null, entry.targetReps, step) : null

  const setAt = (i: number, p: Partial<SetLog>) => onChange({ ...entry, sets: entry.sets.map((s, j) => (j === i ? { ...s, ...p } : s)) })
  /**
   * A new weight also fills the later sets still waiting at the old weight, so the common case is
   * one change per exercise. A set you've typed a different weight into, or ticked, keeps its own.
   */
  const setWeight = (i: number, w: number) => {
    const cur = entry.sets[i]
    onChange({ ...entry, sets: entry.sets.map((s, j) => (j === i ? { ...s, w } : j > i && !cur.warm && !s.warm && !s.done && s.w === cur.w ? { ...s, w } : s)) })
  }
  const addSet = () => {
    const l = [...entry.sets].reverse().find((s) => !s.warm) ?? entry.sets[entry.sets.length - 1]
    const base: SetLog = l ? { ...l, warm: undefined } : mode === 'time' ? { w: 0, r: 0, t: 30, done: false } : mode === 'cardio' ? { w: 0, r: 0, t: 1200, d: 0, done: false } : { w: 0, r: 10, done: false }
    onChange({ ...entry, sets: [...entry.sets, { ...base, done: !!editing }] })
  }
  const addWarmup = () => {
    const first = entry.sets.find((s) => !s.warm)
    const w = first ? Math.round((first.w * 0.5) / step) * step : 0
    const n = entry.sets.filter((s) => s.warm).length
    const set: SetLog = { ...(first ?? { r: 10, done: false }), w, r: Math.min(10, Math.max(5, first?.r ?? 10)), warm: true, done: !!editing }
    if (entry.sides) set.l = set.r
    const sets = [...entry.sets]
    sets.splice(n, 0, set)
    onChange({ ...entry, sets })
  }
  const removeSet = (i: number) => {
    const removed = entry.sets[i]
    onChange({ ...entry, sets: entry.sets.filter((_, j) => j !== i) })
    // Undo puts it back where it was, on top of whatever changed since.
    show(`Set ${labels[i]} deleted`, {
      label: 'Undo',
      run: () => {
        const cur = latest.current
        const sets = [...cur.sets]
        sets.splice(Math.min(i, sets.length), 0, removed)
        cur.onChange({ ...cur.entry, sets })
      },
    })
  }
  const copySet = (i: number) => {
    const s = entry.sets[i]
    const sets = [...entry.sets]
    sets.splice(i + 1, 0, { ...s, done: !!editing })
    onChange({ ...entry, sets })
    navigator.vibrate?.(10)
  }
  const latest = useRef({ entry, onChange, sets: entry.sets })
  latest.current = { entry, onChange, sets: entry.sets }

  const tick = (i: number, patch: Partial<SetLog> = {}) => {
    const s = { ...entry.sets[i], ...patch }
    const done = !s.done
    // Weights already follow as you change them (see setWeight), so ticking never overwrites a number you typed.
    const sets = entry.sets.map((x, j) => (j === i ? { ...s, done } : done && !s.warm && j > i && !x.done && !x.warm && !x.r ? { ...x, r: s.r } : x))
    setJustDone(done ? i : null)
    onChange({ ...entry, sets })
    if (done) {
      navigator.vibrate?.(15)
      onSetDone?.(s.warm ? Math.min(entry.rest, Math.round(entry.rest / 2 / 15) * 15 || 30) : entry.rest)
    }
  }

  // A hold's countdown: when it reaches zero the set ticks itself.
  useEffect(() => {
    if (!timer) return
    const h = setInterval(() => {
      if (Date.now() >= timer.end) {
        clearInterval(h)
        setTimer(null)
        navigator.vibrate?.([120, 60, 120])
        latestTick.current(timer.i, { t: timer.total })
      }
    }, 200)
    return () => clearInterval(h)
  }, [timer])
  const latestTick = useRef(tick)
  latestTick.current = tick
  const [, force] = useState(0)
  useEffect(() => {
    if (!timer) return
    const h = setInterval(() => force((n) => n + 1), 250)
    return () => clearInterval(h)
  }, [timer])

  const timedAction = (i: number) => {
    const s = entry.sets[i]
    if (s.done) return tick(i)
    if (timer?.i === i) {
      // stopped early: keep the time actually held
      const held = Math.max(1, Math.round((Date.now() - (timer.end - timer.total * 1000)) / 1000))
      setTimer(null)
      return tick(i, { t: held })
    }
    setTimer({ i, end: Date.now() + (s.t ?? 30) * 1000, total: s.t ?? 30 })
  }

  const toggleWarm = (i: number) => {
    if (mode !== 'reps') return
    setAt(i, { warm: entry.sets[i].warm ? undefined : true })
  }

  const allDone = entry.sets.length > 0 && entry.sets.every((s) => s.done)
  const lastText = last ? summarize(last.sets, unit) : null
  const backup = entry.backup ? get(entry.backup) : null

  // Numbered work sets: warm-ups show W and don't take a number.
  let n = 0
  const labels = entry.sets.map((s) => (s.warm ? 'W' : String(++n)))

  const cols = entry.sides && mode === 'reps' ? 'grid-cols-[22px_1.25fr_1fr_1fr_44px]' : 'grid-cols-[22px_1fr_1fr_44px]'
  const heads =
    mode === 'time' ? [ex.bodyweight || ex.equipment === 'Bodyweight' ? `Extra ${unit}` : unit, 'Seconds']
    : mode === 'cardio' ? ['Minutes', dist]
    : entry.sides ? [ex.bodyweight ? `Extra ${unit}` : unit, 'Left', 'Right']
    : [ex.bodyweight ? `Extra ${unit}` : unit, 'Reps']

  return (
    <section className={`border-line/60 bg-surface ${paired ? '' : 'rounded-2xl border'}`} aria-label={ex.name}>
      <div className="flex items-start gap-3 px-4 pt-4">
        <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => setInfo(true)} aria-label={`How to do ${ex.name}`}>
          <span className="shrink-0 rounded-xl bg-raised/70">
            <ExerciseAnim ex={ex} size={48} />
          </span>
          <span className="min-w-0">
            <span className={`block text-[18px] font-semibold leading-tight tracking-tight ${allDone ? 'text-mute' : ''}`}>{ex.name}</span>
            <span className="mt-1 block text-[13px] text-mute">
              {ex.muscle} · {ex.equipment} · <span className="whitespace-nowrap text-ink/70 underline decoration-line underline-offset-2">How to</span>
            </span>
          </span>
        </button>
        <button aria-label={`Options for ${ex.name}`} onClick={() => setMenu(true)} className="-mr-2 -mt-1 grid size-10 place-items-center rounded-full text-mute active:bg-raised">
          <IMore />
        </button>
      </div>

      {(lastText || sug || (backup && onSwap)) && (
        <div className="mx-4 mt-3 space-y-1 text-[13px] leading-snug">
          {lastText && (
            <div className="text-mute">
              Last time: <span className="num text-ink/80">{lastText}</span>
            </div>
          )}
          {sug && sug.up && <div className="text-accent">Try {fmtNum(sug.weight)} {unit}. You hit every rep last time.</div>}
          {backup && onSwap && !editing && (
            <button className="text-left text-mute active:text-ink" onClick={() => onSwap(backup.id, true)}>
              Machine taken? <span className="text-ink/80 underline decoration-line underline-offset-2">Use {backup.name}</span>
            </button>
          )}
        </div>
      )}

      <div className={`mt-3 grid ${cols} items-center gap-x-2 px-3 pb-1 text-[12px] text-faint`}>
        <span className="text-center">Set</span>
        {heads.map((h) => <span key={h} className="text-center">{h}</span>)}
        <span />
      </div>
      <ol className="space-y-2 px-3">
        {entry.sets.map((s, i) => {
          const prs = s.done && !editing && mode === 'reps' ? prsFor(s, prev) : []
          const running = timer?.i === i
          const left = running ? Math.max(0, Math.ceil((timer.end - Date.now()) / 1000)) : 0
          return (
            <li key={i}>
              <SwipeRow onDelete={() => removeSet(i)} onCopy={() => copySet(i)} label={`set ${labels[i]}`}>
                <div className={`grid ${cols} items-center gap-x-2 rounded-xl bg-surface transition-colors duration-300 ${s.done && !editing ? (s.warm ? 'bg-raised/60' : 'bg-accent/[0.07]') : ''} ${s.done && justDone === i ? 'row-done' : ''}`}>
                  <button
                    aria-label={mode === 'reps' ? (s.warm ? `Warm-up set. Tap to make it a working set` : `Set ${labels[i]}. Tap to mark as warm-up`) : `Set ${labels[i]}`}
                    onClick={() => toggleWarm(i)}
                    className={`num h-11 text-center text-[14px] ${s.warm ? 'font-semibold text-warn' : 'text-mute'}`}
                  >
                    {labels[i]}
                  </button>
                  {mode === 'cardio' ? (
                    <>
                      <NumberField compact label={`Set ${labels[i]} minutes`} value={Math.round(((s.t ?? 0) / 60) * 10) / 10} step={1} onChange={(m) => setAt(i, { t: Math.round(m * 60) })} dim={s.done && !editing} />
                      <NumberField compact label={`Set ${labels[i]} distance in ${dist}`} value={s.d ?? 0} step={0.1} onChange={(d) => setAt(i, { d: Math.round(d * 100) / 100 })} dim={s.done && !editing} />
                    </>
                  ) : mode === 'time' ? (
                    <>
                      <NumberField compact label={`Set ${labels[i]} weight`} value={s.w} step={step} onChange={(w) => setWeight(i, w)} dim={s.done && !editing} />
                      {running ? (
                        <div className="num grid h-12 place-items-center rounded-xl bg-accent/15 text-[20px] font-semibold text-accent" aria-live="polite">{fmtDuration(left * 1000)}</div>
                      ) : (
                        <NumberField compact label={`Set ${labels[i]} seconds`} value={s.t ?? 0} step={5} onChange={(t) => setAt(i, { t: Math.round(t) })} dim={s.done && !editing} />
                      )}
                    </>
                  ) : (
                    <>
                      <NumberField compact={!entry.sides} tight={entry.sides} label={`Set ${labels[i]} weight`} value={s.w} step={step} onChange={(w) => setWeight(i, w)} dim={s.done && !editing} />
                      {entry.sides && <NumberField tight label={`Set ${labels[i]} left reps`} value={s.l ?? s.r} step={1} onChange={(l) => setAt(i, { l: Math.round(l) })} dim={s.done && !editing} />}
                      <NumberField compact={!entry.sides} tight={entry.sides} label={`Set ${labels[i]} ${entry.sides ? 'right reps' : 'reps'}`} value={s.r} step={1} onChange={(r) => setAt(i, { r: Math.round(r) })} dim={s.done && !editing} />
                    </>
                  )}
                  {editing ? (
                    <button aria-label={`Delete set ${labels[i]}`} onClick={() => removeSet(i)} className="grid size-11 place-items-center rounded-xl text-mute active:bg-raised">
                      <ITrash size={18} />
                    </button>
                  ) : mode === 'time' && !s.done ? (
                    <button
                      aria-label={running ? `Stop and save set ${labels[i]}` : `Start the countdown for set ${labels[i]}`}
                      onClick={() => timedAction(i)}
                      className={`grid size-11 place-items-center rounded-xl border ${running ? 'border-accent text-accent' : 'border-line text-mute active:bg-raised'}`}
                    >
                      {running ? <span className="size-3.5 rounded-[3px] bg-accent" /> : <IPlay size={18} />}
                    </button>
                  ) : (
                    <button
                      aria-label={s.done ? `Undo set ${labels[i]}` : `Done set ${labels[i]}`}
                      aria-pressed={s.done}
                      onClick={() => tick(i)}
                      className={`grid size-11 place-items-center rounded-xl border ${s.done ? (s.warm ? 'border-line bg-line text-ink' : 'border-accent bg-accent text-accent-ink') : 'border-line text-faint active:bg-raised'} ${s.done && justDone === i ? 'tick-on' : ''}`}
                    >
                      <ICheck size={20} />
                    </button>
                  )}
                </div>
              </SwipeRow>
              {prs.length > 0 && <div className="mt-1 pl-8 text-[12px] font-medium text-warn">New best: {prs[0].toLowerCase()}</div>}
            </li>
          )
        })}
      </ol>
      {mode === 'reps' && !editing && entry.sets.some((s) => s.warm) && !entry.sets.some((s) => s.done) && (
        <p className="mx-4 mt-2 text-[12px] text-faint">W is a warm-up: lighter, and not counted in your bests.</p>
      )}
      {mode === 'time' && !editing && entry.sets.some((s) => !s.done) && (
        <p className="mx-4 mt-2 text-[12px] text-faint">Tap ▶ to start the countdown. Tap again to stop early.</p>
      )}
      <div className="mt-1 flex">
        <button onClick={addSet} className="flex h-12 flex-1 items-center justify-center gap-1.5 text-[14px] text-mute active:text-ink">
          <IPlus size={16} /> Add set
        </button>
        {mode === 'reps' && (
          <button onClick={addWarmup} className="flex h-12 flex-1 items-center justify-center gap-1.5 text-[14px] text-mute active:text-ink">
            <IPlus size={16} /> Warm-up
          </button>
        )}
      </div>

      <Sheet open={menu} onClose={() => setMenu(false)} title={ex.name}>
        <div className="flex flex-col">
          {onSwap && <MenuItem onClick={() => (setMenu(false), setSwap('swap'))} icon={<IRefresh size={20} />}>Swap for another exercise</MenuItem>}
          {onSwap && !editing && (
            <MenuItem onClick={() => (setMenu(false), setSwap('backup'))} icon={<IRefresh size={20} />}>
              {backup ? `Backup: ${backup.name}` : 'Set a backup for when the machine is taken'}
            </MenuItem>
          )}
          {onPair && (canPair || paired) && (
            <MenuItem onClick={() => (onPair(), setMenu(false))} icon={<ILink size={20} />}>
              {paired ? 'Take out of superset' : 'Superset with the next exercise'}
            </MenuItem>
          )}
          <MenuItem disabled={index === 0} onClick={() => (onMove(-1), setMenu(false))} icon={<IUp size={20} />}>Move up</MenuItem>
          <MenuItem disabled={index === count - 1} onClick={() => (onMove(1), setMenu(false))} icon={<IDown size={20} />}>Move down</MenuItem>
          <div className="border-b border-line/50 py-3">
            <div className="mb-2 text-[14px] text-mute">Count this by</div>
            <ModePicker value={mode} onChange={(m) => onChange(convert(entry, m, ex.bodyweight))} suggested={modeFor(ex)} />
          </div>
          {mode === 'reps' && (
            <Toggle label="Count left and right separately" on={!!entry.sides} onChange={(on) => onChange({ ...entry, sides: on || undefined, sets: entry.sets.map((s) => (on ? { ...s, l: s.l ?? s.r } : { ...s, l: undefined })) })} />
          )}
          {!editing && (
            <div className="flex items-center justify-between border-b border-line/50 py-3">
              <span className="text-[16px]">Rest between sets</span>
              <div className="w-40">
                <NumberField label="Rest seconds" value={entry.rest} step={15} onChange={(rest) => onChange({ ...entry, rest: Math.round(rest) })} />
              </div>
            </div>
          )}
          {!editing && (
            <MenuItem disabled={entry.sets.length === 0} onClick={() => (removeSet(entry.sets.length - 1), setMenu(false))} icon={<IMinus size={20} />}>Remove last set</MenuItem>
          )}
          <MenuItem danger onClick={() => (onRemove(), setMenu(false))} icon={<ITrash size={20} />}>Remove exercise</MenuItem>
          <p className="pt-3 text-[13px] text-faint">Tip: swipe a set left to delete it, or right to copy it. Tap a set number to mark it as a warm-up.</p>
        </div>
      </Sheet>
      <ExerciseInfo id={info ? ex.id : null} onClose={() => setInfo(false)} />
      {onSwap && (
        <ExercisePicker
          open={swap !== null}
          multi={false}
          title={swap === 'backup' ? `Backup for ${ex.name}` : `Swap ${ex.name}`}
          initialMuscle={ex.muscle}
          onClose={() => setSwap(null)}
          onPick={([id]) => (swap === 'backup' ? onChange({ ...entry, backup: id }) : onSwap(id))}
        />
      )}
      {toast}
    </section>
  )
}

/** Changes how an entry is counted, keeping what can be kept. */
function convert(e: Entry, m: Mode, bodyweight?: boolean): Entry {
  if ((e.mode ?? 'reps') === m) return e
  const sets = e.sets.map((s): SetLog => {
    if (m === 'time') return { w: bodyweight ? 0 : s.w, r: 0, t: s.t && s.t < 600 ? s.t : 30, done: s.done }
    if (m === 'cardio') return { w: 0, r: 0, t: s.t && s.t >= 60 ? s.t : 1200, d: s.d ?? 0, done: s.done }
    return { w: s.w, r: s.r || 10, done: s.done }
  })
  return { ...e, mode: m === 'reps' ? undefined : m, sides: m === 'reps' ? e.sides : undefined, targetReps: m === 'reps' ? e.targetReps : undefined, sets }
}

export function ModePicker({ value, onChange, suggested }: { value: Mode; onChange: (m: Mode) => void; suggested?: Mode }) {
  const opts: [Mode, string][] = [['reps', 'Weight & reps'], ['time', 'Time'], ['cardio', 'Cardio']]
  return (
    <div className="grid grid-cols-3 gap-1.5" role="radiogroup">
      {opts.map(([m, label]) => (
        <button
          key={m}
          type="button"
          role="radio"
          aria-checked={value === m}
          onClick={() => onChange(m)}
          className={`h-10 rounded-xl text-[13px] font-medium ${value === m ? 'bg-ink text-bg' : 'bg-raised text-mute'}`}
        >
          {label}
          {suggested === m && value !== m ? ' •' : ''}
        </button>
      ))}
    </div>
  )
}

export function Toggle({ label, on, onChange, hint }: { label: string; on: boolean; onChange: (on: boolean) => void; hint?: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className="flex w-full items-center gap-3 border-b border-line/50 py-3.5 text-left">
      <span className="flex-1">
        <span className="block text-[16px]">{label}</span>
        {hint && <span className="mt-0.5 block text-[13px] text-mute">{hint}</span>}
      </span>
      <span className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${on ? 'bg-accent' : 'bg-line'}`}>
        <span className={`absolute top-0.5 size-6 rounded-full bg-ink shadow transition-[left] duration-200 ${on ? 'left-[22px]' : 'left-0.5'}`} />
      </span>
    </button>
  )
}

/**
 * A row you can swipe: left to delete, right to copy. Taps on the fields inside still work,
 * because a swipe only starts once the finger has clearly moved sideways.
 */
function SwipeRow({ children, onDelete, onCopy, label }: { children: React.ReactNode; onDelete: () => void; onCopy: () => void; label: string }) {
  const el = useRef<HTMLDivElement>(null)
  const st = useRef<{ x0: number; y0: number; dx: number; on: boolean; id: number } | null>(null)
  const swiped = useRef(false)
  const [dx, setDx] = useState(0)
  const T = 84

  const onDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    st.current = { x0: e.clientX, y0: e.clientY, dx: 0, on: false, id: e.pointerId }
    swiped.current = false
  }
  const onMove = (e: React.PointerEvent) => {
    const s = st.current
    if (!s) return
    const ddx = e.clientX - s.x0
    const ddy = e.clientY - s.y0
    if (!s.on) {
      if (Math.abs(ddy) > 10 && Math.abs(ddy) > Math.abs(ddx)) return void (st.current = null)
      if (Math.abs(ddx) < 12 || Math.abs(ddx) < Math.abs(ddy) * 1.5) return
      s.on = true
      swiped.current = true
      el.current?.setPointerCapture(e.pointerId)
      el.current?.classList.remove('settle')
      ;(document.activeElement as HTMLElement | null)?.blur?.()
    }
    s.dx = Math.max(-160, Math.min(160, ddx))
    setDx(s.dx)
  }
  const onUp = () => {
    const s = st.current
    st.current = null
    if (!s?.on) return
    el.current?.classList.add('settle')
    if (s.dx <= -T) {
      setDx(-400)
      setTimeout(() => (onDelete(), el.current?.classList.remove('settle'), setDx(0)), 180)
    } else {
      if (s.dx >= T) onCopy()
      setDx(0)
    }
  }

  const hint = dx < 0 ? 'Delete' : 'Copy'
  return (
    <div className="relative overflow-hidden rounded-xl">
      {dx !== 0 && (
        <div className={`absolute inset-0 flex items-center rounded-xl px-4 text-[13px] font-semibold ${dx < 0 ? 'justify-end bg-[#ff6b6b]/20 text-[#ff6b6b]' : 'justify-start bg-good/15 text-good'}`} aria-hidden>
          <span style={{ opacity: Math.min(1, Math.abs(dx) / T) }}>{hint}</span>
        </div>
      )}
      <div
        ref={el}
        className="swipe-row relative"
        style={{ transform: dx ? `translateX(${dx}px)` : undefined }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onClickCapture={(e) => {
          if (swiped.current) {
            e.preventDefault()
            e.stopPropagation()
            swiped.current = false
          }
        }}
        aria-roledescription={`swipeable ${label}`}
      >
        {children}
      </div>
    </div>
  )
}

const ILink = ({ size = 22 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
    <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
  </svg>
)

function MenuItem({ children, icon, danger, ...p }: { icon: React.ReactNode; danger?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button className={`flex items-center gap-3 border-b border-line/50 py-4 text-left text-[16px] disabled:opacity-30 ${danger ? 'text-[#ff6b6b]' : ''}`} {...p}>
      <span className="text-mute">{icon}</span>
      {children}
    </button>
  )
}

const distUnit = (unit: string) => (unit === 'lb' ? 'mi' : 'km')

/** Reps of a set: "10", or "L10 R9" when left and right are counted. */
export const sidesText = (s: SetLog) => (s.l !== undefined ? `L${s.l} R${s.r}` : String(s.r))

/** One set as text: "60 kg × 10", "45 s", "20 min · 3.2 km", "8/8". */
export function setText(s: SetLog, unit: string): string {
  if (s.d !== undefined) return `${fmtNum(Math.round(((s.t ?? 0) / 60) * 10) / 10)} min${s.d ? ` · ${fmtNum(s.d)} ${distUnit(unit)}` : ''}`
  if (s.t !== undefined && !s.r) return `${s.w ? `${fmtNum(s.w)} ${unit} · ` : ''}${s.t} s`
  const reps = sidesText(s)
  return s.w ? `${fmtNum(s.w)} ${unit} × ${reps}` : `${reps} reps`
}

/** "60 kg × 10, 10, 8" or "60×10, 65×8" when weights differ. Warm-ups are left out. */
export function summarize(all: SetLog[], unit: string): string {
  const sets = all.some((s) => !s.warm) ? all.filter((s) => !s.warm) : all
  if (!sets.length) return ''
  const s0 = sets[0]
  if (s0.d !== undefined || (s0.t !== undefined && !s0.r)) return sets.map((s) => setText(s, unit)).join(', ')
  const reps = sidesText
  const same = sets.every((s) => s.w === s0.w)
  if (same) return s0.w ? `${fmtNum(s0.w)} ${unit} × ${sets.map(reps).join(', ')}` : `${sets.map(reps).join(', ')} reps`
  return sets.map((s) => `${fmtNum(s.w)}×${reps(s)}`).join(', ')
}

