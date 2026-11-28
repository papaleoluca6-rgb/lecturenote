import { useMemo, useRef, useState } from 'react'
import { newId, type Id, type InkPage, type Stroke } from '../../db/schema'
import { removeStrokes, replaceStrokes } from './data'
import { cutStroke } from './eraseSplit'
import { hitsStroke, nearBox, strokeBox } from './freehand'
import { strokeKey } from './strokeKey'
import { inkSaved, pushOp, type EraserMode } from './toolStore'

type Pt = Stroke['points'][number]
type XY = [number, number]

/** Gesto della gomma: a tratto intero o solo dove passa (i tratti toccati vengono tagliati in pezzi). */
export function useEraseGesture(lessonId: Id, page: InkPage | undefined, vbH: number) {
  /** Tratti toccati dalla gomma (per contenuto, non per posizione), nascosti finché il database non li toglie. */
  const [hidden, setHidden] = useState<Set<string>>(() => new Set())
  /** Pezzi rimasti dai tagli, da disegnare finché il database non li ha. */
  const [cut, setCut] = useState<Stroke[]>([])
  const saved = useMemo(() => new Set((page?.strokes ?? []).map(strokeKey)), [page])
  /** Riquadro di ogni tratto salvato (stesso ordine di page.strokes): la gomma salta subito quelli lontani. */
  const boxes = useMemo(() => (page?.strokes ?? []).map(strokeBox), [page])
  const [prunedFor, setPrunedFor] = useState(page)
  if (page !== prunedFor) {
    setPrunedFor(page)
    if (cut.some((s) => saved.has(strokeKey(s)))) setCut(cut.filter((s) => !saved.has(strokeKey(s))))
    // Tratti ormai tolti dal database: non serve più nasconderli (e se «Annulla» li rimette, devono vedersi).
    if ([...hidden].some((k) => !saved.has(k))) setHidden(new Set([...hidden].filter((k) => saved.has(k))))
  }
  // Ref: gli eventi arrivano prima del nuovo render.
  const mode = useRef<EraserMode>('partial')
  const radius = useRef(0)
  const lastErase = useRef<XY | null>(null)
  /** Parziale: originali toccati nel gesto (per chiave) e pezzi attuali (per id). */
  const touched = useRef(new Map<string, Stroke>())
  const pieces = useRef(new Map<string, Stroke>())
  /** Parziale: id di tutti i pezzi nati nel gesto, anche quelli poi ritagliati. */
  const born = useRef(new Set<string | undefined>())
  /** Tratto intero: chiavi dei tratti cancellati nel gesto. */
  const erased = useRef(new Set<string>())

  // Contenitori nuovi, non svuotati: il salvataggio in corso tiene ancora quelli di prima.
  const reset = () => {
    touched.current = new Map()
    pieces.current = new Map()
    born.current = new Set()
    erased.current = new Set()
  }
  const hide = (keys: Iterable<string>) => setHidden((h) => new Set([...h, ...keys]))
  const unhide = (keys: Set<string>) => setHidden((h) => new Set([...h].filter((k) => !keys.has(k))))

  const eraseWhole = (strokes: Stroke[], segs: [XY, XY][]) => {
    const r = radius.current
    const add = strokes.flatMap((s, i) => {
      const k = strokeKey(s)
      // Prima il riquadro del tratto (economico), poi i singoli punti solo per i tratti vicini.
      const hit = ([a, b]: [XY, XY]) => nearBox(boxes[i], s, a, b, vbH, r) && hitsStroke(s, a, b, vbH, r)
      return !erased.current.has(k) && segs.some(hit) ? [k] : []
    })
    if (!add.length) return
    add.forEach((k) => erased.current.add(k))
    hide(add)
  }

  const erasePartial = (strokes: Stroke[], segs: [XY, XY][]) => {
    const r = radius.current
    let changed = false
    const keep = (parts: Stroke[]) => {
      for (const part of parts) {
        const id = newId()
        pieces.current.set(id, { ...part, id })
        born.current.add(id)
      }
      changed = true
    }
    for (const [a, b] of segs) {
      // Prima i pezzi già tagliati, poi gli originali: i pezzi appena nati non ripassano sullo stesso segmento.
      for (const [id, s] of [...pieces.current]) {
        const parts = cutStroke(s, a, b, vbH, r)
        if (!parts) continue
        pieces.current.delete(id)
        keep(parts)
      }
      strokes.forEach((s, i) => {
        const k = strokeKey(s)
        // Già nascosto: è di un gesto precedente ancora in salvataggio.
        if (touched.current.has(k) || hidden.has(k) || !nearBox(boxes[i], s, a, b, vbH, r)) return
        const parts = cutStroke(s, a, b, vbH, r)
        if (!parts) return
        touched.current.set(k, s)
        keep(parts)
      })
    }
    if (!changed) return
    hide(touched.current.keys())
    // Unito per id: i pezzi di un gesto precedente ancora in salvataggio restano.
    const ids = born.current
    const now = [...pieces.current.values()]
    setCut((c) => [...c.filter((s) => !ids.has(s.id)), ...now])
  }

  const move = (pts: Pt[]) => {
    if (!page) return
    // Ogni punto forma un segmento con il precedente: anche un passaggio veloce cancella quello che attraversa.
    const segs = pts.map(([x, y]): [XY, XY] => {
      const a = lastErase.current ?? [x, y]
      lastErase.current = [x, y]
      return [a, [x, y]]
    })
    if (mode.current === 'stroke') eraseWhole(page.strokes, segs)
    else erasePartial(page.strokes, segs)
  }

  const start = (pts: Pt[], eraser: EraserMode, size: number) => {
    mode.current = eraser
    radius.current = size
    lastErase.current = null
    reset()
    move(pts)
  }

  const end = () => {
    if (!page) return
    const pageId = page.id
    if (mode.current === 'stroke' && erased.current.size) {
      const keys = erased.current
      removeStrokes(pageId, keys)
        .then((removed) => {
          if (removed.length) pushOp({ lessonId, pageId, kind: 'erase', strokes: removed })
          inkSaved()
        })
        .catch((err: unknown) => {
          unhide(keys)
          inkSaved(err)
        })
    } else if (mode.current === 'partial' && touched.current.size) {
      const keys = new Set(touched.current.keys())
      const added = [...pieces.current.values()]
      const ids = born.current
      // Niente da salvare (pagina cambiata o errore): tornano gli originali di questo gesto.
      const revert = () => {
        setCut((c) => c.filter((s) => !ids.has(s.id)))
        unhide(keys)
      }
      replaceStrokes(pageId, keys, added)
        .then((removed) => {
          if (removed.length) pushOp({ lessonId, pageId, kind: 'replace', strokes: removed, added })
          else revert()
          inkSaved()
        })
        .catch((err: unknown) => {
          revert()
          inkSaved(err)
        })
    }
    reset()
  }

  return { hidden, cut, start, move, end }
}
