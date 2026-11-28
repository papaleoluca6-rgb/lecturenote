import { describe, expect, it } from 'vitest'
import { eraserRadius, scaledSize, screenScale } from './zoomScale'

const fakeEl = (width: number, offsetWidth: number) =>
  ({ getBoundingClientRect: () => ({ width }), parentElement: { offsetWidth } }) as unknown as Element

describe('scaledSize', () => {
  it('divide lo spessore per lo zoom', () => {
    expect(scaledSize(5, 1)).toBe(5)
    expect(scaledSize(5, 2.5)).toBe(2)
  })

  it('non scende sotto il minimo', () => {
    expect(scaledSize(1.5, 4)).toBe(0.5)
  })

  it('tratta uno zoom non valido come 1', () => {
    expect(scaledSize(5, 0)).toBe(5)
  })
})

describe('eraserRadius', () => {
  it('si restringe con lo zoom', () => {
    expect(eraserRadius(2)).toBe(6)
  })
})

describe('screenScale', () => {
  it('misura vista / larghezza senza transform', () => {
    expect(screenScale(fakeEl(1800, 900))).toBe(2)
  })

  it('vale 1 se non misurabile', () => {
    expect(screenScale(fakeEl(1800, 0))).toBe(1)
  })

  it('limita lo zoom a 8', () => {
    expect(screenScale(fakeEl(100000, 100))).toBe(8)
  })
})
