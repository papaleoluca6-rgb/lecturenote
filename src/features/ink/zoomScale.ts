import { ERASER_R } from './freehand'

/** Spessore minimo salvato (unità VB): sotto non si vede più. */
export const MIN_SIZE = 0.5

/** Uno zoom nullo, negativo o non finito vale 1: mai spessori infiniti o NaN. */
const safeScale = (scale: number) => (Number.isFinite(scale) && scale > 0 ? scale : 1)

/** Zoom a schermo del livello: larghezza vista / larghezza senza transform del genitore. 1 se non misurabile. */
export function screenScale(el: Element): number {
  const rect = el.getBoundingClientRect()
  // offsetWidth ignora il transform, getBoundingClientRect no
  const base = (el.parentElement as HTMLElement | null)?.offsetWidth
  if (!base || !rect.width) return 1
  return Math.min(8, Math.max(0.25, rect.width / base))
}

/** Spessore da salvare perché a schermo sembri `base` (S01). */
export const scaledSize = (base: number, scale: number): number =>
  Math.max(MIN_SIZE, Math.round((base / safeScale(scale)) * 100) / 100)

/** Raggio della gomma in unità VB allo zoom dato (S03). */
export const eraserRadius = (scale: number): number => ERASER_R / safeScale(scale)
