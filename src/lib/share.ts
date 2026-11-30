import type { Exercise } from './catalogue'
import type { Routine, RoutineItem } from './types'

// A shared plan travels inside the link itself (after the #), so nothing is uploaded anywhere
// and the friend's app reads it straight from the address.

export interface SharedPlan {
  v: 1
  routines: { name: string; items: RoutineItem[] }[]
  /** your own exercises used by these routines, so the friend gets them too */
  exercises: Exercise[]
}

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const unb64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))

async function pipe(bytes: Uint8Array, t: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(t as unknown as TransformStream<Uint8Array, Uint8Array>)
  return new Uint8Array(await new Response(out).arrayBuffer())
}

export function planFor(routines: Routine[], get: (id: string) => Exercise): SharedPlan {
  const ids = new Set(routines.flatMap((r) => r.items.flatMap((i) => [i.exerciseId, ...(i.backup ? [i.backup] : [])])))
  const exercises = [...ids].map(get).filter((e) => e.custom).map(({ id, name, muscle, equipment, bodyweight, secondary, pattern }) => ({ id, name, muscle, equipment, bodyweight, secondary, pattern }))
  return { v: 1, routines: routines.map((r) => ({ name: r.name, items: r.items })), exercises }
}

export async function encodePlan(plan: SharedPlan): Promise<string> {
  const raw = new TextEncoder().encode(JSON.stringify(plan))
  if (typeof CompressionStream !== 'undefined') {
    try {
      return 'z' + b64url(await pipe(raw, new CompressionStream('deflate-raw')))
    } catch {
      /* fall through */
    }
  }
  return 'j' + b64url(raw)
}

export async function decodePlan(code: string): Promise<SharedPlan> {
  const kind = code[0]
  const bytes = unb64url(code.slice(1))
  const raw = kind === 'z' ? await pipe(bytes, new DecompressionStream('deflate-raw')) : bytes
  const p = JSON.parse(new TextDecoder().decode(raw)) as SharedPlan
  if (p?.v !== 1 || !Array.isArray(p.routines)) throw new Error('bad plan')
  return p
}

export const shareUrl = (code: string) => `${location.origin}/share#${code}`

/** Opens the phone's share sheet, or copies the link where there isn't one. Returns what happened. */
export async function sendLink(url: string, title: string): Promise<'shared' | 'copied' | 'cancelled' | 'failed'> {
  if (navigator.share) {
    try {
      await navigator.share({ title, text: `${title}: a workout plan for gWEB`, url })
      return 'shared'
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') return 'cancelled'
    }
  }
  try {
    if (!navigator.clipboard) return 'failed'
    await navigator.clipboard.writeText(url)
    return 'copied'
  } catch {
    return 'failed'
  }
}
