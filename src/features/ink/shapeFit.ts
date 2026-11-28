// Aiuti geometrici per il riconoscimento delle forme: tutto in unità VB, niente React né DOM.

export type P2 = [number, number]

export const dist = (a: P2, b: P2) => Math.hypot(b[0] - a[0], b[1] - a[1])

export const pathLength = (p: P2[]) => p.reduce((sum, q, i) => (i ? sum + dist(p[i - 1], q) : 0), 0)

/** Distanza di p dalla retta per a–b; se a = b, distanza dal punto. */
export function distToLine(p: P2, a: P2, b: P2): number {
  const len = dist(a, b)
  if (!len) return dist(p, a)
  return Math.abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / len
}

/** Douglas-Peucker con pila: indici dei punti tenuti, in ordine, primo e ultimo compresi. */
export function douglasPeucker(p: P2[], eps: number): number[] {
  if (p.length <= 2) return p.map((_, i) => i)
  const keep = new Set([0, p.length - 1])
  const stack: [number, number][] = [[0, p.length - 1]]
  while (stack.length) {
    const [from, to] = stack.pop()!
    let max = 0
    let at = -1
    for (let i = from + 1; i < to; i++) {
      const d = distToLine(p[i], p[from], p[to])
      if (d > max) {
        max = d
        at = i
      }
    }
    if (max > eps) {
      keep.add(at)
      stack.push([from, at], [at, to])
    }
  }
  return [...keep].sort((a, b) => a - b)
}

/** Angolo di svolta in `cur`, in gradi 0..180 (0 = dritto). */
export function turnAngle(prev: P2, cur: P2, next: P2): number {
  const ax = cur[0] - prev[0]
  const ay = cur[1] - prev[1]
  const bx = next[0] - cur[0]
  const by = next[1] - cur[1]
  return (Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by)) * 180) / Math.PI
}

/** Toglie i vertici quasi dritti partendo da quello con la svolta minore, così il risultato non dipende dall'ordine. */
export function mergeStraight(p: P2[], idx: number[], minTurn: number, closed: boolean): number[] {
  const out = [...idx]
  for (;;) {
    const n = out.length
    let min = minTurn
    let at = -1
    for (let i = 0; i < n; i++) {
      if (!closed && (i === 0 || i === n - 1)) continue
      const turn = turnAngle(p[out[(i - 1 + n) % n]], p[out[i]], p[out[(i + 1) % n]])
      if (turn < min) {
        min = turn
        at = i
      }
    }
    if (at < 0) return out
    out.splice(at, 1)
  }
}

const lerp = (a: P2, b: P2, t: number): P2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]

/** `n` punti a distanza uguale lungo il percorso. */
export function resample(p: P2[], n: number): P2[] {
  const step = pathLength(p) / (n - 1)
  const out: P2[] = []
  let seg = 1
  let done = 0 // lunghezza dei segmenti già superati
  for (let i = 0; i < n; i++) {
    const target = i * step
    while (seg < p.length - 1 && done + dist(p[seg - 1], p[seg]) < target) {
      done += dist(p[seg - 1], p[seg])
      seg++
    }
    const len = dist(p[seg - 1], p[seg])
    out.push(lerp(p[seg - 1], p[seg], len ? Math.min(1, (target - done) / len) : 0))
  }
  return out
}

/** Aggiunge punti su ogni segmento a distanza massima `step`, tenendo tutti i vertici. */
export function densify(p: P2[], step: number): P2[] {
  const out: P2[] = p.slice(0, 1)
  for (let i = 1; i < p.length; i++) {
    const n = Math.ceil(dist(p[i - 1], p[i]) / step)
    for (let k = 1; k < n; k++) out.push(lerp(p[i - 1], p[i], k / n))
    out.push(p[i])
  }
  return out
}

/** Nuovo `b` con a–b orizzontale o verticale se l'angolo è entro `tolDeg`, altrimenti `b`. */
export function snapAngle(a: P2, b: P2, tolDeg: number): P2 {
  const deg = (Math.atan2(Math.abs(b[1] - a[1]), Math.abs(b[0] - a[0])) * 180) / Math.PI
  if (deg <= tolDeg) return [b[0], a[1]]
  if (deg >= 90 - tolDeg) return [a[0], b[1]]
  return b
}

/** Ellisse stimata dai momenti dei punti (che devono essere distribuiti in modo uniforme sul contorno). */
export function fitEllipse(p: P2[]) {
  const n = p.length
  const cx = p.reduce((s, q) => s + q[0], 0) / n
  const cy = p.reduce((s, q) => s + q[1], 0) / n
  let sxx = 0
  let syy = 0
  let sxy = 0
  for (const [x, y] of p) {
    sxx += (x - cx) ** 2 / n
    syy += (y - cy) ** 2 / n
    sxy += ((x - cx) * (y - cy)) / n
  }
  const angle = 0.5 * Math.atan2(2 * sxy, sxx - syy)
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const uv = p.map(([x, y]): P2 => [(x - cx) * cos + (y - cy) * sin, (y - cy) * cos - (x - cx) * sin])
  const std = (k: 0 | 1) => {
    const mean = uv.reduce((s, q) => s + q[k], 0) / n
    return Math.sqrt(uv.reduce((s, q) => s + (q[k] - mean) ** 2, 0) / n)
  }
  const a = Math.SQRT2 * std(0)
  const b = Math.SQRT2 * std(1)
  const residual = uv.reduce((s, [u, v]) => s + Math.abs(Math.hypot(u / a, v / b) - 1), 0) / n
  return { cx, cy, a, b, angle, residual }
}
