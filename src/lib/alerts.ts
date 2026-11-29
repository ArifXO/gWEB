import { useRest } from './rest'
import { useStore } from './store'

// What happens when a rest ends: a buzz, a short tone, a flash of the screen, and (when the app
// is in the background and you allowed it) a notification.

let ctx: AudioContext | null = null

/** Browsers only allow sound after a tap, so this is called from the tap that starts a rest. */
export function unlockAudio() {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AC) return
    ctx ??= new AC()
    if (ctx.state === 'suspended') void ctx.resume()
  } catch {
    /* no sound then */
  }
}

export function beep() {
  if (!ctx) return
  const t0 = ctx.currentTime + 0.02
  for (const [i, f] of [880, 880, 1320].entries()) {
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.type = 'sine'
    o.frequency.value = f
    const t = t0 + i * 0.22
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(0.25, t + 0.015)
    g.gain.exponentialRampToValueAtTime(0.001, t + (i === 2 ? 0.4 : 0.16))
    o.connect(g).connect(ctx.destination)
    o.start(t)
    o.stop(t + 0.45)
  }
}

export function flash() {
  const el = document.createElement('div')
  el.className = 'rest-flash'
  el.setAttribute('aria-hidden', 'true')
  document.body.appendChild(el)
  setTimeout(() => el.remove(), 1500)
}

export const notifySupported = () => typeof Notification !== 'undefined' && 'serviceWorker' in navigator

export async function askNotify(): Promise<boolean> {
  if (!notifySupported()) return false
  if (Notification.permission === 'granted') return true
  if (Notification.permission === 'denied') return false
  return (await Notification.requestPermission()) === 'granted'
}

/** Everything that should happen the moment a rest runs out. */
export function restOver() {
  const s = useStore.getState().settings
  navigator.vibrate?.([200, 100, 200])
  if (s.restSound !== false) beep()
  if (s.restFlash !== false && document.visibilityState === 'visible') flash()
}

let timer: ReturnType<typeof setTimeout> | undefined

/** Keeps a background notification lined up with the rest timer. */
export function watchRestForNotifications() {
  const plan = (end: number | null) => {
    clearTimeout(timer)
    if (!end || !useStore.getState().settings.restNotify || !notifySupported() || Notification.permission !== 'granted') return
    timer = setTimeout(() => {
      if (document.visibilityState === 'visible') return
      navigator.serviceWorker.ready
        .then((r) => r.showNotification('Rest is over', { body: 'Time for your next set.', tag: 'rest', icon: '/icon-192.png', badge: '/icon-192.png' }))
        .catch(() => {})
    }, Math.max(0, end - Date.now()))
  }
  plan(useRest.getState().end)
  return useRest.subscribe((s, p) => s.end !== p.end && plan(s.end))
}
