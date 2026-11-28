import { describe, expect, it } from 'vitest'
import type { Stroke } from '../../db/schema'
import { scribbleTargets } from './scribble'

// Pagina quadrata: vbH = VB_W = 1000, così x e y normalizzati hanno la stessa scala.
const VBH = 1000

const pen = (id: string, points: [number, number][]): Stroke => ({
  points: points.map(([x, y]) => [x, y, 0.5]),
  color: '#000',
  size: 4,
  tool: 'pen',
  ts: 0,
  id,
})

// «Parola»: tre tratti brevi.
const word = [
  pen('a', [[0.22, 0.5], [0.24, 0.52], [0.26, 0.5]]),
  pen('b', [[0.28, 0.5], [0.3, 0.52], [0.32, 0.5]]),
  pen('c', [[0.34, 0.5], [0.36, 0.52], [0.38, 0.5]]),
]

// Zig-zag orizzontale con 6 punte sopra la parola.
const zigzag = pen('z', [[0.2, 0.495], [0.4, 0.501], [0.2, 0.507], [0.4, 0.513], [0.2, 0.519], [0.4, 0.525]])

// «mmmm»: y su e giù 8 volte mentre x avanza.
const mmmm = pen('m', Array.from({ length: 10 }, (_, i): [number, number] => [0.6 + i * 0.01, i % 2 ? 0.8 : 0.85]))

describe('scribbleTargets', () => {
  it('zig-zag sopra una parola: cancella i 3 tratti, non se stesso', () => {
    expect(scribbleTargets(zigzag, [...word, zigzag], VBH)).toEqual(['a', 'b', 'c'])
  })

  it('cominciato verso destra o verso sinistra: stesso numero di inversioni', () => {
    // Il conteggio si vede sulla soglia di 4: con 3 inversioni resta un tratto, con 4 cancella, in entrambi i versi.
    const zig = (n: number, from: number, to: number) =>
      pen('v', Array.from({ length: n }, (_, i): [number, number] => [i % 2 ? to : from, 0.495 + i * 0.006]))
    for (const [from, to] of [[0.2, 0.4], [0.4, 0.2]]) {
      expect(scribbleTargets(zig(5, from, to), word, VBH)).toEqual([])
      expect(scribbleTargets(zig(6, from, to), word, VBH)).toEqual(['a', 'b', 'c'])
    }
  })

  it('zig-zag senza tratti sotto: resta un tratto', () => {
    expect(scribbleTargets(zigzag, [], VBH)).toEqual([])
  })

  it('«mmmm» lontano da altri tratti: resta scrittura', () => {
    expect(scribbleTargets(mmmm, word, VBH)).toEqual([])
    // È la mancanza di bersagli a salvarlo: con un tratto sotto cancellerebbe.
    expect(scribbleTargets(mmmm, [pen('sotto', [[0.62, 0.82], [0.66, 0.83]])], VBH)).toEqual(['sotto'])
  })

  it('linea dritta sopra una parola: nessuna inversione', () => {
    expect(scribbleTargets(pen('l', [[0.2, 0.51], [0.3, 0.51], [0.4, 0.51]]), word, VBH)).toEqual([])
  })

  it('tratto che esce per metà dal riquadro: non è un bersaglio', () => {
    const long = pen('lungo', [[0.25, 0.51], [0.3, 0.51], [0.35, 0.51], [0.6, 0.51], [0.7, 0.51], [0.8, 0.51]])
    expect(scribbleTargets(zigzag, [...word, long], VBH)).toEqual(['a', 'b', 'c'])
  })
})
