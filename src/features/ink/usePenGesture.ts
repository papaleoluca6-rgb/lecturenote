import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { newId, type Id, type InkPage, type Sec, type Stroke } from '../../db/schema'
import { addStroke, removeStrokes, type InkTarget } from './data'
import { strokePath } from './freehand'
import { HoldStill } from './holdStill'
import { scribbleTargets } from './scribble'
import { recognizeShape } from './shapes'
import { snapHighlight, type textLines } from './snap'
import { strokeKey } from './strokeKey'
import { getTool, inkSaved, pushOp, tokenColor } from './toolStore'
import { scaledSize } from './zoomScale'

type Pt = Stroke['points'][number]
/** clientX/clientY dell'ultimo evento. */
export interface ScreenPt { x: number; y: number }

/**
 * Gesto di penna ed evidenziatore: tratto in corso, forme a penna ferma, scarabocchio che cancella, salvataggio.
 * Il tratto in corso non passa dallo stato di React: si aggiorna il `d` del path una volta per frame.
 */
export function usePenGesture(lessonId: Id, target: InkTarget, page: InkPage | undefined, vbH: number, now: () => Sec, live: RefObject<SVGPathElement | null>, lines: ReturnType<typeof textLines>) {
  const [pending, setPending] = useState<Stroke[]>([])
  // Tratti ormai nel database: non vanno più disegnati come «pending». Scrivendo veloce, il tratto successivo
  // può essere ancora in salvataggio: resta visibile finché non arriva anche lui.
  const saved = useMemo(() => new Set((page?.strokes ?? []).map(strokeKey)), [page])
  const shownPending = useMemo(() => pending.filter((s) => !saved.has(strokeKey(s))), [pending, saved])
  // Appena un tratto arriva nel database esce dai «pending»: se poi «Annulla» o la gomma lo tolgono,
  // non deve ricomparire da qui.
  const [prunedFor, setPrunedFor] = useState(page)
  if (page !== prunedFor) {
    setPrunedFor(page)
    if (pending.some((s) => saved.has(strokeKey(s)))) setPending(pending.filter((s) => !saved.has(strokeKey(s))))
  }
  const stroke = useRef<Stroke | null>(null)
  /** Punti previsti dal browser: solo disegnati, mai salvati. */
  const predicted = useRef<Pt[]>([])
  const frame = useRef(0)
  const hold = useRef<HoldStill | null>(null)
  /** Il tratto in corso è diventato una forma: i movimenti successivi si ignorano. */
  const shaped = useRef(false)

  useEffect(
    () => () => {
      cancelAnimationFrame(frame.current)
      hold.current?.stop()
    },
    [],
  )
  // Il tratto appena finito è ora tra i «pending»: si svuota il path dal vivo prima del paint, niente sfarfallio.
  useLayoutEffect(() => {
    if (!stroke.current) live.current?.setAttribute('d', '')
  }, [pending, live])

  const paint = (done: boolean) => {
    const s = stroke.current
    const el = live.current
    if (!s || !el) return
    const pts = !done && predicted.current.length ? [...s.points, ...predicted.current] : s.points
    el.setAttribute('d', strokePath({ ...s, points: pts }, vbH, done))
  }
  const schedule = () => {
    // La forma è già disegnata finita: un frame la ridisegnerebbe come tratto in corso.
    if (!frame.current && !shaped.current)
      frame.current = requestAnimationFrame(() => {
        frame.current = 0
        paint(false)
      })
  }

  const onHold = () => {
    const s = stroke.current
    if (!s || shaped.current) return
    const shape = recognizeShape(s.points, vbH)
    if (!shape) return
    s.points = shape
    shaped.current = true
    predicted.current = []
    cancelAnimationFrame(frame.current)
    frame.current = 0
    paint(true)
    try {
      navigator.vibrate?.(15)
    } catch {
      // vibrazione non disponibile: la forma si vede comunque
    }
  }

  const start = (pts: Pt[], at: ScreenPt, scale: number) => {
    const t = getTool()
    const hl = t.tool === 'highlighter'
    const s: Stroke = { points: pts, color: tokenColor(t.color), size: scaledSize(t.size, scale), tool: hl ? 'highlighter' : 'pen', ts: Math.round(now() * 100) / 100 }
    stroke.current = s
    shaped.current = false
    predicted.current = []
    const el = live.current
    el?.setAttribute('fill', s.color)
    el?.setAttribute('opacity', hl ? '0.4' : '1')
    hold.current?.stop()
    hold.current = hl ? null : new HoldStill(onHold)
    hold.current?.feed(at.x, at.y)
    schedule()
  }

  const move = (pts: Pt[], next: Pt[], at: ScreenPt) => {
    if (!stroke.current || shaped.current) return
    stroke.current.points.push(...pts)
    predicted.current = next
    hold.current?.feed(at.x, at.y)
    schedule()
  }

  const end = () => {
    hold.current?.stop()
    cancelAnimationFrame(frame.current)
    frame.current = 0
    predicted.current = []
    paint(true)
    const s = stroke.current
    stroke.current = null
    if (!s) return
    if (s.tool === 'pen' && !shaped.current && page) {
      const keys = scribbleTargets(s, page.strokes, vbH)
      if (keys.length) {
        // Lo scarabocchio non si salva: cancella quello che ha sotto.
        const pageId = page.id
        live.current?.setAttribute('d', '')
        removeStrokes(pageId, new Set(keys))
          .then((removed) => {
            if (removed.length) pushOp({ lessonId, pageId, kind: 'erase', strokes: removed })
            inkSaved()
          })
          .catch((err: unknown) => inkSaved(err))
        return
      }
    }
    // Evidenziatore: la traccia a mano diventa una fascia esatta sulle parole (o almeno dritta).
    // Ogni tratto ha un id suo: due fasce uguali (stessa parola evidenziata due volte) restano distinte.
    const add: Stroke[] = ((s.tool === 'highlighter' && snapHighlight(s, lines, vbH)) || [s]).map((x) => ({ ...x, id: newId() }))
    setPending((p) => [...p, ...add])
    addStroke(lessonId, target, add)
      .then((pageId) => {
        pushOp({ lessonId, pageId, kind: 'add', strokes: add })
        inkSaved()
      })
      .catch((err: unknown) => {
        // Non salvato: il tratto sparisce subito invece di sembrare salvato e mancare alla riapertura.
        setPending((p) => p.filter((x) => !add.includes(x)))
        inkSaved(err)
      })
  }

  /** Tratto in corso buttato senza salvarlo (es. tasto della S Pen premuto a metà: si passa alla gomma). */
  const cancel = () => {
    hold.current?.stop()
    cancelAnimationFrame(frame.current)
    frame.current = 0
    predicted.current = []
    stroke.current = null
    live.current?.setAttribute('d', '')
  }

  return { pending: shownPending, start, move, end, cancel }
}
