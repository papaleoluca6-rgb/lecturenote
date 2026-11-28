import { useEffect, useRef, type RefObject } from 'react'
import type { InkPage, Stroke } from '../../db/schema'
import { VB_W } from './freehand'
import { lassoSelect } from './lasso'

type Pt = Stroke['points'][number]

const r1 = (n: number) => Math.round(n * 10) / 10

/**
 * Gesto del lazo: tiene il contorno e lo disegna direttamente sul path (senza render di React, una volta per frame);
 * al rilascio passa le chiavi dei tratti cerchiati.
 */
export function useLassoGesture(page: InkPage | undefined, vbH: number, path: RefObject<SVGPathElement | null>, onSelect: (keys: string[]) => void) {
  const points = useRef<[number, number][]>([])
  const frame = useRef(0)
  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  const draw = () => {
    frame.current = 0
    path.current?.setAttribute('d', points.current.map(([x, y], i) => `${i ? 'L' : 'M'} ${r1(x * VB_W)},${r1(y * vbH)}`).join(' '))
  }
  const move = (pts: Pt[]) => {
    for (const [x, y] of pts) points.current.push([x, y])
    if (!frame.current) frame.current = requestAnimationFrame(draw)
  }
  const start = (pts: Pt[]) => {
    points.current = []
    move(pts)
  }
  const end = () => {
    cancelAnimationFrame(frame.current)
    frame.current = 0
    path.current?.setAttribute('d', '')
    const lasso = points.current
    points.current = []
    onSelect(lassoSelect(lasso, page?.strokes ?? [], vbH))
  }

  return { start, move, end }
}
