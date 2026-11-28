import { useLayoutEffect, useMemo, useState, type PointerEvent as RPointerEvent } from 'react'
import type { Id, InkPage, Stroke } from '../../db/schema'
import { Icon } from '../../lib/Icon'
import { tidyHandwriting } from './beautify'
import { COLOR_NAME, PEN_COLORS } from './colors'
import { removeStrokes, replaceStrokes } from './data'
import { type Box, strokePath, VB_W } from './freehand'
import { moveStrokes, recolorStrokes, scaleStrokes, selectionBox } from './lasso'
import { strokeKey } from './strokeKey'
import { inkSaved, pushOp, tokenColor } from './toolStore'
import { useSelectionChrome } from './useSelectionChrome'
import { type Drag, useSelectionDrag } from './useSelectionDrag'
import './lasso.css'

const pct = (n: number) => `${n * 100}%`

/** Riquadro durante lo spostamento o il ridimensionamento. */
function dragged([x0, y0, x1, y1]: Box, d: Drag | null): Box {
  if (!d) return [x0, y0, x1, y1]
  if (d.kind === 'move') return [x0 + d.dx, y0 + d.dy, x1 + d.dx, y1 + d.dy]
  return [x0, y0, x0 + (x1 - x0) * d.k, y0 + (y1 - y0) * d.k]
}

function transform(box: Box, d: Drag, vbH: number): string {
  if (d.kind === 'move') return `translate(${d.dx * VB_W},${d.dy * vbH})`
  const ox = box[0] * VB_W
  const oy = box[1] * vbH
  return `translate(${ox},${oy}) scale(${d.k}) translate(${-ox},${-oy})`
}

/** Il viewer non deve zoomare e la penna non deve scrivere. */
const own = (e: RPointerEvent) => {
  e.stopPropagation()
  e.preventDefault()
}

/** Anteprima dopo sposta/ridimensiona, finché il database non mostra i tratti nuovi. */
interface Preview {
  pageId: Id
  strokes: Stroke[]
  box: Box
  drag: Drag
  hide: Set<string>
  next: string[]
}

interface Props {
  lessonId: Id
  page: InkPage | undefined
  vbH: number
  /** Selezione attuale (strokeKey). */
  keys: string[]
  /** Nuova selezione ([] = nessuna). */
  onChange: (keys: string[]) => void
  /** Tratti salvati da nascondere durante sposta/ridimensiona. */
  onHide: (keys: Set<string> | null) => void
}

/** Tratti selezionati col lazo: riquadro da trascinare, maniglia per ridimensionare e barra delle azioni. */
export function LassoSelection({ lessonId, page, vbH, keys, onChange, onHide }: Props) {
  const sel = useMemo(() => {
    const set = new Set(keys)
    return (page?.strokes ?? []).filter((s) => set.has(strokeKey(s)))
  }, [page, keys])
  const box = useMemo(() => selectionBox(sel, vbH), [sel, vbH])
  const [preview, setPreview] = useState<Preview | null>(null)

  if (preview) {
    const have = new Set(page?.strokes.map(strokeKey))
    if (preview.pageId !== page?.id || preview.next.every((k) => have.has(k))) setPreview(null)
  }

  /** Sposta, ridimensiona, colore, pulisci: i tratti selezionati lasciano il posto alle copie, in un solo passo. */
  const replace = (copies: Stroke[]) => {
    if (!page) return
    const pageId = page.id
    replaceStrokes(pageId, new Set(keys), copies)
      .then((removed) => {
        if (!removed.length) return setPreview(null)
        pushOp({ lessonId, pageId, kind: 'replace', strokes: removed, added: copies })
        onChange(copies.map(strokeKey))
        inkSaved()
      })
      .catch((err: unknown) => {
        setPreview(null)
        inkSaved(err)
      })
  }

  const commit = (d: Drag) => {
    if (!page || !sel.length) return
    const copies = d.kind === 'move' ? moveStrokes(sel, d.dx, d.dy, vbH) : scaleStrokes(sel, box[0], box[1], d.k)
    setPreview({ pageId: page.id, strokes: sel, box, drag: d, hide: new Set(keys), next: copies.map(strokeKey) })
    replace(copies)
  }

  const remove = () => {
    if (!page) return
    const pageId = page.id
    removeStrokes(pageId, new Set(keys))
      .then((removed) => {
        if (removed.length) pushOp({ lessonId, pageId, kind: 'erase', strokes: removed })
        onChange([])
        inkSaved()
      })
      .catch(inkSaved)
  }

  const { drag, boxHandlers, handleHandlers } = useSelectionDrag(box, sel, commit)

  const dragging = drag !== null && sel.length > 0
  const hide = useMemo(() => preview?.hide ?? (dragging ? new Set(keys) : null), [preview, dragging, keys])
  // La pulizia copre ogni uscita: fine anteprima, annullamento, errore, componente smontato.
  useLayoutEffect(() => {
    if (!hide) return
    onHide(hide)
    return () => onHide(null)
  }, [hide, onHide])

  const view = preview ?? { strokes: sel, box, drag }
  const moving = view.drag !== null
  const paths = useMemo(
    () => (moving ? view.strokes.map((s) => ({ key: strokeKey(s), d: strokePath(s, vbH), color: s.color, opacity: s.tool === 'highlighter' ? 0.4 : 1 })) : []),
    [moving, view.strokes, vbH],
  )

  const [x0, y0, x1, y1] = dragged(view.box, view.drag)
  const shown = preview !== null || sel.length > 0
  const { layerRef, barRef } = useSelectionChrome(shown, [x0, y0, x1, y1])

  if (!shown) return null

  return (
    <div ref={layerRef} className="ink-sel-layer">
      {view.drag && (
        <svg viewBox={`0 0 ${VB_W} ${vbH}`}>
          <g transform={transform(view.box, view.drag, vbH)}>
            {paths.map((p) => <path key={p.key} d={p.d} fill={p.color} opacity={p.opacity} />)}
          </g>
        </svg>
      )}
      <div className="ink-sel-box" style={{ left: pct(x0), top: pct(y0), width: pct(x1 - x0), height: pct(y1 - y0) }} {...boxHandlers} />
      <div className="ink-sel-handle" aria-label="Ridimensiona" style={{ left: pct(x1), top: pct(y1) }} {...handleHandlers} />
      <div ref={barRef} className="ink-sel-bar" role="toolbar" aria-label="Selezione" onPointerDown={own}>
        {PEN_COLORS.map((c) => (
          <button key={c} className="ui-btn icon-only ink-sw" aria-label={`Colore ${COLOR_NAME[c]}`} title={`Colore ${COLOR_NAME[c]}`} onClick={() => replace(recolorStrokes(sel, tokenColor(c)))}>
            <span className="ink-swatch" style={{ background: `var(${c})` }} />
          </button>
        ))}
        <button className="ui-btn icon-only" aria-label="Pulisci scrittura" title="Pulisci scrittura" onClick={() => replace(tidyHandwriting(sel, vbH))}>
          <Icon name="sparkles" />
        </button>
        <button className="ui-btn icon-only" aria-label="Elimina" title="Elimina" onClick={remove}>
          <Icon name="trash" />
        </button>
        <button className="ui-btn icon-only" aria-label="Fine" title="Fine" onClick={() => onChange([])}>
          <Icon name="check" />
        </button>
      </div>
    </div>
  )
}
