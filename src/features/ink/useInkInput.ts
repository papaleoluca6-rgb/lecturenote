import { useRef, type MouseEvent as RMouseEvent, type PointerEvent as RPointerEvent, type RefObject } from 'react'
import type { Id, InkPage, Sec, Stroke } from '../../db/schema'
import type { InkTarget } from './data'
import { hideCursor, showCursor } from './inkCursor'
import type { textLines } from './snap'
import { getTool, setTool } from './toolStore'
import { useEraseGesture } from './useEraseGesture'
import { useLassoGesture } from './useLassoGesture'
import { usePenGesture } from './usePenGesture'
import { eraserRadius, screenScale } from './zoomScale'

/** Dopo l'ultimo segnale della penna (anche in hover) il palmo resta ignorato per questo tempo. */
const PALM_MS = 800
const r5 = (n: number) => Math.round(Math.min(1, Math.max(0, n)) * 100000) / 100000

type Ev = RPointerEvent<SVGSVGElement>
type Pt = Stroke['points'][number]


/** Elementi SVG aggiornati direttamente (senza render di React): tratto in corso, cursore della penna, contorno del lazo. */
export interface InkRefs {
  live: RefObject<SVGPathElement | null>
  cursor: RefObject<SVGCircleElement | null>
  lasso: RefObject<SVGPathElement | null>
}

/**
 * Tasto laterale della S Pen tenuto premuto (o tasto gomma): finché è premuto la penna cancella, rilasciato si torna a
 * scrivere. Chrome su Android può mandare la penna col tasto come «mouse col tasto destro»: vale anche quello, ma solo
 * dove si è già vista una penna (sul PC il tasto destro del mouse resta ignorato). Codici non verificati su ogni tablet.
 */
const sideButton = (e: Ev) =>
  (e.pointerType === 'pen' || (e.pointerType === 'mouse' && getTool().penSeen)) && ((e.buttons & (2 | 32)) !== 0 || e.button === 2 || e.button === 5)

/**
 * Input della penna con palm rejection: ogni gesto passa a penna, gomma o lazo. Gli eventi usati qui vengono marcati
 * con preventDefault(): il viewer delle slide li ignora per zoom e scorrimento (convenzione DOM, nessun import tra feature).
 */
export function useInkInput(lessonId: Id, target: InkTarget, page: InkPage | undefined, vbH: number, now: () => Sec, refs: InkRefs, lines: ReturnType<typeof textLines> = [], onSelect: (keys: string[]) => void) {
  const pen = usePenGesture(lessonId, target, page, vbH, now, refs.live, lines)
  const eraser = useEraseGesture(lessonId, page, vbH)
  const lasso = useLassoGesture(page, vbH, refs.lasso, onSelect)
  const drawing = useRef<number | null>(null)
  /** Gesto in corso: uno solo alla volta. */
  const mode = useRef<'pen' | 'erase' | 'lasso' | null>(null)
  /** Zoom a schermo misurato all'inizio del gesto. */
  const scale = useRef(1)
  const lastPen = useRef(-Infinity)

  const isPalm = (e: Ev) => e.pointerType === 'touch' && (drawing.current !== null || performance.now() - lastPen.current < PALM_MS)
  const canDraw = (e: Ev) =>
    e.pointerType === 'pen' || (e.pointerType === 'mouse' && e.button === 0) || sideButton(e) || (e.pointerType === 'touch' && getTool().fingerDraws && !isPalm(e))
  const penSignal = (e: Ev) => {
    if (e.pointerType !== 'pen') return
    lastPen.current = performance.now()
    if (!getTool().penSeen) setTool({ penSeen: true, fingerDraws: false })
  }
  const toPoint = (ev: PointerEvent, r: DOMRect): Pt => [
    r5((ev.clientX - r.left) / r.width),
    r5((ev.clientY - r.top) / r.height),
    ev.pointerType === 'pen' ? Math.round((ev.pressure || 0.5) * 100) / 100 : 0.5,
  ]
  /** Punti dell'evento (`pts`) e punti previsti dal browser (`predicted`: solo disegnati, mai salvati). */
  const pointsOf = (e: Ev): { pts: Pt[]; predicted: Pt[] } => {
    const r = e.currentTarget.getBoundingClientRect()
    const evs = e.nativeEvent.getCoalescedEvents?.() ?? []
    const predicted = (e.nativeEvent.getPredictedEvents?.() ?? []).map((ev) => toPoint(ev, r))
    return { pts: (evs.length ? evs : [e.nativeEvent]).map((ev) => toPoint(ev, r)), predicted }
  }
  /** Con la S Pen il cerchio della gomma segue l'ultimo punto. */
  const eraserCursor = (e: Ev, pts: Pt[]) => {
    const [x, y] = pts[pts.length - 1]
    if (e.pointerType === 'pen') showCursor(refs.cursor.current, x, y, vbH, true, scale.current)
  }

  const onPointerDown = (e: Ev) => {
    penSignal(e)
    if (drawing.current !== null || !canDraw(e)) {
      if (isPalm(e)) e.preventDefault()
      return
    }
    e.preventDefault()
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // puntatore già rilasciato: si disegna senza cattura
    }
    drawing.current = e.pointerId
    scale.current = screenScale(e.currentTarget)
    const at = { x: e.clientX, y: e.clientY }
    const t = getTool()
    const { pts } = pointsOf(e)
    const side = sideButton(e)
    if (side || t.tool === 'eraser') {
      mode.current = 'erase'
      eraserCursor(e, pts)
      // Il tasto della S Pen cancella sempre solo dove passa.
      eraser.start(pts, side ? 'partial' : t.eraserMode, eraserRadius(scale.current))
    } else if (t.tool === 'lasso') {
      mode.current = 'lasso'
      hideCursor(refs.cursor.current)
      onSelect([])
      lasso.start(pts)
    } else {
      mode.current = 'pen'
      hideCursor(refs.cursor.current)
      pen.start(pts, at, scale.current)
    }
  }

  const onPointerMove = (e: Ev) => {
    penSignal(e)
    if (e.pointerId !== drawing.current) {
      if (isPalm(e)) e.preventDefault()
      // Penna sospesa sopra il foglio: il cursore mostra dove scriverà.
      if (e.pointerType === 'pen' && drawing.current === null) {
        const r = e.currentTarget.getBoundingClientRect()
        const [x, y] = toPoint(e.nativeEvent, r)
        const side = sideButton(e)
        // Il lazo non ha punta da mostrare: resta solo il cerchio della gomma col tasto premuto.
        if (getTool().tool === 'lasso' && !side) hideCursor(refs.cursor.current)
        else showCursor(refs.cursor.current, x, y, vbH, side, screenScale(e.currentTarget))
      }
      return
    }
    e.preventDefault()
    const { pts, predicted } = pointsOf(e)
    if (mode.current === 'pen' && sideButton(e)) {
      // Tasto premuto mentre si scrive: il tratto iniziato si butta e da qui si cancella fino al sollevamento.
      pen.cancel()
      mode.current = 'erase'
      eraserCursor(e, pts)
      eraser.start(pts, 'partial', eraserRadius(scale.current))
      return
    }
    if (mode.current === 'erase') {
      eraserCursor(e, pts)
      eraser.move(pts)
    } else if (mode.current === 'lasso') lasso.move(pts)
    else if (mode.current === 'pen') pen.move(pts, predicted, { x: e.clientX, y: e.clientY })
  }

  const onPointerUp = (e: Ev) => {
    penSignal(e)
    if (e.pointerId !== drawing.current) {
      if (isPalm(e)) e.preventDefault()
      return
    }
    e.preventDefault()
    drawing.current = null
    const gesture = mode.current
    mode.current = null
    if (gesture === 'pen') pen.end()
    else if (gesture === 'erase') eraser.end()
    else if (gesture === 'lasso') lasso.end()
  }

  const onPointerLeave = () => hideCursor(refs.cursor.current)
  const onContextMenu = (e: RMouseEvent) => e.preventDefault()


  return { pending: pen.pending, cut: eraser.cut, hidden: eraser.hidden, handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp, onPointerLeave, onContextMenu } }
}
