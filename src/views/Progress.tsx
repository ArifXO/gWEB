import { useEffect, useMemo, useRef, useState } from 'react'
import { BodyMap } from '../components/BodyMap'
import { Button, Card, Empty, Header, NumberField, Sheet } from '../components/ui'
import { ExerciseInfo, LineChart } from '../components/ExerciseInfo'
import { IChevronRight } from '../components/icons'
import { summarize } from '../components/ExerciseBlock'
import { useExercises } from '../lib/exercises'
import { muscleLoad } from '../lib/muscles'
import { useStore } from '../lib/store'
import { e1rm, finished, fmtBig, fmtNum, isWork, setVolume, weekStart, weeklyVolume, plural } from '../lib/training'
import { addPhoto, removePhoto, retryUploads, usePhotoUrl } from '../lib/photos'
import type { Photo } from '../lib/types'
import type { SetLog, Workout } from '../lib/types'
import { IPlus } from '../components/icons'
import type { Exercise, Muscle } from '../lib/catalogue'
import { relDay, DATE_LOCALE, MONTHS } from '../lib/dates'

export default function Progress() {
  const workouts = useStore((s) => s.workouts)
  const unit = useStore((s) => s.settings.unit)
  const { get } = useExercises()
  const hist = useMemo(() => finished(workouts), [workouts])
  const [open, setOpen] = useState<string | null>(null)

  const weeks = useMemo(() => weeklyVolume(hist, 8), [hist])
  const thisWeek = useMemo(() => hist.filter((w) => w.startedAt >= weekStart(Date.now())), [hist])
  const load = useMemo(() => muscleLoad(thisWeek.flatMap((w) => w.entries.map((e) => ({ ex: get(e.exerciseId), sets: e.sets.filter(isWork).length })))), [thisWeek, get])
  const untrained = (['Chest', 'Back', 'Shoulders', 'Quads', 'Hamstrings', 'Glutes', 'Biceps', 'Triceps'] as Muscle[]).filter((m) => !(load[m] && load[m]! >= 1))
  const [mapMode, setMapMode] = useState<'week' | 'rest'>('week')
  const since = useMemo(() => daysSince(hist, get), [hist, get])

  const lifts = useMemo(() => {
    const m = new Map<string, { id: string; best: SetLog; count: number; lastAt: number }>()
    for (const w of hist)
      for (const e of w.entries)
        for (const s of e.sets.filter(isWork)) {
          const cur = m.get(e.exerciseId)
          if (!cur) m.set(e.exerciseId, { id: e.exerciseId, best: s, count: 1, lastAt: w.startedAt })
          else {
            if (e1rm(s.w, s.r) > e1rm(cur.best.w, cur.best.r)) cur.best = s
            cur.count++
          }
        }
    return [...m.values()].sort((a, b) => b.lastAt - a.lastAt)
  }, [hist])

  const total = hist.reduce((a, w) => a + w.entries.reduce((b, e) => b + e.sets.reduce((c, s) => c + setVolume(s), 0), 0), 0)
  const streak = useMemo(() => weekStreak(hist), [hist])
  const bestStreak = useMemo(() => longestWeekStreak(hist), [hist])

  if (!hist.length)
    return (
      <div className="mx-auto max-w-[560px] pb-28">
        <Header title="Progress" />
        <Empty title="Nothing to show yet">Finish a workout and your progress will build up here.</Empty>
        <div className="flex flex-col gap-3 px-4"><BodyWeight /><Photos /></div>
      </div>
    )

  const maxVol = Math.max(1, ...weeks.map((w) => w.volume))

  return (
    <div className="mx-auto max-w-[560px] pb-28">
      <Header title="Progress" />
      <div className="flex flex-col gap-3 px-4 pt-2">
        <div className="grid grid-cols-3 gap-2">
          <Tile value={String(hist.length)} label="Workouts" />
          <Tile value={`${streak}`} label={`${streak === 1 ? 'Week' : 'Weeks'} in a row${bestStreak > streak ? ` · best ${bestStreak}` : ''}`} />
          <Tile value={total >= 10000 ? `${fmtNum(Math.round(total / 100) / 10)}k` : fmtBig(total)} label={`${unit} lifted`} />
        </div>

        <Card className="p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[15px] font-semibold">{mapMode === 'week' ? 'This week' : 'Not trained lately'}</h2>
            <div className="flex rounded-full bg-raised p-0.5 text-[12px]" role="tablist">
              {([['week', 'This week'], ['rest', 'Lately']] as const).map(([k, label]) => (
                <button key={k} role="tab" aria-selected={mapMode === k} onClick={() => setMapMode(k)} className={`h-7 rounded-full px-3 font-medium ${mapMode === k ? 'bg-ink text-bg' : 'text-mute'}`}>
                  {label}
                </button>
              ))}
            </div>
          </div>
          {mapMode === 'week' ? (
            <div className="mt-3 flex items-center gap-5">
              <BodyMap load={load} full={10} size={150} showLabels />
              <div className="min-w-0 flex-1 text-[14px]">
                {thisWeek.length === 0 ? (
                  <p className="text-mute">No workouts yet this week.</p>
                ) : (
                  <>
                    <p className="text-mute">Brighter means more sets.</p>
                    {untrained.length > 0 && (
                      <p className="mt-2">
                        <span className="text-mute">Not trained yet:</span> {untrained.join(', ')}
                      </p>
                    )}
                  </>
                )}
              </div>
            </div>
          ) : (
            <div className="mt-3 flex items-center gap-5">
              <BodyMap load={Object.fromEntries(since.map((x) => [x.m, Math.min(14, x.days)]))} full={14} size={150} showLabels />
              <div className="min-w-0 flex-1 text-[14px]">
                <p className="text-mute">Brighter means it's been longer.</p>
                <ul className="mt-2 space-y-1">
                  {since.slice(0, 6).map((x) => (
                    <li key={x.m} className="flex justify-between gap-2">
                      <span>{x.m}</span>
                      <span className="num text-mute">{x.days === Infinity ? 'never' : x.days === 0 ? 'today' : x.days === 1 ? '1 day' : `${x.days} days`}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </Card>

        <Card className="p-4">
          <div className="flex items-baseline justify-between">
            <h2 className="text-[15px] font-semibold">Weight lifted per week</h2>
            <span className="text-[12px] text-mute">last 8 weeks</span>
          </div>
          <div className="mt-4 flex h-32 items-end gap-2" role="img" aria-label="Weekly total weight lifted">
            {weeks.map((w, i) => (
              <div key={w.week} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
                <div className="num text-[10px] text-mute">{w.volume ? `${fmtNum(Math.round(w.volume / 100) / 10)}k` : ''}</div>
                <div className={`w-full rounded-md ${i === weeks.length - 1 ? 'bg-accent' : 'bg-ink/25'}`} style={{ height: `${Math.max(w.volume ? 4 : 2, (w.volume / maxVol) * 100)}%` }} />
                <div className="text-[10px] text-faint">{new Date(w.week).toLocaleDateString(DATE_LOCALE, { day: 'numeric', month: 'short' })}</div>
              </div>
            ))}
          </div>
        </Card>

        <Calendar hist={hist} />
        <BodyWeight />
        <Photos />

        <section className="mt-3">
          <h2 className="mb-2 text-[13px] font-medium uppercase tracking-[0.08em] text-mute">Your lifts</h2>
          <ul className="overflow-hidden rounded-2xl border border-line/60 bg-surface">
            {lifts.map((l) => (
              <li key={l.id} className="border-b border-line/50 last:border-b-0">
                <button onClick={() => setOpen(l.id)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left active:bg-raised">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[15px]">{get(l.id).name}</div>
                    <div className="text-[12px] text-mute">Last done: {relDay(l.lastAt)}</div>
                  </div>
                  <div className="text-right">
                    <div className="num text-[15px]">{summarize([l.best], unit)}</div>
                    <div className="text-[11px] text-faint">best set</div>
                  </div>
                  <IChevronRight size={18} className="text-faint" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>
      <ExerciseInfo id={open} onClose={() => setOpen(null)} />
    </div>
  )
}

function Tile({ value, label }: { value: string; label: string }) {
  return (
    <div className="rounded-2xl border border-line/60 bg-surface px-3 py-3">
      <div className="num text-[22px] font-semibold">{value}</div>
      <div className="mt-0.5 text-[12px] leading-tight text-mute">{label}</div>
    </div>
  )
}

/** Weeks in a row (ending this week or last) with at least one workout. */
function weekStreak(hist: Workout[]): number {
  const weeks = new Set(hist.map((w) => weekStart(w.startedAt)))
  let cur = weekStart(Date.now())
  if (!weeks.has(cur)) cur = weekStart(cur - 86400000)
  let n = 0
  while (weeks.has(cur)) {
    n++
    cur = weekStart(cur - 86400000)
  }
  return n
}

/** The longest run of weeks in a row with at least one workout. */
function longestWeekStreak(hist: Workout[]): number {
  const weeks = [...new Set(hist.map((w) => weekStart(w.startedAt)))].sort((a, b) => a - b)
  let best = 0
  let run = 0
  let prev = 0
  for (const w of weeks) {
    // the week before this one (going back half a week and snapping, so clock changes don't matter)
    run = prev && weekStart(w - 3.5 * 86400000) === prev ? run + 1 : 1
    best = Math.max(best, run)
    prev = w
  }
  return best
}

const MAP_MUSCLES: Muscle[] = ['Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Forearms', 'Core', 'Quads', 'Hamstrings', 'Glutes', 'Calves']

/** Days since each muscle last got real work (at least one set), longest first. */
function daysSince(hist: Workout[], get: (id: string) => Exercise): { m: Muscle; days: number }[] {
  const today = new Date().setHours(0, 0, 0, 0)
  const last = new Map<Muscle, number>()
  for (const w of hist) {
    const l = muscleLoad(w.entries.map((e) => ({ ex: get(e.exerciseId), sets: e.sets.filter(isWork).length })))
    for (const m of MAP_MUSCLES) if (!last.has(m) && (l[m] ?? 0) >= 1) last.set(m, new Date(w.startedAt).setHours(0, 0, 0, 0))
  }
  return MAP_MUSCLES.map((m) => ({ m, days: last.has(m) ? Math.round((today - last.get(m)!) / 86400000) : Infinity })).sort((a, b) => b.days - a.days)
}

/** A year of training as a grid of days (one column per week), with sets setting the shade. */
function Calendar({ hist }: { hist: Workout[] }) {
  const weeks = 53
  const scroller = useRef<HTMLDivElement>(null)
  const perDay = new Map<number, number>()
  for (const w of hist) {
    const k = new Date(w.startedAt).setHours(0, 0, 0, 0)
    perDay.set(k, (perDay.get(k) ?? 0) + w.entries.reduce((a, e) => a + e.sets.filter(isWork).length, 0))
  }
  const start = weekStart(Date.now()) - (weeks - 1) * 7 * 86400000
  const today = new Date().setHours(0, 0, 0, 0)
  const cols = Array.from({ length: weeks }, (_, c) =>
    Array.from({ length: 7 }, (_, r) => {
      const d = new Date(start)
      d.setDate(d.getDate() + c * 7 + r)
      const t = d.getTime()
      return { t, sets: perDay.get(t) ?? (perDay.has(t) ? 1 : 0), on: perDay.has(t), future: t > today }
    }),
  )
  const yearAgo = today - 365 * 86400000
  const count = hist.filter((w) => w.startedAt >= yearAgo).length
  const days = [...perDay.keys()].filter((t) => t >= yearAgo).length
  useEffect(() => {
    const el = scroller.current
    if (el) el.scrollLeft = el.scrollWidth
  }, [])
  const shade = (n: number) => (n >= 20 ? 'bg-accent' : n >= 12 ? 'bg-accent/75' : n >= 6 ? 'bg-accent/50' : 'bg-accent/30')
  return (
    <Card className="p-4">
      <div className="flex items-baseline justify-between">
        <h2 className="text-[15px] font-semibold">Your year</h2>
        <span className="text-[12px] text-mute">{days === count ? plural(count, 'workout') : `${plural(count, 'workout')} on ${plural(days, 'day')}`}</span>
      </div>
      <div ref={scroller} className="no-scrollbar -mx-1 mt-3 overflow-x-auto px-1">
        <div className="flex w-max gap-[3px]" role="img" aria-label={`${plural(count, 'workout')} on ${plural(days, 'day')} in the last year`}>
          {cols.map((col, i) => {
            const first = new Date(col[0].t)
            const label = first.getDate() <= 7 ? MONTHS[first.getMonth()] : ''
            return (
              <div key={i} className="flex flex-col gap-[3px]">
                <div className="h-3 text-[9px] leading-3 text-faint">{label}</div>
                {col.map((d) => (
                  <div key={d.t} title={new Date(d.t).toDateString()} className={`size-[13px] rounded-[3px] ${d.future ? 'bg-transparent' : d.on ? shade(d.sets) : 'bg-raised'}`} />
                ))}
              </div>
            )
          })}
        </div>
      </div>
      <div className="mt-2 flex items-center justify-end gap-1 text-[10px] text-faint">
        Fewer sets
        {['bg-accent/30', 'bg-accent/50', 'bg-accent/75', 'bg-accent'].map((c) => <span key={c} className={`size-2.5 rounded-[2px] ${c}`} />)}
        More
      </div>
    </Card>
  )
}

const dayKey = (t = Date.now()) => {
  const d = new Date(t)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Change per week over the last four weeks of weigh-ins (a straight-line fit), or null without enough data. */
export function weeklyRate(list: { id: string; w: number }[], now = Date.now()): number | null {
  const pts = list.map((x) => ({ t: new Date(x.id + 'T12:00').getTime(), w: x.w })).filter((p) => p.t >= now - 28 * 86400000)
  if (pts.length < 2 || pts[pts.length - 1].t - pts[0].t < 6 * 86400000) return null
  const mt = pts.reduce((a, p) => a + p.t, 0) / pts.length
  const mw = pts.reduce((a, p) => a + p.w, 0) / pts.length
  const num = pts.reduce((a, p) => a + (p.t - mt) * (p.w - mw), 0)
  const den = pts.reduce((a, p) => a + (p.t - mt) ** 2, 0)
  return den ? (num / den) * 7 * 86400000 : null
}

function BodyWeight() {
  const weights = useStore((s) => s.weights)
  const unit = useStore((s) => s.settings.unit)
  const goal = useStore((s) => s.settings.goalWeight)
  const setSettings = useStore((s) => s.setSettings)
  const logWeight = useStore((s) => s.logWeight)
  const deleteWeight = useStore((s) => s.deleteWeight)
  const list = useMemo(() => Object.values(weights ?? {}).filter((x) => !x.deleted).sort((a, b) => a.id.localeCompare(b.id)), [weights])
  const last = list[list.length - 1]
  const [open, setOpen] = useState<null | 'log' | 'goal'>(null)
  const [val, setVal] = useState(0)
  const rate = useMemo(() => weeklyRate(list), [list])
  const pts = list.slice(-30).map((x) => ({ at: new Date(x.id).getTime(), v: x.w }))
  const toGo = goal && last ? Math.round((goal - last.w) * 10) / 10 : null
  const weeksLeft = toGo && rate && Math.sign(rate) === Math.sign(toGo) && Math.abs(rate) >= 0.05 ? Math.ceil(toGo / rate) : null

  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold">Body weight</h2>
          {last ? (
            <div className="mt-1 flex flex-wrap items-baseline gap-x-2">
              <span className="num text-[24px] font-semibold">{fmtNum(last.w)}</span>
              <span className="text-[13px] text-mute">{unit}</span>
              {rate !== null && (
                <span className="num text-[13px] text-mute">
                  {Math.abs(rate) < 0.05 ? 'steady' : `${rate > 0 ? '+' : '−'}${fmtNum(Math.round(Math.abs(rate) * 10) / 10)} ${unit} a week`}
                </span>
              )}
            </div>
          ) : (
            <p className="mt-1 text-[14px] text-mute">Log your weight now and then to see the trend.</p>
          )}
        </div>
        <Button className="min-h-10 shrink-0 px-3 text-[14px]" onClick={() => (setVal(last?.w ?? 0), setOpen('log'))}>
          <IPlus size={16} /> Log
        </Button>
      </div>
      {pts.length > 1 && <LineChart points={pts} unit={unit} label="Last 30 entries" goal={goal} />}
      <button className="mt-3 flex h-10 w-full items-center justify-between rounded-xl bg-raised/60 px-3 text-left text-[14px] active:bg-raised" onClick={() => (setVal(goal ?? last?.w ?? 0), setOpen('goal'))}>
        {goal ? (
          <span>
            Goal <span className="num">{fmtNum(goal)} {unit}</span>
            {toGo !== null && (
              <span className="text-mute">
                {' '}· {toGo === 0 ? 'reached' : `${fmtNum(Math.abs(toGo))} to go`}
                {weeksLeft ? `, about ${weeksLeft} ${weeksLeft === 1 ? 'week' : 'weeks'} at this rate` : ''}
              </span>
            )}
          </span>
        ) : (
          <span className="text-mute">Set a goal weight</span>
        )}
        <IChevronRight size={16} className="text-faint" />
      </button>
      <Sheet open={open === 'log'} onClose={() => setOpen(null)} title="Log body weight">
        <p className="mb-3 text-[14px] text-mute">Today, {new Date().toLocaleDateString(DATE_LOCALE, { day: 'numeric', month: 'long' })}. Logging again today replaces it.</p>
        <NumberField label={`Body weight in ${unit}`} value={val} step={0.1} onChange={setVal} />
        <div className="mt-4 flex gap-2">
          {weights?.[dayKey()] && !weights[dayKey()].deleted && (
            <Button kind="danger" className="flex-1" onClick={() => (deleteWeight(dayKey()), setOpen(null))}>Remove today</Button>
          )}
          <Button kind="primary" className="flex-[2]" disabled={!val} onClick={() => (logWeight(dayKey(), Math.round(val * 10) / 10), setOpen(null))}>Save</Button>
        </div>
      </Sheet>
      <Sheet open={open === 'goal'} onClose={() => setOpen(null)} title="Goal weight">
        <p className="mb-3 text-[14px] text-mute">Shown as a line on the chart, with how long it might take at your current rate.</p>
        <NumberField label={`Goal weight in ${unit}`} value={val} step={0.5} onChange={setVal} />
        <div className="mt-4 flex gap-2">
          {goal && <Button kind="danger" className="flex-1" onClick={() => (setSettings({ goalWeight: undefined }), setOpen(null))}>Remove goal</Button>}
          <Button kind="primary" className="flex-[2]" disabled={!val} onClick={() => (setSettings({ goalWeight: Math.round(val * 10) / 10 }), setOpen(null))}>Save</Button>
        </div>
      </Sheet>
    </Card>
  )
}

/** Progress photos: a strip of pictures by date, a viewer, and a before/after slider. */
function Photos() {
  const photos = useStore((s) => s.photos)
  const list = useMemo(() => Object.values(photos ?? {}).filter((p) => !p.deleted).sort((a, b) => b.at - a.at), [photos])
  const file = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [view, setView] = useState<Photo | null>(null)
  const [compare, setCompare] = useState(false)
  useEffect(() => void retryUploads(), [])

  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-semibold">Progress photos</h2>
          <p className="mt-1 text-[14px] text-mute">{list.length ? `${list.length} ${list.length === 1 ? 'photo' : 'photos'}. Only you can see them.` : 'A photo every few weeks shows change the scale misses. Only you can see them.'}</p>
        </div>
        <Button className="min-h-10 shrink-0 px-3 text-[14px]" disabled={busy} onClick={() => file.current?.click()}>
          <IPlus size={16} /> {busy ? 'Adding…' : 'Add'}
        </Button>
      </div>
      {err && <p className="mt-2 text-[13px] text-[#ff6b6b]">{err}</p>}
      {list.length > 0 && (
        <div className="no-scrollbar -mx-4 mt-3 flex gap-2 overflow-x-auto px-4">
          {list.map((p) => (
            <button key={p.id} onClick={() => setView(p)} className="w-[84px] shrink-0 text-left">
              <Thumb p={p} className="aspect-[3/4] w-full" />
              <div className="mt-1 text-[11px] text-mute">{new Date(p.at).toLocaleDateString(DATE_LOCALE, { day: 'numeric', month: 'short', year: '2-digit' })}</div>
            </button>
          ))}
        </div>
      )}
      {list.length > 1 && (
        <Button className="mt-3 w-full text-[14px]" onClick={() => setCompare(true)}>Compare before and after</Button>
      )}
      <input
        ref={file}
        type="file"
        accept="image/*"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (!f) return
          setBusy(true)
          setErr(null)
          try {
            await addPhoto(f, f.lastModified && Date.now() - f.lastModified < 365 * 86400000 ? f.lastModified : Date.now())
          } catch (x) {
            setErr(x instanceof Error ? x.message : "Couldn't add that photo")
          } finally {
            setBusy(false)
          }
        }}
      />
      <Sheet open={!!view} onClose={() => setView(null)} title={view ? new Date(view.at).toLocaleDateString(DATE_LOCALE, { day: 'numeric', month: 'long', year: 'numeric' }) : ''}>
        {view && (
          <div className="flex flex-col gap-3">
            <Thumb p={view} className="max-h-[62dvh] w-full" contain />
            <Button kind="danger" onClick={() => (removePhoto(view), setView(null))}>Delete photo</Button>
          </div>
        )}
      </Sheet>
      <Sheet open={compare} onClose={() => setCompare(false)} title="Before and after" full>
        {compare && <Compare list={list} />}
      </Sheet>
    </Card>
  )
}

function Thumb({ p, className = '', contain }: { p: Photo; className?: string; contain?: boolean }) {
  const url = usePhotoUrl(p)
  if (url === 'missing') return <div className={`grid place-items-center rounded-xl bg-raised text-center text-[11px] text-faint ${className}`}>Not on this phone yet</div>
  if (!url) return <div className={`animate-pulse rounded-xl bg-raised ${className}`} />
  return <img src={url} alt={`Progress photo from ${new Date(p.at).toLocaleDateString(DATE_LOCALE)}`} className={`rounded-xl bg-raised ${contain ? 'object-contain' : 'object-cover'} ${className}`} />
}

function Compare({ list }: { list: Photo[] }) {
  const [a, setA] = useState(list[list.length - 1].id) // oldest
  const [b, setB] = useState(list[0].id) // newest
  const [pos, setPos] = useState(50)
  const before = list.find((p) => p.id === a)!
  const after = list.find((p) => p.id === b)!
  const ua = usePhotoUrl(before)
  const ub = usePhotoUrl(after)
  const days = Math.round(Math.abs(after.at - before.at) / 86400000)
  const pick = (value: string, set: (v: string) => void, label: string) => (
    <label className="flex flex-1 flex-col gap-1">
      <span className="text-[12px] text-mute">{label}</span>
      <select value={value} onChange={(e) => set(e.target.value)} className="h-11 rounded-xl bg-raised px-3 text-[15px] outline-none [color-scheme:dark]">
        {list.map((p) => <option key={p.id} value={p.id}>{new Date(p.at).toLocaleDateString(DATE_LOCALE, { day: 'numeric', month: 'short', year: 'numeric' })}</option>)}
      </select>
    </label>
  )
  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-2">
        {pick(a, setA, 'Before')}
        {pick(b, setB, 'After')}
      </div>
      <div className="relative aspect-[3/4] w-full overflow-hidden rounded-2xl bg-raised">
        {typeof ub === 'string' && ub !== 'missing' && <img src={ub} alt="After" className="absolute inset-0 size-full object-cover" />}
        {typeof ua === 'string' && ua !== 'missing' && <img src={ua} alt="Before" className="absolute inset-0 size-full object-cover" style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }} />}
        <div className="pointer-events-none absolute inset-y-0 w-0.5 bg-ink shadow" style={{ left: `${pos}%` }} />
        <span className="absolute left-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-[11px]">Before</span>
        <span className="absolute right-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-[11px]">After</span>
      </div>
      <input type="range" min={0} max={100} value={pos} onChange={(e) => setPos(Number(e.target.value))} aria-label="Slide between before and after" className="w-full accent-[var(--color-accent)]" />
      <p className="text-center text-[13px] text-mute">{plural(days, 'day')} apart. Drag the slider to compare.</p>
    </div>
  )
}
