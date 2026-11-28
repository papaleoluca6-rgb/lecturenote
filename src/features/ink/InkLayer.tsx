import { useLiveQuery } from 'dexie-react-hooks'
import { memo, useEffect, useMemo, useRef, useState } from 'react'
import type { Id, Sec, Stroke } from '../../db/schema'
import { findPage, type InkTarget } from './data'
import { LassoSelection } from './LassoSelection'
import { strokeKey } from './strokeKey'
import { enterLesson, useInkTool } from './toolStore'
import { VB_W, strokePath } from './freehand'
import { textLines } from './snap'
import { TextLayer } from './TextLayer'
import { useInkInput } from './useInkInput'
import './ink.css'

interface Props {
  lessonId: Id
  target: InkTarget
  /** Dimensioni della pagina sotto (slide o pagina bianca): servono solo per le proporzioni. */
  width: number
  height: number
  now: () => Sec
  /** Parole della slide sotto (Slide.words): l'evidenziatore si aggancia al testo. */
  words?: number[]
}

/** Un tratto: si ricalcola solo se cambia davvero (ogni salvataggio della pagina restituisce copie nuove degli stessi tratti). */
const StrokePath = memo(
  function StrokePath({ s, vbH }: { s: Stroke; vbH: number }) {
    return <path d={strokePath(s, vbH)} fill={s.color} opacity={s.tool === 'highlighter' ? 0.4 : 1} />
  },
  (a, b) => a.vbH === b.vbH && a.s.color === b.s.color && a.s.size === b.s.size && strokeKey(a.s) === strokeKey(b.s),
)

/** Tratti già salvati: memorizzati, così disegnare non ricalcola tutta la pagina a ogni movimento. */
const Saved = memo(function Saved({ strokes, vbH, hidden }: { strokes: Stroke[]; vbH: number; hidden: Set<string> }) {
  return (
    <g>
      {strokes.map((s, i) => {
        const k = strokeKey(s)
        // Tratti vecchi identici (senza id) avrebbero la stessa chiave: si aggiunge la posizione.
        return hidden.has(k) ? null : <StrokePath key={s.id ? k : `${k}#${i}`} s={s} vbH={vbH} />
      })}
    </g>
  )
})

/** Livello trasparente di scrittura a mano (e caselle di testo), sovrapposto esattamente alla pagina (anche quando la slide è ingrandita). */
export function InkLayer({ lessonId, target, width, height, now, words }: Props) {
  const slideId = 'slideId' in target ? target.slideId : undefined
  const pageId = 'pageId' in target ? target.pageId : undefined
  const page = useLiveQuery(() => findPage(slideId ? { slideId } : { pageId: pageId ?? '' }), [slideId, pageId])
  const vbH = (VB_W * height) / width
  const live = useRef<SVGPathElement>(null)
  const cursor = useRef<SVGCircleElement>(null)
  const lasso = useRef<SVGPathElement>(null)
  const refs = useMemo(() => ({ live, cursor, lasso }), [])
  const lines = useMemo(() => textLines(words), [words])
  /** Tratti selezionati col lazo (strokeKey) e quelli da nascondere mentre si spostano. */
  const [sel, setSel] = useState<string[]>([])
  const [dragHide, setDragHide] = useState<Set<string> | null>(null)
  // Passando a un altro strumento la selezione si chiude.
  const { tool } = useInkTool()
  const [prevTool, setPrevTool] = useState(tool)
  if (tool !== prevTool) {
    setPrevTool(tool)
    if (tool !== 'lasso') setSel([])
  }
  const ink = useInkInput(lessonId, target, page, vbH, now, refs, lines, setSel)
  const hidden = useMemo(() => (dragHide ? new Set([...ink.hidden, ...dragHide]) : ink.hidden), [ink.hidden, dragHide])
  const strokes = useMemo(() => page?.strokes ?? [], [page])
  useEffect(() => enterLesson(lessonId), [lessonId])

  return (
    <>
    <svg className="ink-layer" viewBox={`0 0 ${VB_W} ${vbH}`} preserveAspectRatio="none" {...ink.handlers}>
      <Saved strokes={strokes} vbH={vbH} hidden={hidden} />
      {ink.pending.map((s, i) => <StrokePath key={`p${i}`} s={s} vbH={vbH} />)}
      {ink.cut.map((s) => <StrokePath key={s.id} s={s} vbH={vbH} />)}
      <path ref={live} className="ink-live" />
      <path ref={lasso} className="ink-lasso-path" />
      <circle ref={cursor} className="ink-cursor" style={{ display: 'none' }} />
    </svg>
    <LassoSelection lessonId={lessonId} page={page} vbH={vbH} keys={sel} onChange={setSel} onHide={setDragHide} />
    <TextLayer lessonId={lessonId} target={target} page={page} now={now} />
    </>
  )
}
