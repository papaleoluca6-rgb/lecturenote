import { describe, expect, it } from 'vitest'
import type { Stroke } from '../../db/schema'
import { cutStroke } from './eraseSplit'

// Pagina quadrata: vbH = VB_W = 1000, così x e y normalizzati hanno la stessa scala.
const VBH = 1000
const R = 10

const pen = (points: [number, number][]): Stroke => ({
  points: points.map(([x, y]) => [x, y, 0.5]),
  color: '#000',
  size: 4,
  tool: 'pen',
  ts: 7,
  id: 'originale',
})

const line = pen([[0.1, 0.5], [0.9, 0.5]])

describe('cutStroke', () => {
  it('gomma ferma a metà linea: due pezzi', () => {
    const out = cutStroke(line, [0.5, 0.5], [0.5, 0.5], VBH, R)!
    expect(out).toHaveLength(2)
    expect(out[0].points.at(-1)![0]).toBeLessThanOrEqual(0.5 - 0.012)
    expect(out[1].points[0][0]).toBeGreaterThanOrEqual(0.5 + 0.012)
  })

  it('gomma lontana: null', () => {
    expect(cutStroke(line, [0.5, 0.9], [0.5, 0.9], VBH, R)).toBeNull()
  })

  it('gomma sull’estremo sinistro: un pezzo solo, accorciato', () => {
    const out = cutStroke(line, [0.1, 0.5], [0.1, 0.5], VBH, R)!
    expect(out).toHaveLength(1)
    expect(out[0].points[0][0]).toBeGreaterThan(0.112)
  })

  it('tratto corto tutto sotto la gomma: []', () => {
    expect(cutStroke(pen([[0.5, 0.5], [0.505, 0.5]]), [0.5, 0.5], [0.5, 0.5], VBH, R)).toEqual([])
  })

  it('passaggio veloce che attraversa la linea: due pezzi', () => {
    expect(cutStroke(line, [0.5, 0.3], [0.5, 0.7], VBH, R)).toHaveLength(2)
  })

  it('i pezzi non hanno id e conservano color, size, tool, ts', () => {
    const out = cutStroke(line, [0.5, 0.5], [0.5, 0.5], VBH, R)!
    for (const piece of out) {
      expect(piece).not.toHaveProperty('id')
      expect(piece).toMatchObject({ color: '#000', size: 4, tool: 'pen', ts: 7 })
    }
  })
})
