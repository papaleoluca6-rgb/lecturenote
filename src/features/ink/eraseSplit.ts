import type { Stroke } from '../../db/schema'
import { VB_W } from './freehand'

type Point = Stroke['points'][number]

const r5 = (n: number) => Math.round(Math.min(1, Math.max(0, n)) * 100000) / 100000
const r2 = (n: number) => Math.round(n * 100) / 100

/** Distanza del punto p dal segmento a–b. */
function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax
  const dy = by - ay
  const len = dx * dx + dy * dy
  const t = len ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len)) : 0
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
}

/** Punti in unità VB a distanza massima `step`: un tratto veloce ha punti radi e la gomma salterebbe i buchi. */
function densify(points: Point[], vbH: number, step: number): Point[] {
  const out: Point[] = []
  for (const [x, y, p] of points) {
    const next: Point = [x * VB_W, y * vbH, p]
    const prev = out.at(-1)
    if (prev) {
      const d = Math.hypot(next[0] - prev[0], next[1] - prev[1])
      const n = d > step ? Math.ceil(d / step) : 1
      for (let i = 1; i < n; i++) {
        const t = i / n
        out.push([prev[0] + (next[0] - prev[0]) * t, prev[1] + (next[1] - prev[1]) * t, prev[2] + (p - prev[2]) * t])
      }
    }
    out.push(next)
  }
  return out
}

/**
 * Taglia il tratto `s` dove passa la gomma (segmento a→b, normalizzati; `radius` in unità VB).
 * null = il tratto non è toccato; [] = cancellato tutto; altrimenti i pezzi rimasti (senza id: li assegna chi salva).
 */
export function cutStroke(s: Stroke, a: [number, number], b: [number, number], vbH: number, radius: number): Stroke[] | null {
  const lim = radius + s.size / 2
  const step = Math.max(0.5, lim / 3)
  const runs: Point[][] = [[]]
  let hit = false
  for (const [x, y, p] of densify(s.points, vbH, step)) {
    if (distToSegment(x, y, a[0] * VB_W, a[1] * vbH, b[0] * VB_W, b[1] * vbH) <= lim) {
      hit = true
      runs.push([])
    } else {
      runs[runs.length - 1].push([r5(x / VB_W), r5(y / vbH), r2(p)])
    }
  }
  if (!hit) return null
  const { id: _id, ...rest } = s
  return runs.filter((points) => points.length >= 2).map((points) => ({ ...rest, points }))
}
