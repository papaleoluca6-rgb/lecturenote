import { pageExists, removeStrokes, replaceStrokes, restoreStrokes } from './data'
import { strokeKey } from './strokeKey'
import { dropOps, getTool, inkSaved, setTool, type InkOp } from './toolStore'
import type { Stroke } from '../../db/schema'

const keys = (list: Stroke[]) => new Set(list.map(strokeKey))

/** Applica un'azione (`forward`) o il suo contrario. */
export function applyOp(op: InkOp, forward: boolean): Promise<unknown> {
  if (op.kind === 'replace') {
    const added = op.added ?? []
    return forward ? replaceStrokes(op.pageId, keys(op.strokes), added) : replaceStrokes(op.pageId, keys(added), op.strokes)
  }
  const add = (op.kind === 'add') === forward
  return add ? restoreStrokes(op.pageId, op.strokes) : removeStrokes(op.pageId, keys(op.strokes))
}

/**
 * «Annulla» (`back`) disfa l'ultima azione (tratto, gomma, lazo); «Ripeti» la rifà.
 * Le azioni su pagine che non esistono più (es. presentazione eliminata) si scartano e si passa alla precedente.
 */
async function step(back: boolean): Promise<void> {
  const { undo: stack, redo } = getTool()
  const op = (back ? stack : redo).at(-1)
  if (!op) return
  setTool(back ? { undo: stack.slice(0, -1), redo: [...redo, op] } : { redo: redo.slice(0, -1), undo: [...stack, op] })
  try {
    if (!(await pageExists(op.pageId))) {
      dropOps(new Set([op.pageId]))
      return await step(back)
    }
    await applyOp(op, !back)
    inkSaved()
  } catch (err) {
    inkSaved(err)
  }
}

export const undo = (): Promise<void> => step(true)
export const redo = (): Promise<void> => step(false)
