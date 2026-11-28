import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState } from 'react'
import { db, type Id, type InkPage, type Paper as PaperKind, type Sec } from '../../db/schema'
import { BLANK_H, BLANK_W, addBlankPage, blankPages, deletePage, setPaper } from './data'
import { InkLayer } from './InkLayer'
import { enterLesson } from './toolStore'
import './ink.css'
import './notebook.css'
import { Icon } from '../../lib/Icon'
import { readLessonView, useLessonView } from '../../lib/lessonView'
import { useFullscreen } from '../../lib/useFullscreen'
import { useZoom } from '../../lib/useZoom'

const PAPERS: PaperKind[] = ['blank', 'lines', 'grid']
const PAPER_NAME: Record<PaperKind, string> = { blank: 'bianco', lines: 'a righe', grid: 'a quadretti' }

/** Dimensione della pagina adattata al riquadro (contain). */
function useFit(ref: React.RefObject<HTMLDivElement | null>) {
  const [fit, setFit] = useState<{ w: number; h: number }>()
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const update = () => {
      const k = Math.max(0, Math.min((el.clientWidth - 16) / BLANK_W, (el.clientHeight - 16) / BLANK_H))
      setFit({ w: Math.floor(BLANK_W * k), h: Math.floor(BLANK_H * k) })
    }
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref])
  return fit
}

const nextPaper = (p: PaperKind = 'blank') => PAPERS[(PAPERS.indexOf(p) + 1) % PAPERS.length]

function Paper({ lessonId, page, now, zoom }: { lessonId: Id; page: InkPage; now: () => Sec; zoom: ReturnType<typeof useZoom> }) {
  const stageRef = useRef<HTMLDivElement>(null)
  const fit = useFit(stageRef)
  return (
    <div ref={stageRef} className={`ink-stage${zoom.zoomed ? ' zoomed' : ''}`} {...zoom.handlers}>
      {fit && (
        <div className={`ink-paper ${page.paper ?? 'blank'}`} style={{ width: fit.w, height: fit.h, ...zoom.style }}>
          <InkLayer key={page.id} lessonId={lessonId} target={{ pageId: page.id }} width={BLANK_W} height={BLANK_H} now={now} />
        </div>
      )}
    </div>
  )
}

interface Props {
  lessonId: Id
  now: () => Sec
  /** Tocco sul chip «Slide n»: l'app mostra quella slide. */
  onOpenSlide?: (slideId: Id) => void
}

/** Pagine bianche per scrivere a mano, una dopo l'altra. */
export function NotebookPanel({ lessonId, now, onOpenSlide }: Props) {
  const pages = useLiveQuery(() => blankPages(lessonId), [lessonId])
  // Aprendo un'altra lezione, «Annulla» e «Ripeti» non devono toccare i tratti di quella di prima.
  useEffect(() => enterLesson(lessonId), [lessonId])
  const [currentId, setCurrentId] = useLessonView<Id>(lessonId, 'page')
  const list = pages ?? []
  const found = list.findIndex((p) => p.id === currentId)
  const index = found >= 0 ? found : list.length - 1
  const page = list[index]

  const zoom = useZoom((dir) => {
    const next = list[index + dir]
    if (next) setCurrentId(next.id)
  })
  // Cambiando pagina lo zoom riparte da «adattato» (qui non c'è un key che rimonti, come per le slide).
  const [zoomPage, setZoomPage] = useState(page?.id)
  if (page?.id !== zoomPage) {
    setZoomPage(page?.id)
    zoom.reset()
  }
  const rootRef = useRef<HTMLElement>(null)
  const [full, toggleFull] = useFullscreen(rootRef)

  // Slide collegata alla pagina; il numero è la posizione nella lezione, come nel viewer. Eliminata: niente chip.
  const slideRef = page?.slideRef
  const link = useLiveQuery(async () => {
    const slide = slideRef ? await db.slides.get(slideRef) : undefined
    if (!slide) return undefined
    const before = await db.slides.where('[lessonId+page]').between([lessonId, -Infinity], [lessonId, slide.page]).count()
    return { id: slide.id, n: before + 1 }
  }, [lessonId, slideRef])
  // Appena cambiata pagina la query può avere ancora la slide di quella di prima.
  const chip = link && link.id === slideRef ? link : undefined

  const add = async () => setCurrentId(await addBlankPage(lessonId, readLessonView(lessonId, 'slide')))
  const remove = async () => {
    const written = page && (page.strokes.length > 0 || page.texts?.some((t) => t.text.trim()))
    if (!page || (written && !confirm('Eliminare questa pagina e quello che c’è scritto?'))) return
    // Senza pagine il riquadro sparisce: lo schermo intero va chiuso prima, o la pagina nuova ci riapparirebbe.
    if (full && list.length === 1) toggleFull()
    await deletePage(page.id)
    setCurrentId(list[index - 1]?.id ?? list[index + 1]?.id)
  }

  const paperLabel = `Foglio: ${PAPER_NAME[page?.paper ?? 'blank']}. Tocca per cambiarlo`

  if (pages && !page)
    return (
      <div className="ui-empty">
        <Icon name="pen" size={32} />
        <p>Pagine bianche per scrivere con la penna, legate al momento della lezione.</p>
        <button className="ui-btn primary" onClick={() => void add()}><Icon name="plus" /> Nuova pagina</button>
      </div>
    )

  return (
    <section ref={rootRef} className={`ink-nb${full ? ' full' : ''}`} aria-label="Pagine bianche">
      {page && <Paper lessonId={lessonId} page={page} now={now} zoom={zoom} />}
      <div className="ink-nav">
        <button className="ui-btn icon-only" disabled={index <= 0} onClick={() => setCurrentId(list[index - 1].id)} aria-label="Pagina precedente" title="Pagina precedente"><Icon name="prev" /></button>
        <span className="ink-count mono">{list.length ? `${index + 1} / ${list.length}` : ''}</span>
        <button className="ui-btn icon-only" disabled={index >= list.length - 1} onClick={() => setCurrentId(list[index + 1].id)} aria-label="Pagina successiva" title="Pagina successiva"><Icon name="next" /></button>
        <span className="ink-nav-sep" aria-hidden />
        <button className="ui-btn" onClick={() => void add()} title="Aggiungi una pagina in fondo"><Icon name="plus" /> Pagina</button>
        <button className="ui-btn icon-only" disabled={!page} onClick={() => page && void setPaper(page.id, nextPaper(page.paper))} aria-label={paperLabel} title={paperLabel}>
          <Icon name="grid" />
        </button>
        <button className="ui-btn icon-only" disabled={!page} onClick={() => void remove()} aria-label="Elimina pagina" title="Elimina pagina"><Icon name="trash" /></button>
        {/* Chip e «Adatta» compaiono e spariscono: stanno in fondo, così le frecce non si spostano. */}
        {chip && (
          <button
            className="ui-btn"
            onClick={() => {
              // La scheda Slide non si vedrebbe sotto lo schermo intero.
              if (full) toggleFull()
              onOpenSlide?.(chip.id)
            }}
            title="Vai alla slide che seguivi quando hai aggiunto la pagina"
          >
            <Icon name="slides" /> Slide {chip.n}
          </button>
        )}
        {zoom.zoomed && <button className="ui-btn icon-only" onClick={zoom.reset} aria-label="Adatta: torna alla pagina intera" title="Adatta: torna alla pagina intera"><Icon name="shrink" /></button>}
        <button className="ui-btn icon-only" aria-pressed={full} onClick={toggleFull} aria-label={full ? 'Esci dallo schermo intero' : 'Schermo intero'} title={full ? 'Esci dallo schermo intero' : 'Schermo intero: solo la pagina'}>
          <Icon name={full ? 'shrink' : 'expand'} />
        </button>
      </div>
    </section>
  )
}
