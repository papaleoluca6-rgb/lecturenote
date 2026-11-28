import { describe, expect, it } from 'vitest'
import type { Stroke } from '../../db/schema'
import { insidePolygon, lassoSelect, moveStrokes, recolorStrokes, scaleStrokes, selectionBox } from './lasso'

// Pagina quadrata: vbH = VB_W = 1000, così x e y normalizzati hanno la stessa scala.
const VBH = 1000

const pen = (id: string, points: [number, number][]): Stroke => ({
  points: points.map(([x, y]) => [x, y, 0.7]),
  color: '#000',
  size: 4,
  tool: 'pen',
  ts: 3,
  id,
})

const square: [number, number][] = [[0.1, 0.1], [0.5, 0.1], [0.5, 0.5], [0.1, 0.5]]
const a = pen('a', [[0.2, 0.2], [0.3, 0.3]])
const b = pen('b', [[0.4, 0.2], [0.4, 0.4]])
const c = pen('c', [[0.7, 0.7], [0.8, 0.8]])

describe('lassoSelect', () => {
  it('due tratti dentro su tre', () => {
    expect(lassoSelect(square, [a, b, c], VBH)).toEqual(['a', 'b'])
  })

  it('metà dentro sì, 40% no', () => {
    const half = pen('meta', [[0.2, 0.3], [0.3, 0.3], [0.7, 0.3], [0.8, 0.3]])
    const less = pen('meno', [[0.2, 0.4], [0.3, 0.4], [0.7, 0.4], [0.8, 0.4], [0.9, 0.4]])
    expect(lassoSelect(square, [half, less], VBH)).toEqual(['meta'])
  })

  it('meno di 3 punti di contorno: niente', () => {
    expect(lassoSelect([[0, 0], [1, 1]], [a], VBH)).toEqual([])
  })

  it('pari/dispari: punto dentro e fuori', () => {
    const poly: [number, number][] = [[0, 0], [10, 0], [10, 10], [0, 10]]
    expect(insidePolygon(5, 5, poly)).toBe(true)
    expect(insidePolygon(15, 5, poly)).toBe(false)
  })
})

describe('trasformazioni', () => {
  it('moveStrokes oltre il bordo destro si ferma con x1 = 1, senza toccare gli originali', () => {
    const before = structuredClone([a, b])
    const moved = moveStrokes([a, b], 2, 0, VBH)
    expect(moved[1].points[0][0]).toBe(1)
    expect(moved[1].points[0][1]).toBe(0.2)
    expect([a, b]).toEqual(before)
  })

  it('moveStrokes: punti su x = 0 e dx = 0 restano dove sono', () => {
    const edge = pen('bordo', [[0, 0.2], [0.1, 0.3]])
    expect(moveStrokes([edge], 0, 0, VBH)[0].points).toEqual(edge.points)
  })

  it('moveStrokes: selezione larga quanto la pagina, nessuno spostamento in x', () => {
    const wide = pen('largo', [[0, 0.2], [1, 0.3]])
    expect(moveStrokes([wide], 0.2, 0, VBH)[0].points).toEqual(wide.points)
  })

  it('selectionBox di un tratto sul bordo resta nella pagina', () => {
    expect(selectionBox([pen('bordo', [[0, 0], [1, 1]])], VBH)).toEqual([0, 0, 1, 1])
  })

  it('scaleStrokes k = 2: distanze dall’origine e size raddoppiate', () => {
    const [out] = scaleStrokes([a], 0.1, 0.1, 2)
    expect(out.points).toEqual([[0.3, 0.3, 0.7], [0.5, 0.5, 0.7]])
    expect(out.size).toBe(8)
    expect(a.size).toBe(4)
  })

  it('scaleStrokes limita k, size e coordinate', () => {
    const [big] = scaleStrokes([c], 0, 0, 100)
    expect(big.size).toBe(20)
    expect(big.points[0]).toEqual([1, 1, 0.7])
    expect(scaleStrokes([{ ...a, size: 1 }], 0, 0, 0.01)[0].size).toBe(0.5)
  })

  it('recolorStrokes cambia solo colore e id', () => {
    const [out] = recolorStrokes([a], '#f00')
    expect(out).toEqual({ ...a, color: '#f00', id: out.id })
    expect(a.color).toBe('#000')
  })

  it('ogni copia ha un id nuovo', () => {
    const copies = [...moveStrokes([a, b], 0.1, 0.1, VBH), ...scaleStrokes([a, b], 0, 0, 1), ...recolorStrokes([a, b], '#f00')]
    const ids = new Set(['a', 'b', ...copies.map((s) => s.id)])
    expect(ids.size).toBe(2 + copies.length)
  })
})
