import type { Exercise } from './catalogue'
import { stepFor } from './exercises'
import { useStore } from './store'
import { finished, lastPerformance, modeFor, round, sidesFor, suggest } from './training'
import { uid, type Entry, type Routine, type RoutineItem, type SetLog, type Settings, type Workout } from './types'

type Plan = Partial<Omit<RoutineItem, 'exerciseId'>>

/** A fresh entry for an exercise, pre-filled from the last time it was done. */
export function makeEntry(ex: Exercise, plan?: Plan): Entry {
  const s = useStore.getState()
  const hist = finished(s.workouts)
  const last = lastPerformance(hist, ex.id)
  const mode = plan?.mode ?? modeFor(ex)
  const sides = plan?.sides ?? sidesFor(ex)
  const count = plan?.sets ?? last?.sets.length ?? 3
  const l0 = last?.sets[0]
  let work: SetLog
  if (mode === 'time') {
    work = { w: l0?.w ?? 0, r: 0, t: plan?.reps ?? l0?.t ?? 30, done: false }
  } else if (mode === 'cardio') {
    work = { w: 0, r: 0, t: plan?.reps ? plan.reps * 60 : l0?.t ?? 20 * 60, d: l0?.d ?? 0, done: false }
  } else {
    const reps = plan?.reps ?? l0?.r ?? 10
    const sug = suggest(last?.sets ?? null, reps, stepFor(s.settings.unit, ex))
    work = { w: sug?.weight ?? 0, r: reps, done: false, ...(sides ? { l: reps } : {}) }
  }
  const step = stepFor(s.settings.unit, ex)
  const nw = mode === 'reps' ? plan?.warmups ?? 0 : 0
  const warm: SetLog[] = Array.from({ length: nw }, (_, i) => ({
    ...work,
    // lighter first: 40%, then up towards 70%
    w: round(work.w * (nw === 1 ? 0.5 : 0.4 + (0.3 * i) / (nw - 1)), step),
    r: Math.max(5, Math.min(10, work.r)),
    ...(sides ? { l: Math.max(5, Math.min(10, work.r)) } : {}),
    warm: true,
  }))
  return {
    exerciseId: ex.id,
    rest: plan?.rest ?? s.settings.defaultRest,
    targetReps: mode === 'reps' ? plan?.reps : undefined,
    sets: [...warm, ...Array.from({ length: count }, () => ({ ...work }))],
    ...(plan?.group ? { group: plan.group } : {}),
    ...(plan?.backup ? { backup: plan.backup } : {}),
    ...(sides ? { sides: true } : {}),
    ...(mode !== 'reps' ? { mode } : {}),
  }
}

export function startWorkout(get: (id: string) => Exercise, routine?: Routine): Workout {
  const w: Workout = {
    id: uid(),
    name: routine?.name ?? 'Workout',
    routineId: routine?.id,
    startedAt: Date.now(),
    updatedAt: 0,
    entries: routine ? routine.items.map((it) => makeEntry(get(it.exerciseId), it)) : [],
  }
  useStore.getState().setActive(w)
  return w
}

/** Routines in rotation order (A, B, C…). Old weekday routines fall in by their first day. */
export function rotation(routines: Record<string, Routine>): Routine[] {
  const key = (r: Routine) => r.order ?? 1000 + Math.min(9, ...(r.days ?? []))
  return Object.values(routines)
    .filter((r) => !r.deleted)
    .sort((a, b) => key(a) - key(b) || a.name.localeCompare(b.name))
}

/**
 * The routine to do next: one you picked by hand (until you next train), otherwise
 * the one after the routine you did last, wrapping around.
 */
export function nextRoutine(routines: Record<string, Routine>, history: Workout[], settings: Pick<Settings, 'nextRoutine' | 'nextAt'>): Routine | undefined {
  const list = rotation(routines)
  if (!list.length) return undefined
  const newest = history[0]?.startedAt ?? 0
  if (settings.nextRoutine && (settings.nextAt ?? 0) > newest) {
    const r = list.find((x) => x.id === settings.nextRoutine)
    if (r) return r
  }
  const last = history.find((w) => w.routineId && list.some((r) => r.id === w.routineId))
  if (!last) return list[0]
  const i = list.findIndex((r) => r.id === last.routineId)
  return list[(i + 1) % list.length]
}

/** The routine after `id` in the rotation. */
export function after(routines: Record<string, Routine>, id: string): Routine | undefined {
  const list = rotation(routines)
  const i = list.findIndex((r) => r.id === id)
  return list.length ? list[(i + 1) % list.length] : undefined
}

/** Groups neighbouring entries/items that share a group id: [[0], [1, 2], [3]]. */
export function groupRuns<T extends { group?: string }>(list: T[]): number[][] {
  const out: number[][] = []
  list.forEach((x, i) => {
    const prev = out[out.length - 1]
    if (prev && x.group && list[prev[prev.length - 1]].group === x.group) prev.push(i)
    else out.push([i])
  })
  return out
}

/** Drops group ids that no longer join two neighbours (after a move, removal or unpairing). */
export function normalizeGroups<T extends { group?: string }>(list: T[]): T[] {
  const keep = new Set(groupRuns(list).filter((r) => r.length > 1).flatMap((r) => r))
  return list.map((x, i) => (x.group && !keep.has(i) ? { ...x, group: undefined } : x))
}

/** A routine built from a finished workout: same exercises, sets, reps and rest. */
export function routineFromWorkout(w: Workout, order: number): Omit<Routine, 'updatedAt'> {
  return {
    id: uid(),
    name: uniqueName(w.name, Object.values(useStore.getState().routines).filter((r) => !r.deleted).map((r) => r.name)),
    order,
    items: w.entries.map((e) => {
      const work = e.sets.filter((s) => !s.warm)
      const warm = e.sets.length - work.length
      const s0 = work[0] ?? e.sets[0]
      const reps = e.mode === 'time' ? s0?.t ?? 30 : e.mode === 'cardio' ? Math.round((s0?.t ?? 1200) / 60) : e.targetReps ?? mostCommon(work.map((s) => s.r)) ?? 10
      return {
        exerciseId: e.exerciseId,
        sets: Math.max(1, work.length),
        reps,
        rest: e.rest,
        ...(warm ? { warmups: warm } : {}),
        ...(e.group ? { group: e.group } : {}),
        ...(e.backup ? { backup: e.backup } : {}),
        ...(e.sides ? { sides: true } : {}),
        ...(e.mode ? { mode: e.mode } : {}),
      }
    }),
  }
}

/** "Push", or "Push 2" when a routine is already called Push. */
export function uniqueName(name: string, taken: string[]): string {
  const t = new Set(taken.map((x) => x.trim().toLowerCase()))
  if (!t.has(name.trim().toLowerCase())) return name
  let n = 2
  while (t.has(`${name} ${n}`.toLowerCase())) n++
  return `${name} ${n}`
}

function mostCommon(a: number[]): number | undefined {
  const m = new Map<number, number>()
  for (const x of a) m.set(x, (m.get(x) ?? 0) + 1)
  return [...m.entries()].sort((x, y) => y[1] - x[1])[0]?.[0]
}
