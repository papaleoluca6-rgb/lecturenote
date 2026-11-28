// Forme raddrizzate: dal tratto a mano ai punti di una forma pulita (S09-S11).
import type { Stroke } from '../../db/schema'
import { VB_W } from './freehand'
import { densify, dist, distToLine, douglasPeucker, fitEllipse, mergeStraight, pathLength, resample, snapAngle, type P2 } from './shapeFit'

export const HOLD_MS = 600
export const HOLD_TOL_PX = 8
/** Pressione dei punti delle forme: costante e ≠ 0.5, così lo spessore resta uniforme (S11). */
export const SHAPE_PRESSURE = 0.55

// Lunghezze in unità VB, angoli in gradi, gli altri sono rapporti.
const MIN_SPACING = 6
const MIN_LENGTH = 20
const LINE_MIN_STRAIGHT = 0.92
const LINE_MAX_DEV = 0.05
const LINE_MIN_DEV = 2
const AXIS_SNAP_DEG = 6
const DP_EPS = 0.035
const DP_MIN_EPS = 3
const CLOSED_GAP_LENGTH = 0.15
const CLOSED_GAP_DIAG = 0.35
const MIN_TURN_DEG = 30
const ARROW_MIN_SHAFT = 0.5
const ARROW_MAX_HEAD = 0.4
const ARROW_WING_MIN = 0.08
const ARROW_WING_MAX = 0.35
const ARROW_WING_DEG = 28
const RECT_MIN_DEG = 65
const RECT_MAX_DEG = 115
const RECT_SNAP_DEG = 6
const ELLIPSE_SAMPLES = 64
const ELLIPSE_MAX_RESIDUAL = 0.12
const CIRCLE_MIN_RATIO = 0.88
const ELLIPSE_SNAP_DEG = 8
const ELLIPSE_POINTS = 72
const DENSIFY_STEP = 2

type Pt = Stroke['points'][number]

const RAD = Math.PI / 180
const r5 = (n: number) => Math.round(Math.min(1, Math.max(0, n)) * 100000) / 100000

const polar = (from: P2, len: number, angle: number): P2 => [from[0] + len * Math.cos(angle), from[1] + len * Math.sin(angle)]

/** Freccia in un tratto solo: asta lunga, poi la punta che torna indietro restando vicina alla cima. */
function arrow(v: P2[], after: P2[], length: number): P2[] | null {
  const [start, end] = v
  const shaft = dist(start, end)
  if (shaft < ARROW_MIN_SHAFT * length) return null
  const reach = Math.max(0, ...after.map((q) => dist(q, end)))
  const along = (q: P2) => (q[0] - end[0]) * (end[0] - start[0]) + (q[1] - end[1]) * (end[1] - start[1])
  if (reach > ARROW_MAX_HEAD * shaft || !after.some((q) => along(q) < 0)) return null
  const tip = snapAngle(start, end, AXIS_SNAP_DEG)
  const h = Math.min(ARROW_WING_MAX * shaft, Math.max(ARROW_WING_MIN * shaft, reach))
  const back = Math.atan2(start[1] - tip[1], start[0] - tip[0])
  return [start, tip, polar(tip, h, back + ARROW_WING_DEG * RAD), tip, polar(tip, h, back - ARROW_WING_DEG * RAD)]
}

/** Rettangolo dai 4 vertici disegnati, nello stesso ordine; null se gli angoli non sono abbastanza retti. */
function rectangle(c: P2[]): P2[] | null {
  const square = c.every((q, i) => {
    const prev = c[(i + 3) % 4]
    const next = c[(i + 1) % 4]
    const dot = (prev[0] - q[0]) * (next[0] - q[0]) + (prev[1] - q[1]) * (next[1] - q[1])
    const inner = Math.acos(Math.max(-1, Math.min(1, dot / (dist(q, prev) * dist(q, next))))) / RAD
    return inner >= RECT_MIN_DEG && inner <= RECT_MAX_DEG
  })
  if (!square) return null
  const sides = c.map((q, i): P2 => [c[(i + 1) % 4][0] - q[0], c[(i + 1) % 4][1] - q[1]])
  const theta = sides.map(([x, y]) => Math.atan2(y, x))
  // Media modulo 90°: con 4θ gli angoli 89° e 1° non si annullano a vicenda.
  let dir = Math.atan2(theta.reduce((s, t) => s + Math.sin(4 * t), 0), theta.reduce((s, t) => s + Math.cos(4 * t), 0)) / 4
  if (Math.abs(dir) <= RECT_SNAP_DEG * RAD) dir = 0
  const len = sides.map(([x, y]) => Math.hypot(x, y))
  const w = (len[0] + len[2]) / 2
  const h = (len[1] + len[3]) / 2
  const first = dir + Math.round((theta[0] - dir) / (Math.PI / 2)) * (Math.PI / 2)
  const turn = sides[0][0] * sides[1][1] - sides[0][1] * sides[1][0] < 0 ? -1 : 1
  const center: P2 = [c.reduce((s, q) => s + q[0], 0) / 4, c.reduce((s, q) => s + q[1], 0) / 4]
  const p0 = polar(polar(center, -w / 2, first), -h / 2, first + (turn * Math.PI) / 2)
  const p1 = polar(p0, w, first)
  const p2 = polar(p1, h, first + (turn * Math.PI) / 2)
  return [p0, p1, p2, polar(p2, -w, first), p0]
}

/** Ellisse o cerchio dai punti del tratto chiuso. */
function ellipse(points: P2[]): P2[] | null {
  const e = fitEllipse(resample(points, ELLIPSE_SAMPLES))
  if (!(e.residual <= ELLIPSE_MAX_RESIDUAL)) return null
  let { a, b, angle } = e
  if (Math.min(a, b) / Math.max(a, b) >= CIRCLE_MIN_RATIO) a = b = (a + b) / 2
  if (Math.abs(angle) <= ELLIPSE_SNAP_DEG * RAD) angle = 0
  else if (Math.abs(angle) >= (90 - ELLIPSE_SNAP_DEG) * RAD) {
    angle = 0
    ;[a, b] = [b, a]
  }
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const out = Array.from({ length: ELLIPSE_POINTS }, (_, i): P2 => {
    const t = (i / ELLIPSE_POINTS) * 2 * Math.PI
    const u = a * Math.cos(t)
    const v = b * Math.sin(t)
    return [e.cx + u * cos - v * sin, e.cy + u * sin + v * cos]
  })
  return [...out, out[0]]
}

/** Dirada i punti: il tremolio della penna, che campiona fitto, allungherebbe il percorso. */
function thin(p: P2[]): P2[] {
  const out = p.slice(0, 1)
  for (const q of p) if (dist(out[out.length - 1], q) >= MIN_SPACING) out.push(q)
  // L'ultimo punto del tratto resta sempre: se è troppo vicino, prende il posto dell'ultimo tenuto.
  const last = p[p.length - 1]
  if (last !== out[out.length - 1]) out[out.length - 1] = last
  return out
}

/** Vertici (o contorno) della forma, in unità VB. */
function fitShape(p: P2[]): P2[] | null {
  const length = pathLength(p)
  if (length < MIN_LENGTH) return null
  const xs = p.map((q) => q[0])
  const ys = p.map((q) => q[1])
  const diag = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys))
  const first = p[0]
  const last = p[p.length - 1]
  const gap = dist(first, last)

  const maxDev = Math.max(LINE_MAX_DEV * length, LINE_MIN_DEV)
  if (gap / length >= LINE_MIN_STRAIGHT && p.every((q) => distToLine(q, first, last) <= maxDev)) {
    return [first, snapAngle(first, last, AXIS_SNAP_DEG)]
  }

  const idx = douglasPeucker(p, Math.max(DP_EPS * diag, DP_MIN_EPS))
  const closed = gap <= CLOSED_GAP_LENGTH * length && gap <= CLOSED_GAP_DIAG * diag
  if (!closed) {
    const m = mergeStraight(p, idx, MIN_TURN_DEG, false)
    const v = m.map((i) => p[i])
    if (v.length >= 3) {
      const head = arrow(v, p.slice(m[1] + 1), length)
      if (head) return head
    }
    // Più di 3 segmenti: è scrittura.
    return v.length === 3 || v.length === 4 ? v : null
  }

  // L'ultimo indice è quasi il primo punto: si toglie.
  const c = mergeStraight(p, idx.slice(0, -1), MIN_TURN_DEG, true).map((i) => p[i])
  if (c.length === 3) return [...c, c[0]]
  if (c.length === 4) return rectangle(c) ?? [...c, c[0]]
  return ellipse(p)
}

/** Punti (normalizzati) della forma riconosciuta nel tratto, o null se va lasciato com'è. */
export function recognizeShape(points: Pt[], vbH: number): Pt[] | null {
  const p = points
    .map(([x, y]): P2 => [x * VB_W, y * vbH])
    .filter((q, i, all) => !i || q[0] !== all[i - 1][0] || q[1] !== all[i - 1][1])
  const thinned = thin(p)
  const shape = thinned.length > 1 ? fitShape(thinned) : null
  if (!shape) return null
  return densify(shape, DENSIFY_STEP).map(([x, y]): Pt => [r5(x / VB_W), r5(y / vbH), SHAPE_PRESSURE])
}
