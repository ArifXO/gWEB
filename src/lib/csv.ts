import type { Equipment, Exercise, Muscle } from './catalogue'
import type { CustomExercise, Entry, Mode, SetLog, Workout } from './types'

// Moving in and out: workouts from Strong or Hevy (their CSV exports), and everything out
// as a spreadsheet, one row per set.

/** Parses CSV with quoted fields. Works out whether it uses commas or semicolons. */
export function parseCSV(text: string): string[][] {
  const t = text.replace(/^﻿/, '')
  const firstLine = t.slice(0, t.indexOf('\n') >>> 0)
  const sep = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ';' : ','
  const rows: string[][] = []
  let row: string[] = []
  let f = ''
  let q = false
  for (let i = 0; i < t.length; i++) {
    const c = t[i]
    if (q) {
      if (c === '"' && t[i + 1] === '"') (f += '"'), i++
      else if (c === '"') q = false
      else f += c
    } else if (c === '"') q = true
    else if (c === sep) row.push(f), (f = '')
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++
      row.push(f)
      if (row.some((x) => x !== '')) rows.push(row)
      row = []
      f = ''
    } else f += c
  }
  row.push(f)
  if (row.some((x) => x !== '')) rows.push(row)
  return rows
}

const csvCell = (v: string | number | undefined) => {
  const s = v === undefined ? '' : String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export type Source = 'strong' | 'hevy'

export interface ImportResult {
  source: Source
  workouts: Workout[]
  /** exercises we couldn't find in the library, added as your own */
  newExercises: CustomExercise[]
  matched: number
}

const norm = (s: string) => s.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim()

const EQUIP: Record<string, Equipment> = {
  barbell: 'Barbell', dumbbell: 'Dumbbell', cable: 'Cable', machine: 'Machine', bodyweight: 'Bodyweight', kettlebell: 'Kettlebell',
  'ez bar': 'EZ bar', 'smith machine': 'Smith machine', band: 'Band', 'resistance band': 'Band', 'weighted bodyweight': 'Bodyweight', 'assisted bodyweight': 'Bodyweight', 'plate': 'Other', other: 'Other',
}

/** Names other apps use for lifts the library calls something else. */
const ALIASES: Record<string, string> = {
  'squat': 'back squat', 'barbell squat': 'back squat', 'squat barbell': 'back squat',
  'bench press barbell': 'bench press', 'barbell bench press': 'bench press', 'deadlift barbell': 'deadlift', 'barbell deadlift': 'deadlift',
  'overhead press barbell': 'overhead press', 'barbell overhead press': 'overhead press', 'strict military press': 'overhead press',
  'bent over row barbell': 'barbell row', 'bent over row': 'barbell row', 'pull up': 'pull up', 'chin up': 'chin up',
  'running': 'treadmill', 'treadmill running': 'treadmill', 'rowing': 'rowing machine', 'rowing machine': 'rowing machine',
}

function guessMuscle(name: string): Muscle {
  const n = norm(name)
  const has = (...w: string[]) => w.some((x) => n.includes(x))
  if (has('run', 'bike', 'cycling', 'elliptical', 'treadmill', 'stair', 'jump rope', 'walk', 'swim', 'rowing machine', 'cardio')) return 'Cardio'
  if (has('calf')) return 'Calves'
  if (has('leg curl', 'hamstring', 'romanian', 'rdl', 'good morning', 'nordic')) return 'Hamstrings'
  if (has('hip thrust', 'glute', 'kickback', 'abduct')) return 'Glutes'
  if (has('squat', 'leg press', 'lunge', 'leg extension', 'step up', 'split')) return 'Quads'
  if (has('curl')) return 'Biceps'
  if (has('tricep', 'pushdown', 'skull', 'dip', 'close grip')) return 'Triceps'
  if (has('bench', 'chest', 'fly', 'flye', 'push up', 'pec')) return 'Chest'
  if (has('row', 'pulldown', 'pull up', 'chin up', 'lat ', 'deadlift', 'back extension', 'shrug')) return 'Back'
  if (has('press', 'lateral', 'raise', 'shoulder', 'delt', 'face pull')) return 'Shoulders'
  if (has('crunch', 'plank', 'ab ', 'abs', 'sit up', 'leg raise', 'twist', 'core', 'hollow')) return 'Core'
  if (has('wrist', 'forearm', 'grip')) return 'Forearms'
  return 'Full body'
}

/** Finds the library exercise for a name like "Bench Press (Dumbbell)", or makes one of your own. */
export function exerciseMatcher(all: Exercise[]) {
  const byName = new Map<string, Exercise>()
  for (const e of all) if (!byName.has(norm(e.name))) byName.set(norm(e.name), e)
  const made = new Map<string, CustomExercise>()
  let matched = 0
  const find = (raw: string): Exercise | undefined => {
    const m = raw.match(/^(.*?)\s*\(([^)]+)\)\s*$/)
    const base = norm(m ? m[1] : raw)
    const eq = m ? norm(m[2]) : ''
    const tries = [norm(raw), eq ? `${eq} ${base}` : '', eq ? `${base} ${eq}` : '', base].filter(Boolean)
    for (const t of tries) {
      const hit = byName.get(t) ?? byName.get(ALIASES[t] ?? '')
      if (hit) return hit
    }
    return undefined
  }
  return {
    get: (raw: string): Exercise => {
      const hit = find(raw)
      if (hit) {
        matched++
        return hit
      }
      const key = norm(raw)
      let ex = made.get(key)
      if (!ex) {
        const m = raw.match(/\(([^)]+)\)\s*$/)
        const equipment = (m && EQUIP[norm(m[1])]) || 'Other'
        ex = { id: `imported-${key.replace(/ /g, '-')}`, name: raw.trim(), muscle: guessMuscle(raw), equipment, custom: true, updatedAt: 0 }
        made.set(key, ex)
      }
      return ex
    },
    made: () => [...made.values()],
    matched: () => matched,
  }
}

const num = (s: string | undefined) => {
  const n = parseFloat((s ?? '').replace(',', '.'))
  return Number.isFinite(n) ? n : 0
}

/** Small stable hash, so importing the same file twice doesn't make duplicates. */
function hash(s: string) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return (h >>> 0).toString(36)
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

/** Dates as Strong ("2024-01-15 18:03:00") and Hevy ("15 Jan 2024, 18:03") write them. */
export function parseDate(s: string): number {
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?/)
  if (iso) return new Date(+iso[1], +iso[2] - 1, +iso[3], +iso[4], +iso[5], +(iso[6] ?? 0)).getTime()
  const h = s.match(/^(\d{1,2}) ([A-Za-z]{3})[a-z]* (\d{4}),? (\d{1,2}):(\d{2})/)
  if (h) return new Date(+h[3], MONTHS.indexOf(h[2].toLowerCase()), +h[1], +h[4], +h[5]).getTime()
  const t = Date.parse(s.replace(',', ''))
  return Number.isFinite(t) ? t : NaN
}

/** "1h 5m", "45m", "3900" (seconds) → milliseconds. */
function parseDuration(s: string): number {
  if (!s) return 0
  if (/^\d+$/.test(s.trim())) return +s * 1000
  const h = s.match(/(\d+)\s*h/)?.[1] ?? 0
  const m = s.match(/(\d+)\s*m/)?.[1] ?? 0
  const sec = s.match(/(\d+)\s*s/)?.[1] ?? 0
  return ((+h * 60 + +m) * 60 + +sec) * 1000
}

const KG_LB = 2.20462

interface Row {
  start: number
  end?: number
  title: string
  exercise: string
  warm: boolean
  w: number
  r: number
  d: number
  t: number
  group?: string
  note?: string
}

export function importCSV(text: string, all: Exercise[], unit: 'kg' | 'lb'): ImportResult {
  const rows = parseCSV(text)
  if (rows.length < 2) throw new Error('That file is empty.')
  const head = rows[0].map((h) => h.trim().toLowerCase())
  const col = (name: string) => head.indexOf(name)
  const get = (r: string[], name: string) => (col(name) >= 0 ? r[col(name)]?.trim() ?? '' : '')
  let source: Source
  const parsed: Row[] = []
  const round = (n: number) => Math.round(n * 2) / 2

  if (col('exercise_title') >= 0) {
    source = 'hevy'
    const wCol = col('weight_kg') >= 0 ? 'weight_kg' : 'weight_lbs'
    const wUnit = wCol === 'weight_kg' ? 'kg' : 'lb'
    const dCol = col('distance_km') >= 0 ? 'distance_km' : 'distance_miles'
    const dUnit = dCol === 'distance_km' ? 'km' : 'mi'
    for (const r of rows.slice(1)) {
      const start = parseDate(get(r, 'start_time'))
      if (!Number.isFinite(start)) continue
      let w = num(get(r, wCol))
      if (wUnit !== unit) w = round(wUnit === 'kg' ? w * KG_LB : w / KG_LB)
      let d = num(get(r, dCol))
      const want = unit === 'lb' ? 'mi' : 'km'
      if (d && dUnit !== want) d = Math.round((dUnit === 'km' ? d / 1.609 : d * 1.609) * 100) / 100
      const sup = get(r, 'superset_id')
      parsed.push({
        start,
        end: parseDate(get(r, 'end_time')) || undefined,
        title: get(r, 'title') || 'Workout',
        exercise: get(r, 'exercise_title'),
        warm: get(r, 'set_type').toLowerCase() === 'warmup',
        w,
        r: Math.round(num(get(r, 'reps'))),
        d,
        t: Math.round(num(get(r, 'duration_seconds'))),
        group: sup ? `hevy-${sup}` : undefined,
        note: get(r, 'description') || undefined,
      })
    }
  } else if (col('exercise name') >= 0) {
    source = 'strong'
    for (const r of rows.slice(1)) {
      const start = parseDate(get(r, 'date'))
      if (!Number.isFinite(start)) continue
      const order = get(r, 'set order')
      // Strong adds a "Rest Timer" row between sets in some exports: skip anything that isn't a set.
      if (order && /rest/i.test(order)) continue
      const dur = parseDuration(get(r, 'duration'))
      parsed.push({
        start,
        end: dur ? start + dur : undefined,
        title: get(r, 'workout name') || 'Workout',
        exercise: get(r, 'exercise name'),
        warm: order.toUpperCase() === 'W',
        w: num(get(r, 'weight')),
        r: Math.round(num(get(r, 'reps'))),
        d: num(get(r, 'distance')),
        t: Math.round(num(get(r, 'seconds'))),
        note: get(r, 'workout notes') || undefined,
      })
    }
  } else {
    throw new Error("This doesn't look like a Strong or Hevy export. In Strong use Settings → Export data; in Hevy use Settings → Export & import data → Export workouts.")
  }
  if (!parsed.length) throw new Error('No workouts found in that file.')

  const match = exerciseMatcher(all)
  const byWorkout = new Map<string, Row[]>()
  for (const r of parsed) {
    if (!r.exercise) continue
    const k = `${r.start}|${r.title}`
    byWorkout.set(k, [...(byWorkout.get(k) ?? []), r])
  }

  const workouts: Workout[] = []
  for (const [k, rs] of byWorkout) {
    const entries: Entry[] = []
    let cur: Entry | null = null
    let curName = ''
    for (const r of rs) {
      const ex = match.get(r.exercise)
      if (!cur || curName !== r.exercise) {
        cur = { exerciseId: ex.id, rest: 90, sets: [], ...(r.group ? { group: r.group } : {}) }
        curName = r.exercise
        entries.push(cur)
      }
      const mode: Mode = r.d || (ex.muscle === 'Cardio' && r.t) ? 'cardio' : r.t && !r.r ? 'time' : 'reps'
      if (mode !== 'reps') cur.mode = mode
      const s: SetLog =
        mode === 'cardio' ? { w: 0, r: 0, t: r.t, d: r.d, done: true }
        : mode === 'time' ? { w: r.w, r: 0, t: r.t, done: true }
        : { w: r.w, r: r.r, done: true }
      if (r.warm) s.warm = true
      cur.sets.push(s)
    }
    if (!entries.length) continue
    const first = rs[0]
    workouts.push({
      id: `imp-${hash(`${source}|${k}`)}`,
      name: first.title,
      startedAt: first.start,
      finishedAt: first.end && first.end > first.start ? first.end : first.start + 60 * 60000,
      updatedAt: 0,
      entries,
      ...(first.note ? { note: first.note } : {}),
    })
  }
  return { source, workouts, newExercises: match.made(), matched: match.matched() }
}

/** Every set you've logged, as a spreadsheet. */
export function exportCSV(workouts: Workout[], name: (id: string) => string, unit: 'kg' | 'lb'): string {
  const dist = unit === 'lb' ? 'mi' : 'km'
  const head = ['Date', 'Time', 'Workout', 'Exercise', 'Set', 'Warm-up', `Weight (${unit})`, 'Reps', 'Left reps', 'Seconds', `Distance (${dist})`, 'Superset', 'Workout note']
  const lines = [head.join(',')]
  const pad = (n: number) => String(n).padStart(2, '0')
  for (const w of [...workouts].sort((a, b) => a.startedAt - b.startedAt)) {
    const d = new Date(w.startedAt)
    const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
    const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`
    w.entries.forEach((e) => {
      let n = 0
      e.sets.forEach((s) => {
        if (!s.done) return
        const label = s.warm ? 'W' : String(++n)
        lines.push(
          [date, time, w.name, name(e.exerciseId), label, s.warm ? 'yes' : '', s.w || '', s.r || '', s.l ?? '', s.t ?? '', s.d ?? '', e.group ? 'yes' : '', w.note ?? '']
            .map(csvCell)
            .join(','),
        )
      })
    })
  }
  return lines.join('\n') + '\n'
}

export function download(text: string, filename: string, type: string) {
  const blob = new Blob([text], { type })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
