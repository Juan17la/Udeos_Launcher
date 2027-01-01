import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MutableRefObject } from 'react'
import type { Signal } from '../../hooks/useSignal'
import { useApp } from '../../state'
import { drawDoc } from '../../utils/picture'
import { activeLayer, bounds, line, resizeFloat, tipOf, turnFloat, withLayer, type Doc, type Float, type Layer, type Mask, type Point } from '../../utils/pixels'
import { cellsOf, zoneAt, type GuiTemplate, type Zone } from '../../utils/guiTemplates'
import { BRUSHES, SHAPES, type Keys, type Painter, type Trace } from './usePainter'
import type { OpenTexture } from './useTexture'
import type { GameArt } from './gameArt'

export type CanvasControls = { zoom: (by: number) => void; fit: () => void }
type View = { k: number; x: number; y: number }
/** An image being moved with its handles: hx, hy as in resizeFloat; both 0 moves it, 'turn' turns it. */
type Grab = { f: Float; doc: Doc; from: [number, number]; handle: [number, number] | 'turn' }

const HANDLES: [number, number][] = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]]
/** A small image has corners only, so there is room left to grab it. */
const handlesOf = (f: Float, k: number) => HANDLES.filter(([i, j]) => (i && j) || (i ? f.h : f.w) * k >= 56)
const TURN_AT = 26 // CSS px above the top side
const keysOf = (e: { shiftKey: boolean; altKey: boolean; button?: number }): Keys => ({ shift: e.shiftKey, alt: e.altKey, right: e.button === 2 })

/** The outline of a set of pixels, in texture pixels. */
function outline(m: Uint8Array, w: number, h: number): Path2D {
  const p = new Path2D(), box = bounds(new Uint8ClampedArray(0), w, h, m)
  if (!box) return p
  const [x0, y0, x1, y1] = [box[0], box[1], box[0] + box[2], box[1] + box[3]]
  // Does a line run above (or left of) this pixel: one of the two is selected and the other is not.
  const top = (x: number, y: number) => (y < y1 && m[y * w + x]) !== (y > y0 && m[(y - 1) * w + x]) && ((y < y1 && m[y * w + x]) || (y > y0 && m[(y - 1) * w + x]))
  const side = (x: number, y: number) => (x < x1 && m[y * w + x]) !== (x > x0 && m[y * w + x - 1]) && ((x < x1 && m[y * w + x]) || (x > x0 && m[y * w + x - 1]))
  for (let y = y0; y <= y1; y++) for (let x = x0; x < x1; x++) if (top(x, y)) { const s = x; while (x + 1 < x1 && top(x + 1, y)) x++; p.moveTo(s, y); p.lineTo(x + 1, y) }
  for (let x = x0; x <= x1; x++) for (let y = y0; y < y1; y++) if (side(x, y)) { const s = y; while (y + 1 < y1 && side(x, y + 1)) y++; p.moveTo(x, s); p.lineTo(x, y + 1) }
  return p
}
/** What a selection being drawn looks like so far. */
function tracePath(t: NonNullable<Trace>): Path2D {
  const p = new Path2D(), [a, b] = [t.path[0], t.path[t.path.length - 1]]
  if (t.kind === 'select') p.rect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(a[0] - b[0]) + 1, Math.abs(a[1] - b[1]) + 1)
  else { t.path.forEach(([x, y], i) => (i ? p.lineTo(x + 0.5, y + 0.5) : p.moveTo(x + 0.5, y + 0.5))); p.closePath() }
  return p
}
/** The checkerboard behind see-through pixels. */
const checkers = new Map<boolean, HTMLCanvasElement>()
function checker(dark: boolean) {
  let c = checkers.get(dark)
  if (!c) {
    checkers.set(dark, c = document.createElement('canvas')); c.width = c.height = 16
    const g = c.getContext('2d')!, [a, b] = dark ? ['#2A3347', '#222A3C'] : ['#FFFFFF', '#E4E9F2']
    g.fillStyle = a; g.fillRect(0, 0, 16, 16); g.fillStyle = b; g.fillRect(0, 0, 8, 8); g.fillRect(8, 8, 8, 8)
  }
  return c
}

/** The flat texture, as large as it fits. Dragging uses the tool; the wheel
 *  zooms at the pointer, Space or the middle button moves the view, the right
 *  button picks a color. On a screen of the game (`template`) every part is
 *  outlined and named; `game` shows it the way the game does instead, with
 *  items and words on it. An image on the active layer has handles while the
 *  Move tool is on.
 *
 *  Nothing here renders while the pointer moves: its moves are kept until the
 *  next frame, handled together there, and the canvas drawn once. */
export default function PixelCanvas({ tex, painter, template, unit, guides, game, art, grid, repeat, controls, hover, partAt, label, under, over }: {
  tex: OpenTexture; painter: Painter; template: GuiTemplate | null; /** Texture pixels per game pixel. */ unit: number
  guides: boolean; game: boolean; art: GameArt | null; grid: boolean; repeat: boolean; controls: MutableRefObject<CanvasControls | null>
  hover: Signal<Point | null>; /** The pixels of the screen's part at a point. */ partAt: (p: Point) => Mask; label: string
  /** What the game shows behind the picture and in front of it, as large as the picture. */ under?: HTMLCanvasElement; over?: HTMLCanvasElement
}) {
  const { t, scheme } = useApp()
  const { w, h } = tex.doc!
  const { tool, options, sel } = painter
  const box = useRef<HTMLDivElement>(null), ref = useRef<HTMLCanvasElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const view = useRef<View | null>(null)
  const [space, setSpace] = useState(false)
  const pan = useRef<{ x: number; y: number; view: View } | null>(null)
  const press = useRef<Point | null>(null)
  const grab = useRef<Grab | null>(null)
  const moves = useRef<{ x: number; y: number; keys: Keys }[]>([])
  const raf = useRef(0)

  useLayoutEffect(() => {
    const el = box.current!, ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // A new texture, size or window fits the part the game shows; after that the view is the player's.
  const show = template ? { w: template.w * unit, h: template.h * unit } : { w, h }
  const fitted = (): View | null => {
    if (!size.w || !size.h) return null
    const room = 28, k0 = Math.min((size.w - room * 2) / show.w, (size.h - room * 2) / show.h), k = Math.max(0.05, Math.min(64, k0 >= 4 ? Math.floor(k0) : k0))
    return { k, x: Math.round((size.w - show.w * k) / 2), y: Math.round((size.h - show.h * k) / 2) }
  }
  useLayoutEffect(() => { view.current = fitted() }, [tex.path, w, h, size.w, size.h, template]) // eslint-disable-line react-hooks/exhaustive-deps
  const zoomAt = (by: number, cx = size.w / 2, cy = size.h / 2) => {
    const v = view.current
    if (!v) return
    const k = Math.max(0.05, Math.min(96, v.k * by)), r = k / v.k
    view.current = { k, x: cx - (cx - v.x) * r, y: cy - (cy - v.y) * r }
    ask()
  }
  controls.current = { zoom: zoomAt, fit: () => { view.current = fitted(); ask() } }

  // React's wheel listener is passive: the page would scroll along.
  const wheel = useRef(zoomAt); wheel.current = zoomAt
  useEffect(() => {
    const el = box.current!
    const on = (e: WheelEvent) => { e.preventDefault(); const r = el.getBoundingClientRect(); wheel.current(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0015)), e.clientX - r.left, e.clientY - r.top) }
    el.addEventListener('wheel', on, { passive: false })
    return () => el.removeEventListener('wheel', on)
  }, [])
  useEffect(() => {
    // A button gets Space only when Tab led to it: after a click on it, or where the painter put the keyboard, Space moves the view.
    let tabbed = false
    const on = (e: KeyboardEvent) => {
      if (e.code === 'Tab') tabbed = true
      if (e.code !== 'Space' || (e.target instanceof HTMLElement && e.target.closest(`textarea, select, dialog, input:not([type=range], [type=checkbox])${tabbed ? ', button, summary, input' : ''}`))) return
      e.preventDefault(); setSpace(e.type === 'keydown')
    }
    const press = () => { tabbed = false }
    window.addEventListener('keydown', on); window.addEventListener('keyup', on); window.addEventListener('pointerdown', press, true)
    return () => { window.removeEventListener('keydown', on); window.removeEventListener('keyup', on); window.removeEventListener('pointerdown', press, true) }
  }, [tex.path])

  const selPath = useMemo(() => (sel ? outline(sel, w, h) : null), [sel, w, h])
  const tip = useMemo(() => {
    const n = BRUSHES.includes(tool) || (SHAPES.includes(tool) && !options.filled) ? options.size : 1, m = new Uint8Array(n * n), at = Math.floor(n / 2)
    for (const [x, y] of tipOf(n, options.tip)) m[(y + at) * n + x + at] = 1
    return { path: outline(m, n, n), at }
  }, [tool, options.size, options.tip, options.filled])

  const draw = () => {
    const c = ref.current
    if (!c) return // a frame asked for just before it left the page
    const g = c.getContext('2d')!, dpr = window.devicePixelRatio || 1, doc = tex.shown.get(), v = view.current, at = hover.get()
    if (!v || !size.w || !doc) return
    if (c.width !== Math.round(size.w * dpr) || c.height !== Math.round(size.h * dpr)) { c.width = Math.round(size.w * dpr); c.height = Math.round(size.h * dpr) }
    const dark = scheme === 'dark', { k, x, y } = v
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.clearRect(0, 0, size.w, size.h)
    g.save(); g.translate(x, y); g.fillStyle = g.createPattern(checker(dark), 'repeat')!
    if (game && template) world(g, show.w * k, show.h * k)
    else g.fillRect(0, 0, w * k, h * k)
    g.restore()
    const picture = (dx: number, dy: number) => drawDoc(g, doc, dx, dy, (k * w) / doc.w, size, doc !== tex.base())
    if (repeat && !game) {
      g.globalAlpha = 0.55
      for (const [i, j] of [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]]) picture(x + i * w * k, y + j * h * k)
      g.globalAlpha = 1
    }
    if (game && template) {
      g.save(); g.beginPath(); g.rect(x, y, show.w * k, show.h * k); g.clip(); picture(x, y); g.restore()
      g.imageSmoothingEnabled = false; art?.draw(g, template, x, y, k * unit)
      return
    }
    g.imageSmoothingEnabled = false
    if (under) g.drawImage(under, x, y, w * k, h * k)
    picture(x, y)
    if (over) { g.imageSmoothingEnabled = false; g.drawImage(over, x, y, w * k, h * k) }

    const lines = (every: number, style: string) => {
      g.beginPath(); g.strokeStyle = style; g.lineWidth = 1
      for (let i = Math.max(0, Math.ceil(-x / k / every)) * every; i <= w && x + i * k <= size.w; i += every) { const p = Math.round(x + i * k) + 0.5; g.moveTo(p, Math.max(0, y)); g.lineTo(p, Math.min(size.h, y + h * k)) }
      for (let i = Math.max(0, Math.ceil(-y / k / every)) * every; i <= h && y + i * k <= size.h; i += every) { const p = Math.round(y + i * k) + 0.5; g.moveTo(Math.max(0, x), p); g.lineTo(Math.min(size.w, x + w * k), p) }
      g.stroke()
    }
    if (grid && k >= 6) lines(1, dark ? 'rgba(255,255,255,0.13)' : 'rgba(18,26,43,0.14)')
    if (grid && !template && k * 16 >= 24 && Math.max(w, h) > 16) lines(16, dark ? 'rgba(255,255,255,0.3)' : 'rgba(18,26,43,0.3)')
    g.strokeStyle = dark ? 'rgba(237,241,250,0.4)' : 'rgba(18,26,43,0.4)'
    g.lineWidth = 1; g.strokeRect(x - 0.5, y - 0.5, w * k + 1, h * k + 1)

    if (template && guides) drawGuides(g, template, at && zoneAt(template, at[0] / unit, at[1] / unit), x, y, k * unit, (n) => t.dev.zones[n])
    /** Two tones, so a line shows on any picture. */
    const twice = (path: Path2D, dx: number, dy: number, dash: number[]) => {
      g.save(); g.translate(dx, dy); g.scale(k, k); g.lineWidth = 1.5 / k
      g.strokeStyle = '#000'; g.stroke(path)
      g.setLineDash(dash.map((n) => n / k)); g.strokeStyle = '#fff'; g.stroke(path)
      g.restore()
    }
    const trace = painter.trace.get(), float = tool === 'move' ? activeLayer(doc).float : undefined
    if (selPath) twice(selPath, x, y, [4, 4])
    if (trace) twice(tracePath(trace), x, y, [4, 4])
    if (at && tool !== 'move' && !space && !trace) twice(tip.path, x + (at[0] - tip.at) * k, y + (at[1] - tip.at) * k, [2, 2])
    if (float) {
      g.save()
      g.translate(x + (float.x + float.w / 2) * k, y + (float.y + float.h / 2) * k); g.rotate((float.angle * Math.PI) / 180)
      const hw = (float.w * k) / 2, hh = (float.h * k) / 2
      g.lineWidth = 2; g.strokeStyle = '#336CEB'; g.strokeRect(-hw, -hh, hw * 2, hh * 2)
      g.beginPath(); g.moveTo(0, -hh); g.lineTo(0, -hh - TURN_AT); g.stroke()
      const knob = (px: number, py: number) => { g.fillStyle = '#fff'; g.fillRect(px - 5, py - 5, 10, 10); g.strokeRect(px - 5, py - 5, 10, 10) }
      for (const [i, j] of handlesOf(float, k)) knob(i * hw, j * hh)
      knob(0, -hh - TURN_AT)
      g.restore()
    }
  }

  const latest = useRef({ draw, moved: () => {} }); latest.current.draw = draw
  /** One drawing on the next frame, however many things asked for it. */
  const ask = useRef(() => { raf.current ||= requestAnimationFrame(() => { latest.current.moved(); raf.current = 0; latest.current.draw() }) }).current
  useEffect(ask) // every render: each prop here changes the picture
  useEffect(() => {
    const offs = [tex.shown, hover, painter.trace].map((s) => s.subscribe(ask))
    return () => { offs.forEach((off) => off()); cancelAnimationFrame(raf.current); raf.current = 0 }
  }, [tex.shown, hover, painter.trace, ask])

  /** Pointer to texture pixels, fractions kept. */
  const at = (e: { clientX: number; clientY: number }): [number, number] => {
    const r = ref.current!.getBoundingClientRect(), v = view.current!
    return [(e.clientX - r.left - v.x) / v.k, (e.clientY - r.top - v.y) / v.k]
  }
  const pixel = (p: [number, number]) => p.map(Math.floor) as Point
  /** The handle of the image under p, [0, 0] inside it, or null. */
  const handleAt = (f: Float, [px, py]: [number, number]): Grab['handle'] | null => {
    const a = (-f.angle * Math.PI) / 180, dx = px - f.x - f.w / 2, dy = py - f.y - f.h / 2, k = view.current!.k
    const [lx, ly] = [dx * Math.cos(a) - dy * Math.sin(a), dx * Math.sin(a) + dy * Math.cos(a)], near = 11 / k
    if (Math.hypot(lx, ly + f.h / 2 + TURN_AT / k) < near) return 'turn'
    const hit = handlesOf(f, k).find(([i, j]) => Math.abs(lx - (i * f.w) / 2) < near && Math.abs(ly - (j * f.h) / 2) < near)
    return hit ?? (Math.abs(lx) <= f.w / 2 && Math.abs(ly) <= f.h / 2 ? [0, 0] : null)
  }
  const grip = (l: Layer, p: [number, number]) => (l.float ? handleAt(l.float, p) : null)
  const dragged = (g: Grab, p: [number, number], free: boolean): Doc => {
    const f = g.handle === 'turn' ? turnFloat(g.f, p, free)
      : g.handle[0] || g.handle[1] ? resizeFloat(g.f, g.handle[0], g.handle[1], p, free)
      : { ...g.f, x: g.f.x + Math.round(p[0] - g.from[0]), y: g.f.y + Math.round(p[1] - g.from[1]) }
    return withLayer(g.doc, g.doc.active, { float: f })
  }

  /** Handles the moves since the last frame. */
  const moved = () => {
    const all = moves.current
    moves.current = []
    const now = all[all.length - 1]
    if (!now || !view.current) return
    const p = pixel([now.x, now.y]), inside = p[0] >= 0 && p[1] >= 0 && p[0] < w && p[1] < h, was = hover.get()
    if (grab.current) { tex.live(dragged(grab.current, [now.x, now.y], now.keys.shift)); return }
    if (inside ? was?.[0] !== p[0] || was[1] !== p[1] : was) hover.set(inside ? p : null)
    if (!press.current) return
    const path: Point[] = []
    for (const m of all) { const q = pixel([m.x, m.y]); if (q[0] !== press.current[0] || q[1] !== press.current[1]) { for (const s of line(press.current, q).slice(1)) path.push(s); press.current = q } }
    if (path.length) painter.move(path, now.keys)
  }
  latest.current.moved = moved

  const onDown = (e: React.PointerEvent) => {
    if (!view.current) return
    ref.current!.setPointerCapture(e.pointerId)
    if (e.button === 1 || (space && e.button === 0)) { pan.current = { x: e.clientX, y: e.clientY, view: view.current }; return }
    if (e.button !== 0 && e.button !== 2) return
    if (tool === 'move' && e.button === 0) {
      let base = tex.base()!, handle = grip(activeLayer(base), at(e))
      // An image on another layer is taken by pressing on it, the top one first.
      const other = handle ? undefined : [...base.layers].reverse().find((l) => l.visible && grip(l, at(e)))
      if (other) { base = { ...base, active: other.id }; handle = [0, 0] }
      const f = activeLayer(base).float
      if (f && !handle) return
      const doc = f ? base : painter.grab(), float = doc && activeLayer(doc).float
      if (doc && float) grab.current = { f: float, doc, from: at(e), handle: handle || [0, 0] }
      return
    }
    const p = press.current = pixel(at(e))
    painter.down(p, { ...keysOf(e), part: () => partAt(p) })
  }
  const onMove = (e: React.PointerEvent) => {
    if (!view.current) return
    if (pan.current) { const p = pan.current; view.current = { ...p.view, x: p.view.x + e.clientX - p.x, y: p.view.y + e.clientY - p.y }; ask(); return }
    // The system may hand over several positions at once: a quick curve stays a curve.
    const steps = press.current ? e.nativeEvent.getCoalescedEvents?.() : null
    for (const s of steps?.length ? steps : [e]) { const [x, y] = at(s); moves.current.push({ x, y, keys: keysOf(e) }) }
    ask()
  }
  const onUp = (e: React.PointerEvent) => {
    moved()
    if (grab.current) { const d = dragged(grab.current, at(e), e.shiftKey); grab.current = null; tex.commit(d) }
    if (press.current) painter.up()
    pan.current = null; press.current = null
  }

  const cursor = space ? 'cursor-grab' : tool === 'move' ? 'cursor-move' : 'cursor-crosshair'
  return (
    <div ref={box} className={`absolute inset-0 overflow-hidden ${game ? 'bg-[#15181f]' : ''}`}>
      <canvas ref={ref} role="img" aria-label={label} className={`absolute inset-0 w-full h-full touch-none ${cursor}`} onContextMenu={(e) => e.preventDefault()}
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onPointerLeave={() => { moves.current = []; hover.set(null) }} />
    </div>
  )
}

/** What stands in for the world behind a screen, darkened like the game does: it shows through see-through parts. */
function world(g: CanvasRenderingContext2D, w: number, h: number) {
  const band = (from: number, to: number, color: string) => { g.fillStyle = color; g.fillRect(0, h * from, w, h * (to - from)) }
  band(0, 0.55, '#3d5a8a'); band(0.55, 0.62, '#3f6b2c'); band(0.62, 1, '#5a4030')
}
/** Every part outlined with its name (when it has the room, or the pointer on it). k: CSS px per game pixel. */
function drawGuides(g: CanvasRenderingContext2D, tpl: GuiTemplate, on: Zone | null, x: number, y: number, k: number, name: (n: Zone['name']) => string) {
  g.save()
  g.font = '600 11px "Geist Variable", system-ui, sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'center'
  for (const z of [...tpl.zones.filter((q) => q !== on), ...(on ? [on] : [])]) {
    const lit = z === on
    g.strokeStyle = lit ? '#4E86F8' : 'rgba(51,108,235,0.75)'; g.lineWidth = lit ? 3 : 1.5
    cellsOf(z).forEach(([cx, cy]) => { if (lit) { g.fillStyle = 'rgba(78,134,248,0.22)'; g.fillRect(x + cx * k, y + cy * k, z.w * k, z.h * k) } g.strokeRect(x + cx * k, y + cy * k, z.w * k, z.h * k) })
    const text = name(z.name), tw = g.measureText(text).width + 10, zw = ((z.cols - 1) * z.step + z.w) * k, zh = ((z.rows - 1) * z.step + z.h) * k
    if (!lit && (tw > zw || zh < 20)) continue
    const cx = x + z.x * k + zw / 2, cy = y + z.y * k + zh / 2
    g.fillStyle = lit ? '#336CEB' : 'rgba(14,20,35,0.82)'; g.fillRect(Math.round(cx - tw / 2), Math.round(cy - 9), Math.round(tw), 18)
    g.fillStyle = '#fff'; g.fillText(text, cx, cy + 0.5)
  }
  g.restore()
}
