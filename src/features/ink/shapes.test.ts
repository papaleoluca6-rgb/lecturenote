import { describe, expect, it } from 'vitest'
import type { Stroke } from '../../db/schema'
import { mergeStraight, type P2 } from './shapeFit'
import { recognizeShape, SHAPE_PRESSURE } from './shapes'

const VBH = 625
type XY = [number, number]

/** Tratto a mano lungo i vertici (unità VB): un punto ogni ~8 unità, ±1 di rumore a punti alterni. */
function draw(...vertices: XY[]): Stroke['points'] {
  const out: XY[] = [vertices[0]]
  for (let i = 1; i < vertices.length; i++) {
    const [ax, ay] = vertices[i - 1]
    const [bx, by] = vertices[i]
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / 8))
    for (let k = 1; k <= n; k++) {
      const noise = k === n ? 0 : k % 2 ? 1 : -1
      out.push([ax + ((bx - ax) * k) / n + noise * 0.7, ay + ((by - ay) * k) / n - noise * 0.7])
    }
  }
  return out.map(([x, y]) => [x / 1000, y / VBH, 0.5])
}

/** Contorno di un'ellisse con lo stesso rumore. */
const oval = (a: number, b: number) =>
  draw(
    ...Array.from({ length: 101 }, (_, i): XY => {
      const t = (i / 100) * 2 * Math.PI
      return [500 + a * Math.cos(t), 300 + b * Math.sin(t)]
    }),
  )

/** Forma riconosciuta in unità VB, dopo i controlli validi per ogni uscita. */
function shape(points: Stroke['points']): XY[] {
  const out = recognizeShape(points, VBH)
  expect(out).not.toBeNull()
  for (const [x, y, p] of out!) {
    expect(p).toBe(SHAPE_PRESSURE)
    for (const n of [x, y]) {
      expect(n).toBeGreaterThanOrEqual(0)
      expect(n).toBeLessThanOrEqual(1)
    }
  }
  return out!.map(([x, y]) => [x * 1000, y * VBH])
}

/** Vertici dell'uscita infittita: dove la direzione cambia (compresi primo e ultimo). */
function corners(p: XY[]): XY[] {
  return p.filter((q, i) => {
    if (i === 0 || i === p.length - 1) return true
    const a = Math.atan2(q[1] - p[i - 1][1], q[0] - p[i - 1][0])
    const b = Math.atan2(p[i + 1][1] - q[1], p[i + 1][0] - q[0])
    return Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))) > 0.1
  })
}

const gap = (a: XY, b: XY) => Math.hypot(b[0] - a[0], b[1] - a[1])

describe('recognizeShape', () => {
  it('linea quasi orizzontale: diventa orizzontale', () => {
    const out = shape(draw([100, 100], [500, 120]))
    expect(out.at(-1)![1]).toBeCloseTo(out[0][1], 1)
    expect(gap(out[0], out[1])).toBeLessThanOrEqual(2.01)
  })

  it('linea a 45°: resta a 45°', () => {
    const out = shape(draw([100, 100], [400, 400]))
    const end = out.at(-1)!
    expect(end[0] - out[0][0]).toBeCloseTo(300, 0)
    expect(end[1] - out[0][1]).toBeCloseTo(300, 0)
  })

  it.each([2, 4])('linea a 45° tremolante con un punto ogni %i unità: resta una linea', (step) => {
    const n = Math.round(Math.hypot(300, 300) / step)
    const points = Array.from({ length: n + 1 }, (_, k): Stroke['points'][number] => {
      // Tremolio di 1 unità perpendicolare alla linea, a punti alterni; estremi puliti.
      const off = (k === 0 || k === n ? 0 : k % 2 ? 1 : -1) * Math.SQRT1_2
      const along = 100 + (300 * k) / n
      return [(along - off) / 1000, (along + off) / VBH, 0.5]
    })
    const out = shape(points)
    expect(gap(out[0], [100, 100])).toBeLessThan(0.1)
    expect(gap(out.at(-1)!, [400, 400])).toBeLessThan(0.1)
    for (const [x, y] of out) expect(Math.abs(y - x)).toBeLessThan(0.1)
  })

  it('rettangolo cominciato a metà di un lato: chiuso con 4 angoli retti', () => {
    const out = shape(draw([250, 100], [400, 104], [398, 300], [100, 297], [103, 100], [245, 101]))
    expect(out.at(-1)).toEqual(out[0])
    const c = corners(out).slice(0, -1)
    // Il primo punto è uno dei 4 angoli.
    expect(c).toHaveLength(4)
    c.forEach((q, i) => {
      const prev = c[(i + 3) % 4]
      const next = c[(i + 1) % 4]
      const cos = ((prev[0] - q[0]) * (next[0] - q[0]) + (prev[1] - q[1]) * (next[1] - q[1])) / (gap(q, prev) * gap(q, next))
      expect(Math.abs(cos)).toBeLessThan(0.01)
    })
  })

  it('triangolo', () => {
    const out = shape(draw([300, 100], [450, 350], [150, 350], [300, 100]))
    expect(out.at(-1)).toEqual(out[0])
    expect(corners(out)).toHaveLength(4)
  })

  it('cerchio: distanza costante dal centro', () => {
    const out = shape(oval(150, 150))
    expect(out.at(-1)).toEqual(out[0])
    const ring = out.slice(0, -1)
    const cx = ring.reduce((s, q) => s + q[0], 0) / ring.length
    const cy = ring.reduce((s, q) => s + q[1], 0) / ring.length
    const radii = ring.map((q) => gap([cx, cy], q))
    const mean = radii.reduce((s, r) => s + r, 0) / radii.length
    for (const r of radii) expect(Math.abs(r - mean)).toBeLessThanOrEqual(mean * 0.01)
  })

  it('ellisse 2:1', () => {
    const out = shape(oval(200, 100))
    expect(out.at(-1)).toEqual(out[0])
    const width = Math.max(...out.map((q) => q[0])) - Math.min(...out.map((q) => q[0]))
    const height = Math.max(...out.map((q) => q[1])) - Math.min(...out.map((q) => q[1]))
    expect(width / height).toBeGreaterThan(1.7)
    expect(width / height).toBeLessThan(2.3)
  })

  it('freccia in un tratto: la punta compare due volte', () => {
    const out = shape(draw([100, 300], [400, 300], [350, 270], [400, 300], [350, 330]))
    const tip = out.filter((q) => gap(q, [400, 300]) < 3 && corners(out).includes(q))
    expect(tip).toHaveLength(2)
    expect(tip[0]).toEqual(tip[1])
  })

  it('«L»: spezzata di 2 segmenti', () => {
    const out = shape(draw([100, 100], [100, 350], [300, 350]))
    const c = corners(out)
    expect(c).toHaveLength(3)
    expect(gap(c[1], [100, 350])).toBeLessThan(3)
  })

  it('una parola scritta («mmmmm») resta com’è', () => {
    const zig = Array.from({ length: 21 }, (_, i): XY => [100 + i * 15, i % 2 ? 200 : 240])
    expect(recognizeShape(draw(...zig), VBH)).toBeNull()
  })

  it('un tratto di 10 unità resta com’è', () => {
    expect(recognizeShape(draw([100, 100], [110, 100]), VBH)).toBeNull()
  })
})

describe('mergeStraight', () => {
  const all = (p: P2[]) => p.map((_, i) => i)

  it('toglie prima la svolta minore e poi ricalcola: restano solo gli estremi', () => {
    const p: P2[] = [[0, 0], [100, 0], [200, 20], [300, 0], [400, 0]]
    expect(mergeStraight(p, all(p), 30, false)).toEqual([0, 4])
  })

  it('una spezzata con svolte di 90° resta intera', () => {
    const p: P2[] = [[0, 0], [100, 0], [100, 100], [200, 100], [200, 200]]
    expect(mergeStraight(p, all(p), 30, false)).toEqual(all(p))
  })
})
