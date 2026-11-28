import { SIZES } from './freehand'

// Nomi dei token di colore di global.css, condivisi da barra e penne preferite.
export const PEN_COLORS = ['--ink-black', '--ink-blue', '--ink-red', '--ink-green', '--ink-purple', '--ink-orange']
export const HL_COLORS = ['--ink-hl-yellow', '--ink-hl-green', '--ink-hl-pink', '--ink-hl-blue']
export const COLOR_NAME: Record<string, string> = {
  '--ink-black': 'nero',
  '--ink-blue': 'blu',
  '--ink-red': 'rosso',
  '--ink-green': 'verde',
  '--ink-purple': 'viola',
  '--ink-orange': 'arancione',
  '--ink-hl-yellow': 'giallo',
  '--ink-hl-green': 'verde',
  '--ink-hl-pink': 'rosa',
  '--ink-hl-blue': 'azzurro',
}

/** Spessore → nome (l'inverso di `SIZES`). */
export const SIZE_NAME: Record<number, string> = Object.fromEntries(Object.entries(SIZES).map(([name, size]) => [size, name]))
