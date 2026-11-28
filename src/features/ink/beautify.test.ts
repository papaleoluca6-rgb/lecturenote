import { describe, expect, it } from 'vitest'
import type { Stroke } from '../../db/schema'
import { tidyHandwriting } from './beautify'
import { strokeBox } from './freehand'

// Pagina quadrata: vbH = VB_W = 1000; i punti dei test sono scritti in unità VB.
const VBH = 1000

const pen = (id: string, points: [number, number][]): Stroke => ({
  points: points.map(([x, y]) => [x / 1000, y / 1000, 0.7]),
  color: '#000',
  size: 4,
  tool: 'pen',
  ts: 3,
  id,
})

/** Asta verticale alta `h`, con l'angolo in alto a sinistra in (x, y), ruotata di `deg` attorno a (100, 300). */
function bar(id: string, x: number, y: number, h: number, deg = 0, w = 10): Stroke {
  const a = (deg * Math.PI) / 180
  const points = [0, 0.25, 0.5, 0.75, 1].map((t): [number, number] => {
    const dx = x + w * t - 100
    const dy = y + h * t - 300
    return [100 + dx * Math.cos(a) - dy * Math.sin(a), 300 + dx * Math.sin(a) + dy * Math.cos(a)]
  })
  return pen(id, points)
}

/** Angolo in gradi della retta dei minimi quadrati su tutti i punti. */
function slope(strokes: Stroke[]): number {
  const all = strokes.flatMap((s) => s.points)
  const mx = all.reduce((a, p) => a + p[0], 0) / all.length
  const my = all.reduce((a, p) => a + p[1], 0) / all.length
  const sxy = all.reduce((a, p) => a + (p[0] - mx) * (p[1] - my), 0)
  const sxx = all.reduce((a, p) => a + (p[0] - mx) ** 2, 0)
  return (Math.atan(sxy / sxx) * 180) / Math.PI
}

const meanY = (strokes: Stroke[]) => {
  const all = strokes.flatMap((s) => s.points)
  return all.reduce((a, p) => a + p[1], 0) / all.length
}

/** Tre «parole» di due tratti ciascuna sulla stessa riga. */
const threeWords = (deg: number, h: number, xs: number[]) => xs.map((x, i) => bar(`s${i}`, x, 300, h, deg))

describe('tidyHandwriting', () => {
  it('riga inclinata di 8°: dopo è dritta', () => {
    const row = threeWords(8, 60, [100, 115, 175, 190, 250, 265])
    expect(slope(row)).toBeGreaterThan(6)
    expect(Math.abs(slope(tidyHandwriting(row, VBH)))).toBeLessThan(1)
  })

  it('riga inclinata di 30°: non ruota', () => {
    const row = threeWords(30, 100, [100, 112, 170, 182, 240, 252])
    expect(slope(row)).toBeGreaterThan(15)
    const out = tidyHandwriting(row, VBH)
    // Senza rotazione le y sono quelle della sola levigatura (gli spazi spostano solo le x).
    out.forEach((s, i) => expect(s.points.map((p) => p[1])).toEqual(tidyHandwriting([row[i]], VBH)[0].points.map((p) => p[1])))
  })

  it('spazi 10 e 40 diventano uguali, la prima parola non si sposta', () => {
    // Parole di due aste verticali (larghe 8, alte 16): spazi 10 e 40. Aste verticali: la riga non ruota.
    const row = [100, 108, 118, 126, 166, 174].map((x, i) => bar(`s${i}`, x, 300, 16, 0, 0))
    const out = tidyHandwriting(row, VBH)
    const boxes = out.map(strokeBox)
    const first = (boxes[2][0] - boxes[1][2]) * 1000
    const second = (boxes[4][0] - boxes[3][2]) * 1000
    expect(first).toBeCloseTo(25, 1)
    expect(second).toBeCloseTo(25, 1)
    expect(boxes[0][0]).toBeCloseTo(0.1, 5)
    expect(boxes[1][2]).toBeCloseTo(0.108, 5)
  })

  it('due righe distanti restano due righe', () => {
    const top = [bar('a', 100, 100, 30), bar('b', 130, 102, 30)]
    const bottom = [bar('c', 100, 400, 30), bar('d', 130, 402, 30)]
    const out = tidyHandwriting([...top, ...bottom], VBH)
    expect(meanY(out.slice(2)) - meanY(out.slice(0, 2))).toBeGreaterThan(0.25)
  })

  it('un tratto solo: solo levigato, estremi identici', () => {
    const s = pen('solo', [[100, 100], [120, 140], [140, 100]])
    const [out] = tidyHandwriting([s], VBH)
    expect(out.points[0]).toEqual(s.points[0])
    expect(out.points[2]).toEqual(s.points[2])
    expect(out.points[1]).toEqual([0.12, 0.12, 0.7])
  })

  it('stesso numero e ordine, id nuovi, coordinate in [0, 1], ingresso intatto', () => {
    // Ordine d'ingresso diverso da quello per riga e per x; il primo tratto tocca il bordo.
    const input = [bar('giu', 980, 990, 30), bar('destra', 200, 100, 30), bar('sinistra', 100, 100, 30)]
    input[1].color = '#f00'
    const copy = structuredClone(input)
    const out = tidyHandwriting(input, VBH)
    expect(out).toHaveLength(3)
    expect(out.map((s) => s.color)).toEqual(['#000', '#f00', '#000'])
    expect(new Set([...out, ...input].map((s) => s.id)).size).toBe(6)
    for (const [x, y, p] of out.flatMap((s) => s.points)) {
      expect(x).toBeGreaterThanOrEqual(0)
      expect(x).toBeLessThanOrEqual(1)
      expect(y).toBeGreaterThanOrEqual(0)
      expect(y).toBeLessThanOrEqual(1)
      expect(p).toBe(0.7)
    }
    expect(input).toEqual(copy)
  })

  it('ingresso vuoto', () => {
    expect(tidyHandwriting([], VBH)).toEqual([])
  })

  it('riga di un solo tratto verticale: non ruota e non dà NaN', () => {
    const vertical = pen('v', [[500, 600], [500, 620], [500, 640]])
    const out = tidyHandwriting([bar('a', 100, 100, 30), vertical], VBH)
    expect(out[1].points).toEqual(vertical.points)
  })

  it('riga di due tratti con le x tutte uguali: nessun NaN', () => {
    const upper = pen('su', [[500, 600], [500, 620], [500, 640]])
    const lower = pen('giu', [[500, 605], [500, 625], [500, 645]])
    const out = tidyHandwriting([upper, lower], VBH)
    expect(out.map((s) => s.points)).toEqual([upper.points, lower.points])
  })

  it('riga lunga 800 unità inclinata di 8°: resta una sola riga e dopo è dritta', () => {
    const row = Array.from({ length: 12 }, (_, i) => bar(`s${i}`, 100 + (i * 790) / 11, 300, 30, 8))
    expect(slope(row)).toBeGreaterThan(6)
    const out = tidyHandwriting(row, VBH)
    expect(Math.abs(slope(out))).toBeLessThan(1)
    // Se si spezzasse, ogni pezzo ruoterebbe per conto suo e resterebbero gli scalini.
    const centers = out.map((s) => (strokeBox(s)[1] + strokeBox(s)[3]) / 2)
    expect((Math.max(...centers) - Math.min(...centers)) * 1000).toBeLessThan(5)
  })

  it('riga di soli trattini piatti: H_riga vale 4, nessun NaN', () => {
    // Spazi 1, 10 e 30: con H_riga = 4 il primo (≤ 2) sta dentro una parola, gli altri due diventano 20.
    const xs = [100, 111, 131, 171]
    const row = xs.map((x, i) => pen(`d${i}`, [[x, 300], [x + 5, 300], [x + 10, 300]]))
    const boxes = tidyHandwriting(row, VBH).map(strokeBox)
    expect(boxes.flat().every(Number.isFinite)).toBe(true)
    expect(boxes.map((b) => Math.round(b[0] * 1000))).toEqual([100, 111, 141, 171])
  })

  it('spazi uguali che porterebbero la riga oltre x = 1: spazi invariati', () => {
    // Spazi 10, 40 e 40: con la mediana (40) l'ultima parola finirebbe a x = 1020.
    const row = [900, 910, 950, 990].map((x, i) => bar(`s${i}`, x, 300, 16, 0, 0))
    expect(tidyHandwriting(row, VBH).map((s) => s.points)).toEqual(row.map((s) => s.points))
  })
})
