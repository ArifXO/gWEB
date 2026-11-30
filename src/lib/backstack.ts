import { useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'

// The phone's back button (and swipe-back) should close what's on top first: a popup, or a
// "discard changes?" question, before it leaves the screen. Each of those pushes a "layer" entry
// into the browser history; pressing back pops it and we close that layer instead of the page.

interface Layer {
  id: number
  onBack: () => void
}

const stack: Layer[] = []
let nextId = 1
let ignore = 0

const current = () => (history.state as { layer?: number } | null)?.layer

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => {
    if (ignore > 0) {
      ignore--
      return
    }
    // Every layer above the entry we landed on was popped: close the top one.
    const top = stack[stack.length - 1]
    if (top && current() !== top.id) {
      stack.pop()
      top.onBack()
    }
  })
}

/** Leaves our own history entry quietly, without closing anything else. */
function popQuietly() {
  ignore++
  history.back()
}

/**
 * While `active`, phone back calls `onBack` instead of leaving the screen.
 * Turning it off (or unmounting) removes the history entry again.
 */
export function useBackLayer(active: boolean, onBack: () => void) {
  const cb = useRef(onBack)
  cb.current = onBack
  useEffect(() => {
    if (!active) return
    const layer: Layer = { id: nextId++, onBack: () => cb.current() }
    // Wait a tick, so React's dev double-mount doesn't push and pop an entry.
    let t: ReturnType<typeof setTimeout>
    const push = () => {
      // A quiet pop is still on its way: push after it lands, or it would take this entry with it.
      if (ignore > 0) return void (t = setTimeout(push, 30))
      stack.push(layer)
      history.pushState({ ...(history.state ?? {}), layer: layer.id }, '')
    }
    t = setTimeout(push, 0)
    return () => {
      clearTimeout(t)
      const i = stack.indexOf(layer)
      if (i < 0) return // already popped by the back button
      stack.splice(i, 1)
      if (current() === layer.id) popQuietly()
    }
  }, [active])
}

/**
 * Runs `fn` once any popup entries on top of this screen are gone from the history, so a
 * navigation made from inside a popup lands where it should and back doesn't revisit the popup.
 */
export function afterLayers(fn: () => void) {
  const n = stack.length
  if (!n) return fn()
  stack.length = 0 // their sheets close as the screen changes; nothing left to pop for them
  const done = () => {
    window.removeEventListener('popstate', done)
    // let the router see the pop first
    setTimeout(fn, 0)
  }
  window.addEventListener('popstate', done)
  history.go(-n)
}

/**
 * "Go back": to the screen you came from when there is one in this app, otherwise to
 * `fallback` (for links opened straight from outside). Works from inside a popup too.
 */
export function useGoBack(fallback: string) {
  const nav = useNavigate()
  return () =>
    afterLayers(() => {
      const idx = (history.state as { idx?: number } | null)?.idx ?? 0
      if (idx > 0) nav(-1)
      else nav(fallback, { replace: true })
    })
}

/** Navigates from inside a popup (or anywhere), without leaving the popup's entry behind. */
export function useLeaveTo() {
  const nav = useNavigate()
  return (to: string, opts?: { replace?: boolean }) => afterLayers(() => nav(to, opts))
}
