import { describe, expect, it } from 'vitest'
import { CATALOGUE } from './catalogue'
import { importCSV, exportCSV, parseCSV, parseDate } from './csv'
import { groupRuns, nextRoutine, normalizeGroups, rotation, routineFromWorkout } from './session'
import { bests, modeFor, plural, setVolume, workoutVolume } from './training'
import { LISTED } from './catalogue'
import type { Routine, Workout } from './types'

const R = (id: string, order: number): Routine => ({ id, name: id, order, items: [], updatedAt: 1 })
const W = (id: string, routineId: string, startedAt: number): Workout => ({ id, name: id, routineId, startedAt, finishedAt: startedAt + 1, updatedAt: 1, entries: [] })

describe('rotation', () => {
  const routines = { a: R('a', 0), b: R('b', 1), c: R('c', 2) }
  it('starts at the first routine', () => {
    expect(nextRoutine(routines, [], {})?.id).toBe('a')
  })
  it('goes to the one after the last done, wrapping round', () => {
    expect(nextRoutine(routines, [W('w1', 'b', 10)], {})?.id).toBe('c')
    expect(nextRoutine(routines, [W('w2', 'c', 20), W('w1', 'b', 10)], {})?.id).toBe('a')
  })
  it('a hand-picked next routine wins until you train again', () => {
    const hist = [W('w1', 'a', 10)]
    expect(nextRoutine(routines, hist, { nextRoutine: 'c', nextAt: 11 })?.id).toBe('c')
    expect(nextRoutine(routines, [W('w2', 'c', 12), ...hist], { nextRoutine: 'c', nextAt: 11 })?.id).toBe('a')
  })
  it('orders old weekday routines by their first day', () => {
    const old = { x: { ...R('x', 0), order: undefined, days: [3] }, y: { ...R('y', 0), order: undefined, days: [0] } }
    expect(rotation(old).map((r) => r.id)).toEqual(['y', 'x'])
  })
})

describe('supersets', () => {
  it('groups neighbours with the same id', () => {
    expect(groupRuns([{}, { group: 'g' }, { group: 'g' }, {}])).toEqual([[0], [1, 2], [3]])
  })
  it('drops a group left with one member', () => {
    expect(normalizeGroups([{ group: 'g' }, {}, { group: 'g' }]).map((x) => x.group)).toEqual([undefined, undefined, undefined])
  })
})

describe('warm-ups', () => {
  it("don't count toward volume or bests", () => {
    expect(setVolume({ w: 100, r: 5, done: true, warm: true })).toBe(0)
    const w: Workout = { ...W('w', 'a', 1), entries: [{ exerciseId: 'x', rest: 60, sets: [{ w: 200, r: 5, done: true, warm: true }, { w: 100, r: 5, done: true }] }] }
    expect(workoutVolume(w)).toBe(500)
    expect(bests([w], 'x').weight).toBe(100)
  })
  it('left and right reps both count', () => {
    expect(setVolume({ w: 20, r: 8, l: 8, done: true })).toBe(320)
  })
})

describe('modes', () => {
  it('knows planks are timed and the treadmill is cardio', () => {
    const plank = CATALOGUE.find((e) => e.id === 'plank')!
    const tread = CATALOGUE.find((e) => e.name === 'Treadmill')!
    expect(modeFor(plank)).toBe('time')
    expect(modeFor(tread)).toBe('cardio')
    expect(modeFor(CATALOGUE.find((e) => e.id === 'bench-press')!)).toBe('reps')
  })
})

describe('save as routine', () => {
  it('keeps sets, reps, warm-ups and supersets', () => {
    const w: Workout = {
      ...W('w', 'a', 1),
      entries: [
        { exerciseId: 'bench-press', rest: 90, group: 'g', sets: [{ w: 40, r: 8, done: true, warm: true }, { w: 60, r: 8, done: true }, { w: 60, r: 8, done: true }] },
        { exerciseId: 'barbell-row', rest: 90, group: 'g', sets: [{ w: 50, r: 10, done: true }] },
      ],
    }
    const r = routineFromWorkout(w, 3)
    expect(r.order).toBe(3)
    expect(r.items[0]).toMatchObject({ exerciseId: 'bench-press', sets: 2, reps: 8, warmups: 1, group: 'g' })
    expect(r.items[1]).toMatchObject({ sets: 1, reps: 10, group: 'g' })
  })
})

describe('csv', () => {
  it('parses quotes and semicolons', () => {
    expect(parseCSV('a;b\n"x;1";"say ""hi"""\n')).toEqual([['a', 'b'], ['x;1', 'say "hi"']])
  })
  it('reads both date styles', () => {
    expect(new Date(parseDate('2024-01-15 18:03:00')).getHours()).toBe(18)
    expect(new Date(parseDate('15 Jan 2024, 18:03')).getMonth()).toBe(0)
  })
  it('imports a Strong export', () => {
    const csv = [
      'Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE',
      '2024-01-15 18:03:00,Push,1h 5m,Bench Press (Barbell),W,40,10,0,0,,,',
      '2024-01-15 18:03:00,Push,1h 5m,Bench Press (Barbell),1,60,8,0,0,,,',
      '2024-01-15 18:03:00,Push,1h 5m,Bench Press (Dumbbell),1,24,10,0,0,,,',
      '2024-01-15 18:03:00,Push,1h 5m,Plank,1,0,0,0,60,,,',
      '2024-01-15 18:03:00,Push,1h 5m,Zercher Carry Thing,1,30,10,0,0,,,',
    ].join('\n')
    const res = importCSV(csv, CATALOGUE, 'kg')
    expect(res.source).toBe('strong')
    expect(res.workouts).toHaveLength(1)
    const w = res.workouts[0]
    expect(w.finishedAt! - w.startedAt).toBe(65 * 60000)
    expect(w.entries.map((e) => e.exerciseId).slice(0, 3)).toEqual(['bench-press', 'dumbbell-bench-press', 'plank'])
    expect(w.entries[0].sets[0].warm).toBe(true)
    expect(w.entries[2]).toMatchObject({ mode: 'time', sets: [{ t: 60 }] })
    expect(res.newExercises.map((e) => e.name)).toEqual(['Zercher Carry Thing'])
    // same file again, same ids
    expect(importCSV(csv, CATALOGUE, 'kg').workouts[0].id).toBe(w.id)
  })
  it('imports a Hevy export and converts kg to lb', () => {
    const csv = [
      'title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_index,set_type,weight_kg,reps,distance_km,duration_seconds,rpe',
      'Legs,"15 Jan 2024, 18:00","15 Jan 2024, 19:00",,Squat (Barbell),0,,0,normal,100,5,,,',
      'Legs,"15 Jan 2024, 18:00","15 Jan 2024, 19:00",,Leg Extension (Machine),0,,0,normal,40,12,,,',
    ].join('\n')
    const res = importCSV(csv, CATALOGUE, 'lb')
    const w = res.workouts[0]
    expect(w.entries[0].exerciseId).toBe('back-squat')
    expect(w.entries[0].sets[0].w).toBe(220.5)
    expect(w.entries[0].group).toBe(w.entries[1].group)
  })
  it('exports one row per set', () => {
    const w: Workout = { ...W('w', 'a', new Date(2024, 0, 2, 9, 5).getTime()), name: 'Push, heavy', entries: [{ exerciseId: 'x', rest: 60, sets: [{ w: 60, r: 8, done: true, warm: true }, { w: 80, r: 5, done: true }] }] }
    const out = exportCSV([w], () => 'Bench', 'kg').trim().split('\n')
    expect(out).toHaveLength(3)
    expect(out[1]).toBe('2024-01-02,09:05,"Push, heavy",Bench,W,yes,60,8,,,,,')
    expect(out[2]).toBe('2024-01-02,09:05,"Push, heavy",Bench,1,,80,5,,,,,')
  })
})

describe('how exercises are counted', () => {
  const by = (name: string) => CATALOGUE.find((e) => e.name === name)!
  it('crunches are reps, not cardio', () => {
    for (const n of ['Crunch', 'Cable Crunch', 'Reverse Crunch', 'Air Bike']) expect(modeFor(by(n)), n).toBe('reps')
  })
  it('hanging moves and hang cleans are reps, holds are time', () => {
    for (const n of ['Hanging Leg Raise', 'Hanging Knee Raise', 'Hang Clean']) expect(modeFor(by(n)), n).toBe('reps')
    for (const n of ['Plank', 'Dead Hang', "Farmer's Carry"]) expect(modeFor(by(n)), n).toBe('time')
  })
  it('the list has no duplicate names', () => {
    const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '').replace(/s$/, '')
    const seen = new Set<string>()
    for (const e of LISTED) {
      expect(seen.has(key(e.name)), e.name).toBe(false)
      seen.add(key(e.name))
    }
  })
  it('plural', () => {
    expect(plural(1, 'workout')).toBe('1 workout')
    expect(plural(2, 'workout')).toBe('2 workouts')
  })
})

describe('refinements', () => {
  it('routine names from a workout stay unique', async () => {
    const { uniqueName } = await import('./session')
    expect(uniqueName('Push', ['Pull'])).toBe('Push')
    expect(uniqueName('Push', ['push', 'Push 2'])).toBe('Push 3')
  })
  it('workout length reads in minutes', async () => {
    const { fmtLength } = await import('./training')
    expect(fmtLength(55 * 60000)).toBe('55 min')
    expect(fmtLength(65 * 60000)).toBe('1 h 5 min')
    expect(fmtLength(60 * 60000)).toBe('1 h')
  })
})
