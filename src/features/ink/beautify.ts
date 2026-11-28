import { newId, type Stroke } from '../../db/schema'
import { type Box, strokeBox, VB_W } from './freehand'

type Point = Stroke['points'][number]

const LINE_GAP = 0.6
const MIN_H = 4
const MAX_ANGLE = (15 * Math.PI) / 180
const WORD_GAP = 0.5
const MIN_SPACE = 0.3

const r5 = (n: number) => Math.round(Math.min(1, Math.max(0, n)) * 100000) / 100000
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length

function median(v: number[]): number {
  const s = [...v].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

/** Tratto di lavoro: copia dei punti in unità VB, così l'ingresso non si tocca. */
interface Work {
  stroke: Stroke
  points: Point[]
}

const box = (w: Work): Box => strokeBox({ ...w.stroke, points: w.points })
const height = (w: Work) => box(w)[3] - box(w)[1]
const centerX = (w: Work) => (box(w)[0] + box(w)[2]) / 2
const centerY = (w: Work) => (box(w)[1] + box(w)[3]) / 2

/**
 * Righe di scrittura, costruite da sinistra a destra: ogni tratto si confronta con l'ultimo di ogni riga,
 * così una riga lunga e inclinata non si spezza.
 */
function splitLines(works: Work[]): Work[][] {
  const h = Math.max(MIN_H, median(works.map(height)))
  const lines: Work[][] = []
  for (const w of [...works].sort((a, b) => centerX(a) - centerX(b))) {
    const away = (line: Work[]) => Math.abs(centerY(w) - centerY(line[line.length - 1]))
    // La riga più vicina tra quelle abbastanza vicine.
    const [line] = lines.filter((l) => away(l) <= LINE_GAP * h).sort((a, b) => away(a) - away(b))
    if (line) line.push(w)
    else lines.push([w])
  }
  return lines
}

/** Ruota la riga attorno al baricentro per renderla orizzontale; oltre 15° è voluta e si lascia. */
function straighten(line: Work[]): void {
  const all = line.flatMap((w) => w.points)
  // Tutte le x uguali: la retta non esiste.
  if (line.length < 2 || all.every(([x]) => x === all[0][0])) return
  const cx = mean(all.map((p) => p[0]))
  const cy = mean(all.map((p) => p[1]))
  let sxy = 0
  let sxx = 0
  for (const [x, y] of all) {
    sxy += (x - cx) * (y - cy)
    sxx += (x - cx) ** 2
  }
  const angle = Math.atan(sxy / sxx)
  if (Math.abs(angle) > MAX_ANGLE) return
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  for (const w of line) {
    w.points = w.points.map(([x, y, p]): Point => [cx + (x - cx) * cos + (y - cy) * sin, cy - (x - cx) * sin + (y - cy) * cos, p])
  }
}

/** Stesso spazio (la mediana) tra le parole della riga; la prima parola resta dov'è. */
function evenSpaces(line: Work[]): void {
  const h = Math.max(MIN_H, median(line.map(height)))
  const words: { works: Work[]; x0: number; x1: number }[] = []
  for (const w of [...line].sort((a, b) => box(a)[0] - box(b)[0])) {
    const [x0, , x1] = box(w)
    const word = words.at(-1)
    if (word && x0 - word.x1 <= WORD_GAP * h) {
      word.works.push(w)
      word.x1 = Math.max(word.x1, x1)
    } else words.push({ works: [w], x0, x1 })
  }
  if (words.length < 2) return
  const gap = Math.max(MIN_SPACE * h, median(words.slice(1).map((word, i) => word.x0 - words[i].x1)))
  let end = words[0].x1
  const shifts = words.slice(1).map((word) => {
    const dx = end + gap - word.x0
    end = word.x1 + dx
    return { word, dx }
  })
  // La riga uscirebbe a destra: gli spazi restano com'erano.
  if (end > VB_W) return
  for (const { word, dx } of shifts) {
    for (const w of word.works) w.points = w.points.map(([x, y, p]): Point => [x + dx, y, p])
  }
}

/** Media pesata coi vicini (una passata); estremi e pressione invariati. */
function smooth(points: Point[]): Point[] {
  return points.map(([x, y, p], i): Point => {
    if (i === 0 || i === points.length - 1) return [x, y, p]
    const [ax, ay] = points[i - 1]
    const [bx, by] = points[i + 1]
    return [0.25 * ax + 0.5 * x + 0.25 * bx, 0.25 * ay + 0.5 * y + 0.25 * by, p]
  })
}

/** Copie ordinate dei tratti (id nuovi), stesso ordine dell'ingresso. Con meno di 2 tratti: solo levigatura. */
export function tidyHandwriting(strokes: Stroke[], vbH: number): Stroke[] {
  const works = strokes.map((stroke): Work => ({ stroke, points: stroke.points.map(([x, y, p]): Point => [x * VB_W, y * vbH, p]) }))
  if (works.length >= 2) {
    for (const line of splitLines(works)) {
      straighten(line)
      evenSpaces(line)
    }
  }
  return works.map((w) => ({
    ...w.stroke,
    points: smooth(w.points).map(([x, y, p]): Point => [r5(x / VB_W), r5(y / vbH), p]),
    id: newId(),
  }))
}
