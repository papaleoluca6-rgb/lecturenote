import { useEffect, useRef } from 'react'
import { Icon } from '../../lib/Icon'
import { COLOR_NAME, SIZE_NAME } from './colors'
import { addFavorite, removeFavorite, saveFavorites, useFavorites, type PenFavorite } from './favorites'
import { getTool, inkSaved, setTool, useInkTool } from './toolStore'

const HOLD_MS = 600

function save(list: PenFavorite[]) {
  saveFavorites(list).then(
    () => inkSaved(),
    (err) => inkSaved(err),
  )
}

function apply(f: PenFavorite) {
  setTool({ tool: f.tool, color: f.color, size: f.size, ...(f.tool === 'pen' ? { penColor: f.color, penSize: f.size } : { hlColor: f.color }) })
}

/** Penne preferite: tocco = applica, tieni premuto = togli; la stella salva la penna attuale. */
export function PenFavorites() {
  const list = useFavorites()
  const { tool } = useInkTool()
  const timer = useRef<number | undefined>(undefined)
  /** La pressione lunga è scattata: il «click» che segue non deve applicare la penna. */
  const held = useRef(false)

  const cancel = () => window.clearTimeout(timer.current)
  useEffect(() => cancel, [])

  const hold = (i: number) => {
    cancel()
    held.current = false
    timer.current = window.setTimeout(() => {
      held.current = true
      if (confirm('Togliere questa penna dai preferiti?')) save(removeFavorite(list, i))
    }, HOLD_MS)
  }

  return (
    <>
      {list.map((f, i) => {
        const d = Math.min(28, f.size * 1.6 + 6)
        const label = `Penna preferita: ${f.tool === 'pen' ? 'penna' : 'evidenziatore'} ${COLOR_NAME[f.color]}${f.tool === 'pen' ? ' ' + (SIZE_NAME[f.size] ?? '') : ''}. Tieni premuto per toglierla`
        return (
          <button
            key={`${f.tool} ${f.color} ${f.size}`}
            className="ui-btn icon-only ink-btn"
            aria-label={label}
            title={label}
            onPointerDown={() => hold(i)}
            onPointerUp={cancel}
            onPointerLeave={cancel}
            onPointerCancel={cancel}
            onClick={() => {
              if (!held.current) apply(f)
              held.current = false
            }}
          >
            <span className={f.tool === 'highlighter' ? 'ink-fav hl' : 'ink-fav'} style={{ background: `var(${f.color})`, width: d, height: d }} />
          </button>
        )
      })}
      <button
        className="ui-btn icon-only ink-btn"
        disabled={tool !== 'pen' && tool !== 'highlighter'}
        aria-label="Salva la penna attuale nei preferiti"
        title="Salva la penna attuale nei preferiti"
        onClick={() => {
          const t = getTool()
          if (t.tool === 'pen' || t.tool === 'highlighter') save(addFavorite(list, { tool: t.tool, color: t.color, size: t.size }))
        }}
      >
        <Icon name="star" />
      </button>
    </>
  )
}
