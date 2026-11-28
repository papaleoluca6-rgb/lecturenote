import { useLayoutEffect, useRef } from 'react'
import type { Box } from './freehand'
import { screenScale } from './zoomScale'

/** Margine a schermo, oltre all'altezza della barra, per metterla sopra il riquadro. */
const GAP_ABOVE = 8
/** Distanza a schermo della barra sotto il riquadro: i 44px della maniglia più 4. */
const GAP_BELOW = 48
/** Distanza a schermo dal bordo alto quando la barra non sta né sopra né sotto. */
const GAP_INSIDE = 4

/** Parte visibile a schermo: la pagina tagliata dal primo antenato che ritaglia (se no dalla finestra). */
function visibleRect(el: Element, page: DOMRect) {
  let clip = el.parentElement
  while (clip && getComputedStyle(clip).overflow === 'visible') clip = clip.parentElement
  const c = clip?.getBoundingClientRect() ?? new DOMRect(0, 0, window.innerWidth, window.innerHeight)
  return {
    left: Math.max(page.left, c.left),
    top: Math.max(page.top, c.top),
    right: Math.min(page.right, c.right),
    bottom: Math.min(page.bottom, c.bottom),
  }
}

/** Sopra il riquadro, se no sotto, se no in alto, sempre dentro la parte visibile della pagina (anche quando
    il riquadro ne è fuori). La barra non si ingrandisce: `offsetWidth`/`offsetHeight` sono misure a schermo. */
function placeBar(layer: HTMLElement, bar: HTMLElement, [x0, y0, , y1]: Box) {
  const page = layer.getBoundingClientRect()
  const vis = visibleRect(layer, page)
  const scale = screenScale(layer)
  // Prima di misurare: più stretta della parte visibile, così i bottoni vanno a capo.
  bar.style.maxWidth = `${vis.right - vis.left - 2 * GAP_INSIDE}px`
  const height = bar.offsetHeight
  const boxTop = page.top + y0 * page.height
  const boxBottom = page.top + y1 * page.height
  const above = boxTop - vis.top >= height + GAP_ABOVE
  const below = vis.bottom - boxBottom >= height + GAP_BELOW
  const wanted = above ? boxTop - height : below ? boxBottom + GAP_BELOW : vis.top + GAP_INSIDE
  // Con intervallo vuoto vince il limite alto.
  const top = Math.max(vis.top + GAP_INSIDE, Math.min(wanted, vis.bottom - height - GAP_INSIDE))
  const maxLeft = vis.right - bar.offsetWidth
  const left = maxLeft < vis.left ? vis.left + GAP_INSIDE : Math.max(vis.left, Math.min(page.left + x0 * page.width, maxLeft))
  // da px a schermo a px di layout della pagina
  bar.style.top = above ? '' : `${(top - page.top) / scale}px`
  bar.style.bottom = above ? `calc(100% - ${(top + height - page.top) / scale}px)` : ''
  bar.style.left = `${(left - page.left) / scale}px`
  bar.style.transformOrigin = above ? 'left bottom' : 'left top'
}

/** Barra e maniglia del lazo: misura fissa a schermo (`--ink-unzoom`) e posizione della barra. */
export function useSelectionChrome(shown: boolean, box: Box) {
  const layerRef = useRef<HTMLDivElement>(null)
  const barRef = useRef<HTMLDivElement>(null)

  const place = () => {
    if (layerRef.current && barRef.current) placeBar(layerRef.current, barRef.current, box)
  }
  const placeRef = useRef(place)
  useLayoutEffect(() => {
    placeRef.current = place
    place()
  })

  // Zoom e spostamento della pagina non passano da React: finché c'è una selezione si rilegge a ogni frame.
  useLayoutEffect(() => {
    const layer = layerRef.current
    if (!shown || !layer) return
    let frame = 0
    /** Zoom a schermo già compensato. */
    let done = 1
    const tick = () => {
      const scale = screenScale(layer)
      if (Math.abs(scale / done - 1) > 0.01) {
        done = scale
        layer.style.setProperty('--ink-unzoom', String(1 / scale))
      }
      placeRef.current()
      frame = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(frame)
  }, [shown])

  return { layerRef, barRef }
}
