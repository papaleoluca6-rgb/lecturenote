import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HoldStill } from './holdStill'

describe('HoldStill', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  const start = () => {
    const onHold = vi.fn()
    const hold = new HoldStill(onHold)
    hold.feed(100, 100)
    return { onHold, hold }
  }

  it('fermo 600 ms: una sola chiamata', () => {
    const { onHold, hold } = start()
    vi.advanceTimersByTime(599)
    expect(onHold).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(onHold).toHaveBeenCalledTimes(1)
    hold.feed(101, 100)
    vi.advanceTimersByTime(2000)
    expect(onHold).toHaveBeenCalledTimes(1)
  })

  it('un movimento di 3 px non riavvia il timer', () => {
    const { onHold, hold } = start()
    vi.advanceTimersByTime(400)
    hold.feed(103, 100)
    vi.advanceTimersByTime(200)
    expect(onHold).toHaveBeenCalledTimes(1)
  })

  it('un movimento di 20 px fa ripartire il timer', () => {
    const { onHold, hold } = start()
    vi.advanceTimersByTime(400)
    hold.feed(120, 100)
    vi.advanceTimersByTime(200)
    expect(onHold).not.toHaveBeenCalled()
    vi.advanceTimersByTime(400)
    expect(onHold).toHaveBeenCalledTimes(1)
  })

  it('stop annulla il timer', () => {
    const { onHold, hold } = start()
    hold.stop()
    vi.advanceTimersByTime(2000)
    expect(onHold).not.toHaveBeenCalled()
  })
})
