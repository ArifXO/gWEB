import { useEffect, useRef, useState, type ReactNode } from 'react'
import { IChevronLeft, IMinus, IPlus, IX } from './icons'
import { useBackLayer, useGoBack } from '../lib/backstack'

export function Header({ title, back, right, sub, onBack }: { title: ReactNode; back?: boolean | string; right?: ReactNode; sub?: ReactNode; onBack?: () => void }) {
  const goBack = useGoBack(typeof back === 'string' ? back : '/')
  return (
    <header className="pt-safe sticky top-0 z-20 bg-bg/95 backdrop-blur">
      <div className="flex min-h-14 items-center gap-2 px-4 pt-2">
        {back && (
          <button aria-label="Back" onClick={onBack ?? goBack} className="-ml-2 grid size-10 place-items-center rounded-full text-mute active:bg-raised">
            <IChevronLeft />
          </button>
        )}
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[22px] font-semibold tracking-tight">{title}</h1>
          {sub && <div className="text-[13px] text-mute">{sub}</div>}
        </div>
        {right}
      </div>
    </header>
  )
}

export function Card({ children, className = '', ...p }: { children: ReactNode; className?: string } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={`rounded-2xl border border-line/60 bg-surface ${className}`} {...p}>
      {children}
    </div>
  )
}

type BtnKind = 'primary' | 'secondary' | 'ghost' | 'danger'
export function Button({ kind = 'secondary', className = '', children, ...p }: { kind?: BtnKind } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const k = {
    primary: 'bg-accent text-accent-ink font-semibold active:brightness-90',
    secondary: 'bg-raised text-ink active:bg-line',
    ghost: 'text-mute active:bg-raised',
    danger: 'bg-raised text-[#ff6b6b] active:bg-line',
  }[kind]
  return (
    <button className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 text-[15px] transition disabled:opacity-40 ${k} ${className}`} {...p}>
      {children}
    </button>
  )
}

/** Keeps something mounted for `ms` after it closes, so it can animate out. */
function usePresence(open: boolean, ms: number) {
  const [mounted, setMounted] = useState(open)
  useEffect(() => {
    if (open) {
      setMounted(true)
      return
    }
    const t = setTimeout(() => setMounted(false), ms)
    return () => clearTimeout(t)
  }, [open, ms])
  return { mounted: open || mounted, closing: !open && mounted }
}

/** A bottom sheet: rises in, drops away when closed, and can be dragged down to dismiss. */
export function Sheet({ open, onClose, title, children, full }: { open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode; full?: boolean }) {
  const { mounted, closing } = usePresence(open, 220)
  const panel = useRef<HTMLDivElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const drag = useRef<{ y0: number; dy: number; t0: number; on: boolean } | null>(null)
  // Children stay as they were while the sheet animates out, so it doesn't empty itself on the way down.
  const last = useRef(children)
  const lastTitle = useRef(title)
  // Phone back closes the sheet, not the screen under it.
  useBackLayer(open, onClose)
  if (open) {
    last.current = children
    lastTitle.current = title
  }

  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', k)
      document.body.style.overflow = ''
    }
  }, [open, onClose])

  if (!mounted) return null

  const el = () => panel.current!
  const onDown = (e: React.PointerEvent) => {
    if (closing || e.button > 0) return
    // From inside the scrolling body, only start a drag when it's scrolled to the top.
    if (body.current?.contains(e.target as Node) && body.current.scrollTop > 0) return
    if ((e.target as HTMLElement).closest('input, textarea, select')) return
    drag.current = { y0: e.clientY, dy: 0, t0: performance.now(), on: false }
  }
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d) return
    const dy = e.clientY - d.y0
    if (!d.on) {
      if (dy < 8) {
        if (dy < -4) drag.current = null
        return
      }
      d.on = true
      el().setPointerCapture(e.pointerId)
      el().classList.add('dragging')
      el().classList.remove('settle')
    }
    d.dy = Math.max(0, dy)
    el().style.transform = `translateY(${d.dy}px)`
  }
  const onUp = () => {
    const d = drag.current
    drag.current = null
    if (!d?.on) return
    const v = d.dy / Math.max(1, performance.now() - d.t0)
    el().classList.remove('dragging')
    if (d.dy > el().offsetHeight * 0.28 || v > 0.6) {
      el().style.setProperty('--drag', `${d.dy}px`)
      onClose()
    } else {
      el().classList.add('settle')
      el().style.transform = ''
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center" role="dialog" aria-modal="true" style={closing ? { pointerEvents: 'none' } : undefined}>
      <div className={`sheet-scrim absolute inset-0 bg-black/60 ${closing ? 'closing' : ''}`} onClick={onClose} />
      <div
        ref={panel}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        className={`sheet-panel pb-safe relative flex w-full max-w-[520px] flex-col rounded-t-3xl border-t border-line bg-surface shadow-[0_-12px_40px_rgba(0,0,0,.45)] ${full ? 'h-[92dvh]' : 'max-h-[88dvh]'} ${closing ? 'closing' : ''}`}
      >
        <div className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-line" aria-hidden />
        <div className="flex items-center gap-2 px-5 pt-2 pb-2">
          <div className="flex-1 text-[17px] font-semibold">{lastTitle.current}</div>
          <button aria-label="Close" onClick={onClose} className="-mr-2 grid size-10 place-items-center rounded-full text-mute active:bg-raised">
            <IX />
          </button>
        </div>
        <div ref={body} className="sheet-body min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5">{last.current}</div>
      </div>
    </div>
  )
}

/**
 * A number you can type into or nudge with − / +. Keeps a text draft while typing so "62." isn't lost.
 */
export function NumberField({ value, onChange, step, min = 0, label, dim, compact, tight }: { value: number; onChange: (v: number) => void; step: number; min?: number; label: string; dim?: boolean; compact?: boolean; tight?: boolean }) {
  const [draft, setDraft] = useState<string | null>(null)
  const ref = useRef<HTMLInputElement>(null)
  const shown = draft ?? (value ? fmt(value) : '')
  const nudge = (d: number) => {
    setDraft(null)
    onChange(Math.max(min, round(value + d)))
    // A small bump in the direction of the change, restarted on every tap.
    const i = ref.current
    if (i) {
      i.style.setProperty('--bump', d > 0 ? '-3px' : '3px')
      i.classList.remove('bump')
      void i.offsetWidth
      i.classList.add('bump')
    }
  }
  const btn = tight ? 'w-6 tight-step' : compact ? 'w-8' : 'w-9'
  return (
    <div className={`flex h-12 items-stretch overflow-hidden rounded-xl bg-raised ${dim ? 'opacity-60' : ''}`}>
      <button type="button" aria-label={`Less ${label}`} className={`${btn} grid shrink-0 place-items-center text-mute active:bg-line`} onClick={() => nudge(-step)}>
        <IMinus size={16} />
      </button>
      <input
        ref={ref}
        aria-label={label}
        inputMode="decimal"
        enterKeyHint="done"
        className="num w-full min-w-0 bg-transparent text-center text-[17px] font-semibold outline-none placeholder:text-faint"
        placeholder="0"
        value={shown}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => {
          const t = e.target.value.replace(',', '.').replace(/[^0-9.]/g, '')
          setDraft(t)
          const n = parseFloat(t)
          onChange(Number.isFinite(n) ? n : 0)
        }}
        onBlur={() => setDraft(null)}
        onKeyDown={(e) => e.key === 'Enter' && ref.current?.blur()}
      />
      <button type="button" aria-label={`More ${label}`} className={`${btn} grid shrink-0 place-items-center text-mute active:bg-line`} onClick={() => nudge(step)}>
        <IPlus size={16} />
      </button>
    </div>
  )
}

const round = (n: number) => Math.round(n * 100) / 100
const fmt = (n: number) => String(round(n))

export function Chip({ active, children, ...p }: { active?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      aria-pressed={active}
      className={`h-9 shrink-0 rounded-full border px-3.5 text-[14px] transition ${active ? 'border-ink bg-ink text-bg' : 'border-line text-mute active:bg-raised'}`}
      {...p}
    >
      {children}
    </button>
  )
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="px-6 py-14 text-center">
      <div className="text-[17px] font-medium">{title}</div>
      {children && <div className="mt-1.5 text-[15px] text-mute">{children}</div>}
    </div>
  )
}

/** A short message at the bottom of the screen, e.g. "Saved". Pass an action for an Undo-style button. */
export function useToast() {
  const [t, setT] = useState<{ msg: string; action?: { label: string; run: () => void }; n: number } | null>(null)
  useEffect(() => {
    if (!t) return
    const h = setTimeout(() => setT(null), t.action ? 5000 : 2200)
    return () => clearTimeout(h)
  }, [t])
  const show = (msg: string | null, action?: { label: string; run: () => void }) => setT(msg ? { msg, action, n: Date.now() } : null)
  const node = t ? (
    <div key={t.n} className="pointer-events-none fixed inset-x-0 bottom-24 z-[60] flex justify-center px-4">
      <div className="pop-in pointer-events-auto flex items-center gap-3 rounded-full border border-line bg-raised py-2 pl-4 pr-2 text-[14px] shadow-lg">
        <span className={t.action ? '' : 'pr-2'}>{t.msg}</span>
        {t.action && (
          <button className="h-8 rounded-full px-3 font-semibold text-accent active:bg-line" onClick={() => (t.action!.run(), setT(null))}>
            {t.action.label}
          </button>
        )}
      </div>
    </div>
  ) : null
  return [node, show] as const
}

/** "Discard your changes?" asked before leaving something half-edited. */
export function DiscardSheet({ open, onKeep, onDiscard, what = 'changes' }: { open: boolean; onKeep: () => void; onDiscard: () => void; what?: string }) {
  return (
    <Sheet open={open} onClose={onKeep} title={`Discard your ${what}?`}>
      <p className="text-[15px] text-mute">You haven't saved them yet.</p>
      <div className="mt-5 flex gap-2">
        <Button className="flex-1" onClick={onKeep}>Keep editing</Button>
        <Button kind="danger" className="flex-1" onClick={onDiscard}>Discard</Button>
      </div>
    </Sheet>
  )
}
