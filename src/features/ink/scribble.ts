import type { Stroke } from '../../db/schema'
import { strokeBox, VB_W } from './freehand'
import { strokeKey } from './strokeKey'

const MIN_REVERSALS = 4

/**
 * Inversioni di direzione lungo un asse, con isteresi: conta solo se si torna indietro di almeno `hyst`.
 * La prima direzione presa (dopo `hyst` dalla partenza) non è un'inversione.
 */
function reversals(values: number[], hyst: number): number {
  let dir = 0
  let ext = values[0]
  let count = 0
  for (const v of values) {
    if (dir === 0) {
      if (Math.abs(v - ext) >= hyst) {
        dir = Math.sign(v - ext)
        ext = v
      }
    } else if ((v - ext) * dir > 0) {
      ext = v
    } else if ((ext - v) * dir >= hyst) {
      count++
      dir = -dir
      ext = v
    }
  }
  return count
}

/** Chiavi (strokeKey) dei tratti da cancellare se `s` è uno scarabocchio sopra di loro; [] se `s` va tenuto come tratto. */
export function scribbleTargets(s: Stroke, strokes: Stroke[], vbH: number): string[] {
  const box = strokeBox(s)
  const w = (box[2] - box[0]) * VB_W
  const h = (box[3] - box[1]) * vbH
  const xs = s.points.map((p) => p[0] * VB_W)
  const ys = s.points.map((p) => p[1] * vbH)
  const inv = Math.max(reversals(xs, Math.max(0.15 * w, 4)), reversals(ys, Math.max(0.15 * h, 4)))
  if (inv < MIN_REVERSALS) return []
  let length = 0
  for (let i = 1; i < xs.length; i++) length += Math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1])
  if (length < 2.5 * (w + h)) return []

  const margin = 0.1 * Math.max(w, h)
  const mx = margin / VB_W
  const my = margin / vbH
  const inside = ([x, y]: Stroke['points'][number]) => x >= box[0] - mx && x <= box[2] + mx && y >= box[1] - my && y <= box[3] + my
  const own = strokeKey(s)
  // Almeno il 60% dei punti (in interi: niente errori di arrotondamento sul limite).
  return strokes.filter((t) => strokeKey(t) !== own && t.points.length > 0 && t.points.filter(inside).length * 5 >= t.points.length * 3).map(strokeKey)
}
