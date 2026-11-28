import { useLayoutEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import type { Stroke } from '../../db/schema'
import { type Box, strokeBox } from './freehand'

export type Drag = { kind: 'move'; dx: number; dy: number } | { kind: 'scale'; k: number }
export type PointerHandlers = Record<'onPointerDown' | 'onPointerMove' | 'onPointerUp' | 'onPointerCancel', (e: RPointerEvent<HTMLElement>) => void>

/** Sotto queste soglie è un tocco senza movimento: non si cambia niente. */
const MIN_MOVE_PX = 3
const MIN_SCALE_STEP = 0.02
const MIN_K = 0.2
const MAX_K = 5

interface Gesture {
  id: number
  el: HTMLElement
  kind: Drag['kind']
  x0: number
  y0: number
  /** Dimensione a schermo della pagina. */
  rect: DOMRect
  box: Box
  /** Spostamento ammesso [min, max], come in `moveStrokes`. */
  dx: [number, number]
  dy: [number, number]
}

const clamp = (n: number, [lo, hi]: [number, number]) => Math.min(hi, Math.max(lo, n))

/** Limiti sul riquadro dei punti (senza spessore); lo 0 è sempre ammesso. Così al rilascio non c'è un salto. */
function moveLimits(strokes: Stroke[]): Pick<Gesture, 'dx' | 'dy'> {
  const boxes = strokes.map(strokeBox)
  const range = (lo: 0 | 1, hi: 2 | 3): [number, number] => [
    Math.min(0, -Math.min(...boxes.map((b) => b[lo]))),
    Math.max(0, 1 - Math.max(...boxes.map((b) => b[hi]))),
  ]
  return { dx: range(0, 2), dy: range(1, 3) }
}

/** Spostamento (normalizzato) o fattore di scala del gesto, alla posizione dell'evento. */
function dragAt(g: Gesture, e: RPointerEvent): Drag {
  const px = e.clientX - g.x0
  const py = e.clientY - g.y0
  if (g.kind === 'move') return { kind: 'move', dx: clamp(px / g.rect.width, g.dx), dy: clamp(py / g.rect.height, g.dy) }
  const [x0, y0, x1, y1] = g.box
  const w = x1 - x0
  const h = y1 - y0
  // Origine in alto a sinistra; un lato di meno di 1 px (tratto dritto) non conta.
  const ratios = [
    [w * g.rect.width, px],
    [h * g.rect.height, py],
  ].filter(([side]) => side >= 1).map(([side, d]) => (side + d) / side)
  const k = ratios.length ? ratios.reduce((a, b) => a + b, 0) / ratios.length : 1
  // La selezione ingrandita resta dentro la pagina.
  const kMax = Math.min(MAX_K, ...(w > 0 ? [(1 - x0) / w] : []), ...(h > 0 ? [(1 - y0) / h] : []))
  return { kind: 'scale', k: Math.min(kMax, Math.max(MIN_K, k)) }
}

const own = (e: RPointerEvent) => {
  e.preventDefault()
  e.stopPropagation()
}

/** Gesti sul riquadro (sposta) e sulla maniglia (ridimensiona) della selezione del lazo. */
export function useSelectionDrag(box: Box, strokes: Stroke[], onCommit: (d: Drag) => void): { drag: Drag | null; boxHandlers: PointerHandlers; handleHandlers: PointerHandlers } {
  const [drag, setDrag] = useState<Drag | null>(null)
  const gesture = useRef<Gesture | null>(null)

  // Riquadro sparito a metà gesto (es. «Annulla» con un altro dito): il rilascio non arriverà più.
  useLayoutEffect(() => {
    if (gesture.current && !gesture.current.el.isConnected) {
      gesture.current = null
      setDrag(null)
    }
  }, [box])

  const handlers = (kind: Drag['kind']): PointerHandlers => {
    const mine = (e: RPointerEvent) => gesture.current?.id === e.pointerId
    const finish = () => {
      gesture.current = null
      setDrag(null)
    }
    return {
      onPointerDown: (e) => {
        own(e)
        // Un secondo dito non ruba il gesto in corso.
        if (gesture.current?.el.isConnected) return
        const el = e.currentTarget
        try {
          el.setPointerCapture(e.pointerId)
        } catch {
          // puntatore già rilasciato: si procede senza cattura
        }
        const rect = (el.closest('.ink-sel-layer') as HTMLElement).getBoundingClientRect()
        gesture.current = { id: e.pointerId, el, kind, x0: e.clientX, y0: e.clientY, rect, box, ...moveLimits(strokes) }
      },
      onPointerMove: (e) => {
        own(e)
        if (mine(e)) setDrag(dragAt(gesture.current!, e))
      },
      onPointerUp: (e) => {
        own(e)
        if (!mine(e)) return
        const g = gesture.current!
        const d = dragAt(g, e)
        finish()
        const still = d.kind === 'move' ? Math.hypot(e.clientX - g.x0, e.clientY - g.y0) < MIN_MOVE_PX : Math.abs(d.k - 1) < MIN_SCALE_STEP
        if (!still) onCommit(d)
      },
      onPointerCancel: (e) => {
        own(e)
        if (mine(e)) finish()
      },
    }
  }

  return { drag, boxHandlers: handlers('move'), handleHandlers: handlers('scale') }
}
