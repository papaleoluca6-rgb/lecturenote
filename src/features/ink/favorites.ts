import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../db/schema'

export interface PenFavorite {
  tool: 'pen' | 'highlighter'
  color: string
  size: number
}

export const MAX_FAVORITES = 4
const KEY = 'ink.favorites'

function isFavorite(v: unknown): v is PenFavorite {
  if (!v || typeof v !== 'object') return false
  const f = v as Partial<PenFavorite>
  return (f.tool === 'pen' || f.tool === 'highlighter') && typeof f.color === 'string' && Number.isFinite(f.size)
}

/** Valore letto dalle impostazioni → lista valida (scarta voci rotte). */
export function parseFavorites(v: unknown): PenFavorite[] {
  return Array.isArray(v) ? v.filter(isFavorite) : []
}

/** Aggiunge in fondo senza doppioni (stessi tool, color, size); se sono già 4 toglie la più vecchia. */
export function addFavorite(list: PenFavorite[], f: PenFavorite): PenFavorite[] {
  if (list.some((x) => x.tool === f.tool && x.color === f.color && x.size === f.size)) return list
  return [...list, f].slice(-MAX_FAVORITES)
}

export const removeFavorite = (list: PenFavorite[], i: number): PenFavorite[] => list.filter((_, j) => j !== i)

export const saveFavorites = (list: PenFavorite[]) => db.settings.put({ key: KEY, value: list })

/** Preferiti salvati (si aggiornano da soli). */
export function useFavorites(): PenFavorite[] {
  const x = useLiveQuery(() => db.settings.get(KEY))
  return parseFavorites(x?.value)
}
