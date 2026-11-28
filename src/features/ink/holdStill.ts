// «Penna ferma»: avvisa quando il puntatore non si muove per un po' (S09).
import { HOLD_MS, HOLD_TOL_PX } from './shapes'

/** Chiama onHold quando il puntatore resta entro `tolPx` dall'ultimo punto di riferimento per `ms` millisecondi. */
export class HoldStill {
  private onHold: () => void
  private ms: number
  private tolPx: number
  private ref: [number, number] | null = null
  private timer: ReturnType<typeof setTimeout> | undefined

  constructor(onHold: () => void, ms = HOLD_MS, tolPx = HOLD_TOL_PX) {
    this.onHold = onHold
    this.ms = ms
    this.tolPx = tolPx
  }

  /** Coordinate in px dello schermo. Il tremolio entro la tolleranza non riavvia il timer. */
  feed(x: number, y: number): void {
    if (this.ref && Math.hypot(x - this.ref[0], y - this.ref[1]) <= this.tolPx) return
    this.ref = [x, y]
    this.stop()
    this.timer = setTimeout(() => this.onHold(), this.ms)
  }

  stop(): void {
    clearTimeout(this.timer)
  }
}
