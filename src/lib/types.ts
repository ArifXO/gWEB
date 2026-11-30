import type { Exercise } from './catalogue'

/** Every synced record carries these: newest updatedAt wins, deletions are kept as tombstones. */
export interface Meta {
  id: string
  updatedAt: number
  deleted?: boolean
}

/** How an exercise is counted: weight × reps, a hold for time, or cardio (minutes and distance). */
export type Mode = 'reps' | 'time' | 'cardio'

export interface RoutineItem {
  exerciseId: string
  sets: number
  reps: number // for 'time': seconds per set; for 'cardio': minutes
  rest: number // seconds
  warmups?: number // extra lighter sets at the start
  group?: string // items next to each other with the same group are a superset
  backup?: string // exercise to swap in when the machine is taken
  sides?: boolean // log left and right reps separately
  mode?: Mode
}

export interface Routine extends Meta {
  name: string
  /** Legacy: routines used to belong to weekdays. Kept so old data still loads; no longer used. */
  days?: number[]
  /** Position in the rotation (A, B, C…). Lower comes first. */
  order?: number
  items: RoutineItem[]
}

export interface SetLog {
  w: number
  r: number // reps (right side when the entry counts sides); for 'time' unused
  done: boolean
  warm?: boolean // a warm-up set: not counted in bests or totals
  l?: number // left-side reps
  t?: number // seconds (holds) or seconds of cardio
  d?: number // distance (km or mi, following the unit setting)
}

export interface Entry {
  exerciseId: string
  sets: SetLog[]
  rest: number
  targetReps?: number
  group?: string
  backup?: string
  sides?: boolean
  mode?: Mode
}

export interface Workout extends Meta {
  name: string
  routineId?: string
  startedAt: number
  finishedAt?: number
  entries: Entry[]
  note?: string
}

export type CustomExercise = Exercise & Meta

export interface Settings extends Meta {
  unit: 'kg' | 'lb'
  defaultRest: number
  /** Routine picked by hand to do next, and when it was picked. A workout after that time clears it. */
  nextRoutine?: string
  nextAt?: number
  goalWeight?: number
  restSound?: boolean
  restFlash?: boolean
  restNotify?: boolean
}

/** A progress photo. The picture itself lives in storage (see lib/photos.ts); this is its record. */
export interface Photo extends Meta {
  at: number
  path: string
  note?: string
  up?: boolean // the picture has been uploaded, so other devices can fetch it
}

/** One body-weight entry per day; id is the date (YYYY-MM-DD). */
export interface WeighIn extends Meta {
  w: number
}

export type Kind = 'routine' | 'workout' | 'exercise' | 'settings' | 'weight' | 'photo'

export const uid = () =>
  (crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`)
