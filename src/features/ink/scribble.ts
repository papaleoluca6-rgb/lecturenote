import type { Stroke } from '../../db/schema'
import { strokeBox, VB_W } from './freehand'
import { strokeKey } from './strokeKey'

/** Almeno 6 passate avanti e indietro: meno di così è più facile che sia scrittura. */
const MIN_REVERSALS = 5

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
  // Uno scarabocchio va avanti e indietro per gran parte del riquadro. La scrittura (es. «mmmm», «nu») sale e scende
  // solo per la sua altezza, che è piccola rispetto alla larghezza: si contano solo assi lunghi almeno metà del lato
  // maggiore, e solo i ritorni indietro di almeno il 35% del lato maggiore.
  const long = Math.max(w, h)
  const hyst = Math.max(0.35 * long, 4)
  const inv = Math.max(w >= 0.5 * long ? reversals(xs, hyst) : 0, h >= 0.5 * long ? reversals(ys, hyst) : 0)
  if (inv < MIN_REVERSALS) return []
  let length = 0
  for (let i = 1; i < xs.length; i++) length += Math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1])
  if (length < 2.5 * (w + h)) return []

  const margin = 0.05 * long
  const mx = margin / VB_W
  const my = margin / vbH
  const inside = ([x, y]: Stroke['points'][number]) => x >= box[0] - mx && x <= box[2] + mx && y >= box[1] - my && y <= box[3] + my
  const own = strokeKey(s)
  // Almeno il 75% dei punti (in interi: niente errori di arrotondamento sul limite).
  return strokes.filter((t) => strokeKey(t) !== own && t.points.length > 0 && t.points.filter(inside).length * 4 >= t.points.length * 3).map(strokeKey)
}
