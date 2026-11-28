import { describe, expect, it } from 'vitest'
import { MAX_FAVORITES, addFavorite, parseFavorites, removeFavorite, type PenFavorite } from './favorites'

const pen = (size: number): PenFavorite => ({ tool: 'pen', color: '--ink-blue', size })

describe('parseFavorites', () => {
  it('null o stringa danno una lista vuota', () => {
    expect(parseFavorites(null)).toEqual([])
    expect(parseFavorites('penna')).toEqual([])
  })

  it('scarta le voci rotte', () => {
    const hl: PenFavorite = { tool: 'highlighter', color: '--ink-hl-yellow', size: 24 }
    const broken = [null, 'x', {}, { tool: 'eraser', color: '--ink-blue', size: 5 }, { tool: 'pen', color: 3, size: 5 }, { tool: 'pen', color: '--ink-blue', size: '5' }]
    expect(parseFavorites([pen(5), ...broken, hl])).toEqual([pen(5), hl])
  })
})

describe('addFavorite', () => {
  it('un doppione lascia la lista invariata', () => {
    const list = [pen(2.5), pen(5)]
    expect(addFavorite(list, pen(2.5))).toEqual([pen(2.5), pen(5)])
  })

  it('la quinta toglie la più vecchia', () => {
    const list = [pen(1.5), pen(2.5), pen(5), pen(10)]
    const red: PenFavorite = { tool: 'pen', color: '--ink-red', size: 5 }
    const next = addFavorite(list, red)
    expect(next).toHaveLength(MAX_FAVORITES)
    expect(next).toEqual([pen(2.5), pen(5), pen(10), red])
  })
})

describe('removeFavorite', () => {
  it('toglie solo la voce indicata', () => {
    expect(removeFavorite([pen(1.5), pen(2.5), pen(5)], 1)).toEqual([pen(1.5), pen(5)])
  })
})
