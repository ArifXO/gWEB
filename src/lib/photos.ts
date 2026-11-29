import { useEffect, useState } from 'react'
import { useStore } from './store'
import { supabase } from './supabase'
import { uid, type Photo } from './types'

// Progress photos. The small record (date, path) syncs like everything else; the picture is kept
// on this phone in IndexedDB and, with an account, in a private Supabase Storage bucket.

const BUCKET = 'photos'
const DB = 'gweb-photos'

function db(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1)
    r.onupgradeneeded = () => r.result.createObjectStore('blobs')
    r.onsuccess = () => res(r.result)
    r.onerror = () => rej(r.error)
  })
}
async function idb<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db()
  return new Promise((res, rej) => {
    const q = fn(d.transaction('blobs', mode).objectStore('blobs'))
    q.onsuccess = () => res(q.result)
    q.onerror = () => rej(q.error)
  })
}
const getBlob = (id: string) => idb<Blob | undefined>('readonly', (s) => s.get(id) as IDBRequest<Blob | undefined>).catch(() => undefined)
const putBlob = (id: string, b: Blob) => idb('readwrite', (s) => s.put(b, id)).catch(() => {})
const delBlob = (id: string) => idb('readwrite', (s) => s.delete(id)).catch(() => {})

/**
 * Shrinks a photo to at most 1280px and re-encodes it as JPEG. Drawing it onto a canvas also
 * drops everything hidden in the file, such as where it was taken.
 */
export async function shrink(file: Blob, max = 1280): Promise<Blob> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions)
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = Math.round(bmp.width * k)
  c.height = Math.round(bmp.height * k)
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
  bmp.close?.()
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Could not read that photo'))), 'image/jpeg', 0.82))
}

async function userId(): Promise<string | null> {
  if (!supabase) return null
  const { data } = await supabase.auth.getSession()
  return data.session?.user.id ?? null
}

async function upload(p: Photo, blob: Blob): Promise<boolean> {
  const user = await userId()
  if (!user || !supabase) return false
  const { error } = await supabase.storage.from(BUCKET).upload(p.path, blob, { contentType: 'image/jpeg', upsert: true })
  return !error
}

export async function addPhoto(file: File, at = Date.now()): Promise<void> {
  const blob = await shrink(file)
  const id = uid()
  const user = await userId()
  const p: Omit<Photo, 'updatedAt'> = { id, at, path: `${user ?? 'local'}/${id}.jpg` }
  await putBlob(id, blob)
  useStore.getState().savePhoto(p)
  if (await upload({ ...p, updatedAt: 0 }, blob)) useStore.getState().savePhoto({ ...p, up: true })
}

export async function removePhoto(p: Photo) {
  useStore.getState().deletePhoto(p.id)
  await delBlob(p.id)
  if (supabase && p.up) await supabase.storage.from(BUCKET).remove([p.path]).catch(() => {})
}

/** Uploads pictures that were taken offline or before the storage bucket existed. */
export async function retryUploads() {
  const user = await userId()
  if (!user) return
  for (const p of Object.values(useStore.getState().photos ?? {})) {
    if (p.deleted || p.up) continue
    const blob = await getBlob(p.id)
    if (!blob) continue
    const path = p.path.startsWith(`${user}/`) ? p.path : `${user}/${p.id}.jpg`
    if (await upload({ ...p, path }, blob)) useStore.getState().savePhoto({ ...p, path, up: true })
  }
}

/** An address for showing a photo: from this phone if it's here, otherwise fetched once and kept. */
export function usePhotoUrl(p: Photo | undefined): string | null | 'missing' {
  const [url, setUrl] = useState<string | null | 'missing'>(null)
  useEffect(() => {
    if (!p) return
    let gone = false
    let made: string | null = null
    ;(async () => {
      let blob = await getBlob(p.id)
      if (!blob && supabase && p.up) {
        const { data } = await supabase.storage.from(BUCKET).download(p.path)
        if (data) {
          blob = data
          await putBlob(p.id, data)
        }
      }
      if (gone) return
      if (!blob) return setUrl('missing')
      made = URL.createObjectURL(blob)
      setUrl(made)
    })()
    return () => {
      gone = true
      if (made) URL.revokeObjectURL(made)
    }
  }, [p?.id, p?.up, p?.path])
  return url
}
