import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Stroke } from '../../db/schema'
import { removeStrokes, replaceStrokes, restoreStrokes } from './data'
import { applyOp } from './history'
import type { InkOp } from './toolStore'

// Niente IndexedDB nei test: i salvataggi si registrano soltanto.
vi.mock('./data', () => ({
  pageExists: vi.fn(async () => true),
  removeStrokes: vi.fn(async () => []),
  replaceStrokes: vi.fn(async () => []),
  restoreStrokes: vi.fn(async () => {}),
}))

const stroke = (id: string): Stroke => ({ id, tool: 'pen', color: '#000', size: 5, ts: 0, points: [[0.1, 0.1, 0.5]] })
const op = (kind: InkOp['kind'], added?: Stroke[]): InkOp => ({ lessonId: 'l', pageId: 'p', kind, strokes: [stroke('a'), stroke('b')], added })

beforeEach(() => vi.clearAllMocks())

describe('applyOp', () => {
  it('replace avanti: toglie i vecchi e mette i nuovi', async () => {
    const added = [stroke('c')]
    await applyOp(op('replace', added), true)
    expect(replaceStrokes).toHaveBeenCalledExactlyOnceWith('p', new Set(['a', 'b']), added)
  })

  it('replace indietro: toglie i nuovi e rimette i vecchi', async () => {
    const o = op('replace', [stroke('c')])
    await applyOp(o, false)
    expect(replaceStrokes).toHaveBeenCalledExactlyOnceWith('p', new Set(['c']), o.strokes)
  })

  it('add avanti: rimette i tratti', async () => {
    const o = op('add')
    await applyOp(o, true)
    expect(restoreStrokes).toHaveBeenCalledExactlyOnceWith('p', o.strokes)
    expect(removeStrokes).not.toHaveBeenCalled()
  })

  it('erase avanti: toglie i tratti', async () => {
    await applyOp(op('erase'), true)
    expect(removeStrokes).toHaveBeenCalledExactlyOnceWith('p', new Set(['a', 'b']))
    expect(restoreStrokes).not.toHaveBeenCalled()
  })
})
