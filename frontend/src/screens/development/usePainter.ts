import { useRef, useState } from 'react'
import { signal } from '../../hooks/useSignal'
import { activeLayer, addLayer, combine, composeAt, constrain, copyOut, erase, fillMask, floatOf, fromHex, gradient, isEmpty, isUntouched, lift, line, lowRes, resizeMask, sameColor, seeThrough, selectLasso, selectRect, settle, shapePoints, Stroke, toHex, withLayer, type Doc, type Image, type Mask, type Mirror, type Pixels, type Point, type Rect, type RGBA, type Tip } from '../../utils/pixels'
import { partOn } from '../../utils/model'
import { passCanvas, repaint } from '../../utils/picture'
import { raiseSlots } from '../../utils/slots'
import type { OpenTexture } from './useTexture'
import type { Dict } from '../../i18n/en'

export type Tool = keyof Dict['dev']['editor']['tools']
export const SHAPES: Tool[] = ['line', 'rect', 'ellipse']
export const BRUSHES: Tool[] = ['pencil', 'eraser', 'lighten', 'darken']
export const SELECTS: Tool[] = ['select', 'lasso', 'wand']
export type Options = { size: number; tip: Tip; dither: boolean; mirror: Mirror; filled: boolean; tolerance: number; everywhere: boolean; /** How see-through the eraser leaves things, 0-1, and whether it goes through every layer. */ clear: number; through: boolean }
export type Keys = { shift: boolean; alt: boolean; /** Right button: picks the color whatever the tool. */ right?: boolean; /** The part of a screen under the pointer, for a click with Select. */ part?: () => Mask }
/** A selection being drawn, before it is one. */
export type Trace = { kind: 'select' | 'lasso'; path: Point[] } | null

/** Cut and copied pixels; they can be pasted into another texture. */
let clipboard: { img: Image; x: number; y: number } | null = null

/** The tools: what pressing, dragging and releasing at texture pixels does.
 *  The flat canvas and the 3D model both feed it, so every tool works on both. */
export function usePainter(tex: OpenTexture, layerName: string) {
  const [tool, setTool] = useState<Tool>('pencil')
  const [options, setOptions] = useState<Options>({ size: 1, tip: 'square', dither: false, mirror: { x: false, y: false }, filled: false, tolerance: 0, everywhere: false, clear: 1, through: false })
  const [color, setColor] = useState('#5a3b26'), [second, setSecond] = useState('#f9fffe'), [alpha, setAlpha] = useState(1)
  const [recent, setRecent] = useState<string[]>([])
  const [sel, setSel] = useState<Mask>(null)
  const [trace] = useState(() => signal<Trace>(null))
  const drag = useRef<{ move: (pts: Point[], k: Keys) => void; up: () => void } | null>(null)
  const last = useRef<Point | null>(null)

  const rgba = (hex: string): RGBA => [...(fromHex(hex) ?? [0, 0, 0]), Math.round(alpha * 255)] as RGBA
  const used = () => setRecent((r) => [color, ...r.filter((c) => c !== color)].slice(0, 16))
  /** A model's sides, where d may be a smaller copy of its texture. */
  const sidesOf = ({ model, w }: Doc) => model && (([x, y]: Point) => { const k = w / model.sheet; return (partOn(model, [x / k, y / k])?.map((n) => Math.round(n * k)) ?? null) as Rect | null })
  const brush = (d: Doc, size: number, mask: Mask) => ({ ink: tool === 'eraser' ? 'erase' as const : tool === 'lighten' || tool === 'darken' ? tool : 'color' as const, color: rgba(color), left: Math.round(255 * (1 - options.clear)), size, tip: options.tip, mirror: options.mirror, partAt: sidesOf(d), dither: options.dither, mask })
  /** A copy of the layer being painted (its image, if any, becomes pixels) and the texture around it. */
  const canvas = (base: Doc) => {
    const d = settle(base, base.active), from = activeLayer(d).px, px = from.slice()
    return { px, from, doc: () => withLayer(d, d.active, { px, visible: true }) }
  }

  const pick = ([x, y]: Point) => {
    const d = tex.base()
    if (!d || x < 0 || y < 0 || x >= d.w || y >= d.h) return
    const px = composeAt(d, [x, y, 1, 1])
    if (!px[3]) return
    setColor(toHex(px.subarray(0, 3)))
    if (tool === 'picker' || tool === 'eraser') setTool('pencil')
  }

  /** Brushes paint the real pixels and bring only those up to date on the screen. */
  const startStroke = (base: Doc, p: Point, k: Keys) => {
    const { w, h } = base, through = tool === 'eraser' && options.through
    const d = settle(base, through ? undefined : base.active)
    const copies = new Map(d.layers.filter((l) => (through ? l.visible && !isUntouched(l.px) : l.id === d.active)).map((l) => { const px: Pixels = l.px.slice(); passCanvas(l.px, { w, h, px }, 'copy'); return [l.id, px] }))
    const strokes = [...copies.values()].map((px) => ({ px, s: new Stroke(px, w, h, brush(base, options.size, sel)) }))
    const doc = (): Doc => ({ ...d, layers: d.layers.map((l) => (copies.has(l.id) ? { ...l, px: copies.get(l.id)!, visible: true } : l)) })
    let marked = false
    if (tool === 'pencil') used()
    const draw = (pts: Point[]) => {
      for (const { px, s } of strokes) { s.draw(pts); const box = s.take(); if (box) { marked = true; repaint({ w, h, px }, box) } }
      last.current = pts[pts.length - 1] ?? last.current
      tex.live(doc())
    }
    // Shift joins this click to the last one with a straight line.
    draw(k.shift && last.current ? line(last.current, p) : [p])
    drag.current = { move: draw, up: () => (!marked ? tex.cancel() : tex.commit(through && strokes[0] ? seeThrough(base, strokes[0].s.done, options.clear) : doc())) }
  }

  /** Shapes and gradients are drawn anew from the start at every move: on a smaller copy when the picture is large, for real on release. */
  const startShape = (base: Doc, p: Point) => {
    const quick = lowRes(base, tool === 'gradient' ? 512 : 1024), quickSel = resizeMask(sel, base, quick)
    let end = p
    used()
    const draw = (on: Doc, mask: Mask) => {
      const c = canvas(on), k = on.w / base.w, at = ([x, y]: Point): Point => (k === 1 ? [x, y] : [Math.floor((x + 0.5) * k), Math.floor((y + 0.5) * k)])
      if (tool === 'gradient') gradient(c.px, on.w, on.h, at(p), at(end), rgba(color), rgba(second), options.dither, mask)
      else {
        const shape = tool as 'line' | 'rect' | 'ellipse'
        new Stroke(c.px, on.w, on.h, brush(on, options.filled && shape !== 'line' ? 1 : Math.max(1, Math.round(options.size * k)), mask)).draw(shapePoints(shape, at(p), at(end), options.filled))
      }
      return c.doc()
    }
    let moved = tool !== 'gradient'
    if (moved) tex.live(draw(quick, quickSel))
    drag.current = {
      move: (pts, keys) => { if (!pts.length) return; end = pts[pts.length - 1]; if (keys.shift && tool !== 'gradient') end = constrain(tool as 'line' | 'rect' | 'ellipse', p, end); moved = true; tex.live(draw(quick, quickSel)) },
      up: () => (moved ? tex.commit(draw(base, sel)) : undefined),
    }
  }

  const startSelection = (base: Doc, p: Point, k: Keys) => {
    const { w, h } = base, how = k.shift ? 'add' : k.alt ? 'subtract' : null
    const apply = (m: Mask) => { const next = how ? combine(sel ?? (how === 'add' ? new Uint8Array(w * h) : new Uint8Array(w * h).fill(1)), m, how) : m; setSel(isEmpty(next) ? null : next) }
    if (tool === 'wand') { apply(sameColor(tex.pixels(), w, h, p, options.tolerance, options.everywhere)); return }
    const kind = tool as 'select' | 'lasso', path: Point[] = [p]
    drag.current = {
      move: (pts) => { if (!pts.length) return; path.push(...pts); trace.set({ kind, path }) },
      up: () => {
        trace.set(null)
        if (path.length > 1) apply(kind === 'select' ? selectRect(w, h, p, path[path.length - 1]) : selectLasso(w, h, path))
        else { const part = k.part?.(); if (part) apply(part); else if (!how) setSel(null) } // a click beside everything lets go
      },
    }
  }

  const down = (p: Point, k: Keys) => {
    const base = tex.base()
    drag.current = null
    if (!base) return
    const { w, h } = base, inside = p[0] >= 0 && p[1] >= 0 && p[0] < w && p[1] < h
    if (k.right || tool === 'picker' || (k.alt && !SELECTS.includes(tool))) return pick(p)
    if (BRUSHES.includes(tool)) startStroke(base, p, k)
    else if (tool === 'fill') {
      if (!inside) return
      const c = canvas(base)
      used(); fillMask(c.px, sameColor(c.px, w, h, p, options.tolerance, options.everywhere), rgba(color), sel)
      tex.commit(c.doc())
    } else if (tool === 'gradient' || SHAPES.includes(tool)) startShape(base, p)
    else if (SELECTS.includes(tool)) { if (tool === 'wand' && !inside) setSel(null); else startSelection(base, p, k) }
  }

  const copy = () => { const base = tex.base(); clipboard = (base && copyOut(base, sel)) ?? clipboard }
  const clear = () => { const base = tex.base(); if (base) tex.commit(erase(base, sel)) }
  return {
    tool, setTool, options, set: (o: Partial<Options>) => setOptions((cur) => ({ ...cur, ...o })),
    color, setColor, second, setSecond, alpha, setAlpha, recent, sel, setSel, trace,
    swap: () => { setColor(second); setSecond(color) },
    down, move: (pts: Point[], k: Keys) => drag.current?.move(pts, k),
    up: () => { const d = drag.current; drag.current = null; d?.up() },
    /** Lifts the selection (or the layer) so it can be moved; null when there is nothing to lift. */
    grab: (): Doc | null => { const base = tex.base(); if (!base) return null; const d = lift(base, sel); if (!activeLayer(d).float) return null; setSel(null); return d },
    copy, clear, cut: () => { copy(); clear() },
    /** Fills the selection with the color, as opaque as it is set. */
    fillSelection: () => { const base = tex.base(); if (!base) return; const c = canvas(base); used(); fillMask(c.px, sel, rgba(color), null); tex.commit(c.doc()) },
    paste: () => {
      const base = tex.base()
      if (!base || !clipboard) return
      const { img } = clipboard, x = Math.min(clipboard.x, base.w - 1), y = Math.min(clipboard.y, base.h - 1)
      tex.commit(raiseSlots(addLayer(base, layerName, floatOf(img, x, y)))); setSel(null); setTool('move')
    },
  }
}
export type Painter = ReturnType<typeof usePainter>
