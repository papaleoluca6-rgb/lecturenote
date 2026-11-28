import { newId, type Stroke } from '../../db/schema'
import { type Box, strokeBox, VB_W } from './freehand'
import { strokeKey } from './strokeKey'

type Point = Stroke['points'][number]

const MIN_SCALE = 0.2
const MAX_SCALE = 5
const MIN_SIZE = 0.5

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))
const r5 = (n: number) => Math.round(clamp(n, 0, 1) * 100000) / 100000

/** Punto (unità VB) dentro il poligono (unità VB)? Regola pari/dispari. */
export function insidePolygon(x: number, y: number, poly: [number, number][]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]
    const [xj, yj] = poly[j]
    if (yi > y !== yj > y && x < xi + ((y - yi) / (yj - yi)) * (xj - xi)) inside = !inside
  }
  return inside
}

/** Chiavi dei tratti con almeno il 50% dei punti dentro il contorno del lazo (punti normalizzati). */
export function lassoSelect(lasso: [number, number][], strokes: Stroke[], vbH: number): string[] {
  if (lasso.length < 3) return []
  const poly = lasso.map(([x, y]): [number, number] => [x * VB_W, y * vbH])
  const inside = ([x, y]: Point) => insidePolygon(x * VB_W, y * vbH, poly)
  return strokes.filter((s) => s.points.length > 0 && s.points.filter(inside).length * 2 >= s.points.length).map(strokeKey)
}

/** Riquadro normalizzato [x0, y0, x1, y1] dei tratti, allargato di mezzo spessore e tenuto dentro la pagina. */
export function selectionBox(strokes: Stroke[], vbH: number): Box {
  const out: Box = [Infinity, Infinity, -Infinity, -Infinity]
  for (const s of strokes) {
    const b = strokeBox(s)
    const mx = s.size / 2 / VB_W
    const my = s.size / 2 / vbH
    out[0] = Math.min(out[0], b[0] - mx)
    out[1] = Math.min(out[1], b[1] - my)
    out[2] = Math.max(out[2], b[2] + mx)
    out[3] = Math.max(out[3], b[3] + my)
  }
  return out.map((n) => clamp(n, 0, 1)) as Box
}

/** Copie spostate di dx, dy (normalizzati), con id nuovi. Lo spostamento si limita perché il riquadro resti nella pagina. */
export function moveStrokes(strokes: Stroke[], dx: number, dy: number, _vbH: number): Stroke[] {
  // Limiti sui punti, senza spessore; lo 0 è sempre ammesso, così un tratto sul bordo non si sposta da solo.
  const boxes = strokes.map(strokeBox)
  const x0 = Math.min(...boxes.map((b) => b[0]))
  const y0 = Math.min(...boxes.map((b) => b[1]))
  const x1 = Math.max(...boxes.map((b) => b[2]))
  const y1 = Math.max(...boxes.map((b) => b[3]))
  const mx = clamp(dx, Math.min(0, -x0), Math.max(0, 1 - x1))
  const my = clamp(dy, Math.min(0, -y0), Math.max(0, 1 - y1))
  return strokes.map((s) => ({ ...s, points: s.points.map(([x, y, p]): Point => [r5(x + mx), r5(y + my), p]), id: newId() }))
}

/** Copie ridimensionate di k attorno a (ox, oy) normalizzati, anche `size` (arrotondato a 0.01, minimo 0.5), con id nuovi. */
export function scaleStrokes(strokes: Stroke[], ox: number, oy: number, k: number): Stroke[] {
  const f = clamp(k, MIN_SCALE, MAX_SCALE)
  return strokes.map((s) => ({
    ...s,
    size: Math.max(MIN_SIZE, Math.round(s.size * f * 100) / 100),
    points: s.points.map(([x, y, p]): Point => [r5(ox + (x - ox) * f), r5(oy + (y - oy) * f), p]),
    id: newId(),
  }))
}

/** Copie con un altro colore, con id nuovi. */
export function recolorStrokes(strokes: Stroke[], color: string): Stroke[] {
  return strokes.map((s) => ({ ...s, color, points: s.points.map(([x, y, p]): Point => [x, y, p]), id: newId() }))
}
