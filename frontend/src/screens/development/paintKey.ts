import type { CanvasControls } from './PixelCanvas'
import { activeLayer, invert, withLayer } from '../../utils/pixels'
import { KEYS } from './ToolBar'
import type { Painter, Tool } from './usePainter'
import type { OpenTexture } from './useTexture'

/** The keys every flat painter has: undo, the clipboard, the selection, the tools, the brush, the colors and the zoom. onTool: a tool was taken. */
export function paintKey(ev: KeyboardEvent, tex: OpenTexture, painter: Painter, canvas: CanvasControls | null, onTool: () => void) {
  const doc = tex.base(), k = ev.key.toLowerCase(), run = (fn: () => void) => { ev.preventDefault(); fn() }
  if (!doc) return
  if (ev.ctrlKey || ev.metaKey) {
    if (k === 'z' && !ev.shiftKey) run(tex.undo)
    else if (k === 'y' || k === 'z') run(tex.redo)
    else if (k === 'c') run(painter.copy)
    else if (k === 'x') run(painter.cut)
    else if (k === 'v') run(painter.paste)
    else if (k === 'a') run(() => painter.setSel(new Uint8Array(doc.w * doc.h).fill(1)))
    else if (k === 'd') run(() => painter.setSel(null))
    else if (k === 'i') run(() => painter.setSel(invert(painter.sel, doc.w * doc.h)))
    return
  }
  if (ev.altKey) return
  const f = painter.tool === 'move' ? activeLayer(doc).float : undefined
  const step = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[k]
  const tool = (Object.keys(KEYS) as Tool[]).find((x) => KEYS[x].toLowerCase() === k)
  if (step && f) { if (!(ev.target instanceof HTMLInputElement)) run(() => tex.commit(withLayer(doc, doc.active, { float: { ...f, x: f.x + step[0] * (ev.shiftKey ? 8 : 1), y: f.y + step[1] * (ev.shiftKey ? 8 : 1) } }))) }
  else if (k === 'delete' || k === 'backspace') run(painter.clear)
  else if (k === 'escape') painter.setSel(null)
  else if (tool) { painter.setTool(tool); onTool() }
  else if (k === 'x') painter.swap()
  else if (k === '[') painter.set({ size: Math.max(1, painter.options.size - 1) })
  else if (k === ']') painter.set({ size: Math.min(64, painter.options.size + 1) })
  else if (k === '+' || k === '=') canvas?.zoom(1.25)
  else if (k === '-') canvas?.zoom(0.8)
  else if (k === '0') canvas?.fit()
}
