import { useEffect, useRef, type MutableRefObject } from 'react'
import type { Signal } from '../../hooks/useSignal'
import { useApp } from '../../state'
import { axesOf, cornersOf, elementsOf, fits, membersOf, move, OWN, pivotOf, placed, setTurn, stretch, isLocked, type Model, type Picked, type Side, type Vec } from '../../utils/model'
import { draw, hitAt, light, projector, sceneOf, startCamera, type Frame, type Hit, type Scene } from '../../utils/model3d'
import { compose, type Image, type Layer, type Pixels, type Point } from '../../utils/pixels'
import type { Painter } from '../development/usePainter'
import type { OpenTexture } from '../development/useTexture'
import { framing, type GameTextures } from './work'

export type BuildTool = 'move' | 'size' | 'turn'
const RED = '#E5566B', GREEN = '#5BE38A', BLUE = '#4E86F8', COLORS = [RED, GREEN, BLUE]
/** How long an arrow is and how far a square stands off, in CSS pixels. */
const ARM = 78, NEAR = 12
/** A drawing slower than this is done at half the size while something moves. */
const SLOW = 12

/** A square to drag: where it is on the screen, and what a pixel of drag along `way` is worth. */
type Handle = { at: [number, number]; from: [number, number]; axis: number; end?: 'from' | 'to'; way: [number, number] }
type Drag = { x: number; y: number; moved: boolean } & ({ kind: 'view'; cam: ReturnType<typeof startCamera>; pick: boolean } | { kind: 'handle'; handle: Handle; from: Model; last: Model })

const add = (a: Vec, b: Vec, k = 1): Vec => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]

/** The model in 3D. In Build a click picks a cube and the squares move, resize
 *  and turn it; in Paint a click paints. Dragging anywhere else turns the view.
 *  Drawn by hand like the texture editor's (ModelView): it draws when asked, not
 *  when React renders. */
export default function Stage({ tex, game, painter, tool, picked, onPick, onChange, onLimit, onGameSide, hover, grid, controls }: {
  tex: OpenTexture; game: GameTextures; /** Set while painting. */ painter: { current: Painter } | null
  tool: BuildTool; picked: Picked; onPick: (id: number | null, more: boolean) => void; onChange: (m: Model) => void; onLimit: () => void
  /** A side that shows one of the game's textures was pressed while painting. */ onGameSide: (id: number, side: Side) => void
  hover: Signal<Point | null>; grid: boolean; controls: MutableRefObject<{ reset: () => void } | null>
}) {
  const { t, scheme } = useApp()
  const box = useRef<HTMLDivElement>(null), ref = useRef<HTMLCanvasElement>(null)
  const cam = useRef(startCamera(false))
  const frame = useRef<Frame | null>(null), scale = useRef(1), scene = useRef<Scene | null>(null), ids = useRef<number[]>([])
  const drag = useRef<Drag | null>(null), handles = useRef<Handle[]>([])
  const last = useRef<[number, number] | null>(null), painting = useRef(false)
  const now = useRef({ tool, picked, building: !painter }); now.current = { tool, picked, building: !painter }
  const redraw = useRef((_what?: 'over') => {})
  const { shown, base } = tex, read = useRef(base); read.current = base

  useEffect(() => {
    const el = box.current!, c = ref.current!, g = c.getContext('2d')!, off = document.createElement('canvas')
    let raf = 0, timer: ReturnType<typeof setTimeout> | undefined, free = 0, all = true, full = 0, half = false
    let own: { layers: Layer[]; w: number; px: Pixels } | null = null, made: { model: Model; own: Pixels; textures: Map<string, Image> } | null = null, out: ImageData | null = null
    let unlight: (() => void) | null = null
    const run = () => {
      raf = 0
      const from = performance.now(), w = el.clientWidth, h = el.clientHeight, doc = shown.get(), model = doc?.model ?? read.current()?.model
      if (!w || !h || !doc || !model) return
      const dpr = window.devicePixelRatio || 1
      if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); all = true }
      const moving = !!drag.current?.moved, small = moving && full > SLOW
      if (all || small !== half) {
        if (own?.layers !== doc.layers) own = { layers: doc.layers, w: doc.w, px: compose(doc) }
        if (made?.model !== model || made.own !== own.px) {
          const textures = new Map(game.pictures).set(OWN, { w: doc.w, h: doc.h, px: own.px }), e = elementsOf(model)
          scene.current = { ...sceneOf({ name: '', layers: [], elements: e.elements }, textures, game.animated), ...framing(model) }
          ids.current = e.ids; made = { model, own: own.px, textures }
        }
        const k = small ? 0.5 : 1, fw = Math.ceil(w * k), fh = Math.ceil(h * k), at = cam.current
        if (out?.width !== fw || out.height !== fh) { out = g.createImageData(fw, fh); off.width = fw; off.height = fh }
        const start = performance.now()
        frame.current = draw(out.data, fw, fh, scene.current!, made.textures, { ...at, panX: at.panX * k, panY: at.panY * k }, grid && !now.current.building)
        if (!small) full = performance.now() - start
        scale.current = k; half = small; unlight = null; all = false
      }
      unlight?.(); unlight = null
      const at = hover.get()
      if (at && !now.current.building) unlight = light(out!.data, frame.current!, scene.current!, made!.textures, { path: OWN, x: at[0], y: at[1] })
      off.getContext('2d')!.putImageData(out!, 0, 0)
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h)
      const on = projector(scene.current!, w, h, cam.current)
      floor(g, model, on, scheme === 'dark')
      g.imageSmoothingEnabled = half; g.drawImage(off, 0, 0, w, h)
      handles.current = now.current.building ? marks(g, model, on, now.current.picked, now.current.tool) : []
      const end = performance.now(), took = end - from
      free = took > 6 ? end + took : 0
    }
    const ask = () => {
      if (raf || timer) return
      const wait = free - performance.now()
      if (wait > 0) timer = setTimeout(() => { timer = undefined; raf = requestAnimationFrame(run) }, wait)
      else raf = requestAnimationFrame(run)
    }
    redraw.current = (what) => { if (!what) all = true; ask() }
    const again = () => redraw.current()
    again()
    const ro = new ResizeObserver(again), offs = [shown.subscribe(again), hover.subscribe(ask)]
    ro.observe(el)
    const wheel = (ev: WheelEvent) => { ev.preventDefault(); cam.current = { ...cam.current, zoom: Math.max(0.3, Math.min(16, cam.current.zoom * Math.exp(-ev.deltaY * (ev.deltaMode ? 0.05 : 0.0015)))) }; again() }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => { cancelAnimationFrame(raf); clearTimeout(timer); ro.disconnect(); offs.forEach((f) => f()); el.removeEventListener('wheel', wheel) }
  }, [shown, hover, game, grid, scheme])
  useEffect(() => { redraw.current() }, [tool, picked, painter])
  controls.current = { reset: () => { cam.current = startCamera(false); redraw.current() } }

  const at = (ev: React.PointerEvent): [number, number] => { const r = ref.current!.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top] }
  const hit = ([x, y]: [number, number]): Hit | null => hitAt(frame.current, x * scale.current, y * scale.current)
  /** The cube and side under a point. */
  const sideAt = ([x, y]: [number, number]): { id: number; side: Side } | null => {
    const f = frame.current, i = Math.floor(x * scale.current), j = Math.floor(y * scale.current)
    const q = f && i >= 0 && j >= 0 && i < f.w && j < f.h ? scene.current!.quads[f.id[j * f.w + i]] : undefined
    return q ? { id: ids.current[q.el], side: q.side as Side } : null
  }

  /** What a handle dragged this far makes of the model it started from; the last that fits when it no longer does. */
  const dragged = (d: Extract<Drag, { kind: 'handle' }>, dx: number, dy: number, fine: boolean): Model => {
    const { handle: { axis, end, way }, from } = d, p = now.current.picked
    if (now.current.tool === 'turn') {
      const step = fine ? 1 : 22.5, by = Math.round(dx / 1.5 / step) * step, g = from.groups.find((x) => x.id === p.group), was = (g ?? membersOf(from, p)[0]).turn, turn = [...was] as Vec
      turn[axis] = (((was[axis] + by + 180) % 360) + 360) % 360 - 180
      return setTurn(from, p, turn)
    }
    const step = fine ? 0.25 : 1, by = Math.round((dx * way[0] + dy * way[1]) / (way[0] ** 2 + way[1] ** 2) / step) * step
    if (end) return stretch(from, p.cubes[0], axis, end, by)
    const v: Vec = [0, 0, 0]; v[axis] = by
    return move(from, p, v)
  }

  return (
    <div ref={box} className="relative flex-1 min-h-0">
      <canvas ref={ref} role="img" aria-label={t.nav.models} className={`absolute inset-0 w-full h-full touch-none ${painter ? 'cursor-crosshair' : 'cursor-default'}`} onContextMenu={(ev) => ev.preventDefault()}
        onPointerDown={(ev) => {
          ref.current!.setPointerCapture(ev.pointerId)
          const p = at(ev), start = { x: ev.clientX, y: ev.clientY, moved: false }, view = { ...start, kind: 'view' as const, cam: cam.current, pick: false }
          if (ev.button !== 0) { drag.current = view; return }
          if (painter) {
            const on = hit(p)
            if (!on) { drag.current = view; return }
            if (on.path !== OWN) { const s = sideAt(p); if (s) onGameSide(s.id, s.side); return }
            last.current = p; painting.current = true
            painter.current.down([on.x, on.y], { shift: ev.shiftKey, alt: ev.altKey })
            return
          }
          const near = handles.current.map((h) => ({ h, d: Math.hypot(h.at[0] - p[0], h.at[1] - p[1]) })).filter((x) => x.d < NEAR).sort((a, b) => a.d - b.d)[0]
          const model = tex.base()!.model!
          drag.current = near && !isLocked(model, picked) ? { ...start, kind: 'handle', handle: near.h, from: model, last: model } : { ...view, pick: true }
        }}
        onPointerMove={(ev) => {
          const d = drag.current, p = at(ev)
          if (d) {
            const dx = ev.clientX - d.x, dy = ev.clientY - d.y
            if (!d.moved && Math.hypot(dx, dy) < 4) return
            d.moved = true
            if (d.kind === 'view') {
              cam.current = ev.shiftKey || ev.buttons === 4 ? { ...d.cam, panX: d.cam.panX + dx, panY: d.cam.panY + dy } : { ...d.cam, yaw: d.cam.yaw + dx * 0.01, pitch: Math.max(-1.57, Math.min(1.57, d.cam.pitch + dy * 0.01)) }
              redraw.current()
              return
            }
            const next = dragged(d, dx, dy, ev.shiftKey)
            if (!fits(next) && fits(d.from)) { onLimit(); return }
            d.last = next; tex.live({ ...tex.base()!, model: next })
            return
          }
          if (!painter) { ref.current!.style.cursor = handles.current.some((h) => Math.hypot(h.at[0] - p[0], h.at[1] - p[1]) < NEAR) ? 'move' : ''; return }
          const on = hit(p), next: Point | null = on && on.path === OWN ? [on.x, on.y] : null, was = hover.get()
          if (next?.[0] !== was?.[0] || next?.[1] !== was?.[1]) hover.set(next)
          if (!painting.current || !last.current) return
          // Every texture pixel the pointer crossed, also between two of its positions.
          const pts: Point[] = [], n = Math.max(1, Math.ceil(Math.hypot(p[0] - last.current[0], p[1] - last.current[1]) / 2))
          for (let i = 1; i <= n; i++) { const o = hit([last.current[0] + ((p[0] - last.current[0]) * i) / n, last.current[1] + ((p[1] - last.current[1]) * i) / n]); const was = pts[pts.length - 1]; if (o && o.path === OWN && (was?.[0] !== o.x || was[1] !== o.y)) pts.push([o.x, o.y]) }
          last.current = p
          if (pts.length) painter.current.move(pts, { shift: ev.shiftKey, alt: ev.altKey })
        }}
        onPointerUp={(ev) => {
          const d = drag.current
          drag.current = null
          if (painting.current) { painting.current = false; last.current = null; painter?.current.up() }
          if (d?.kind === 'handle' && d.last !== d.from) onChange(d.last)
          else if (d?.kind === 'view' && d.pick && !d.moved) onPick(sideAt(at(ev))?.id ?? null, ev.ctrlKey || ev.metaKey || ev.shiftKey)
          else if (d?.moved) redraw.current() // sharp again
        }}
        onPointerCancel={() => { const d = drag.current; drag.current = null; if (painting.current) { painting.current = false; painter?.current.up() } else if (d?.kind === 'handle') tex.cancel(); redraw.current() }}
        onPointerLeave={() => hover.set(null)} />
    </div>
  )

  /** The outlines of what is picked, and the squares of the tool. */
  function marks(g: CanvasRenderingContext2D, m: Model, on: (v: Vec) => [number, number], p: Picked, how: BuildTool): Handle[] {
    const members = membersOf(m, p)
    if (!members.length) return []
    g.lineWidth = 2; g.strokeStyle = BLUE
    for (const c of members) { const v = cornersOf(m, c).map(on); g.beginPath(); for (let i = 0; i < 8; i++) for (const b of [1, 2, 4]) if (!(i & b)) { g.moveTo(...v[i]); g.lineTo(...v[i | b]) } g.stroke() }
    if (isLocked(m, p)) return []
    const one = p.group === undefined && members.length === 1 ? placed(m, members[0]) : null, out: Handle[] = []
    const group = m.groups.find((x) => x.id === p.group)
    if (how === 'size' && !one) return []
    if (how === 'turn' && !one && !group) return []
    const world = axesOf([[1, 0, 0], [0, 1, 0], [0, 0, 1]])
    const axes = how === 'size' || how === 'turn' ? one?.axes ?? world : one ? axesOf(one.group) : world
    const all = members.flatMap((c) => cornersOf(m, c)), mid = [0, 1, 2].map((i) => (Math.min(...all.map((v) => v[i])) + Math.max(...all.map((v) => v[i]))) / 2) as Vec
    const o = how === 'turn' ? group?.pivot ?? pivotOf(m, members[0]) : one?.center ?? mid, base = on(o)
    axes.forEach((dir, axis) => {
      const tip = on(add(o, dir)), way: [number, number] = [tip[0] - base[0], tip[1] - base[1]], len = Math.hypot(...way)
      if (len < 0.6 && how !== 'turn') return // seen end on: a drag would send it flying
      const square = (from: [number, number], to: [number, number], end?: 'from' | 'to') => {
        g.strokeStyle = g.fillStyle = COLORS[axis]; g.lineWidth = 3
        g.beginPath(); g.moveTo(...from); g.lineTo(...to); g.stroke()
        g.fillRect(to[0] - 6, to[1] - 6, 12, 12); g.lineWidth = 2; g.strokeStyle = '#070B14'; g.strokeRect(to[0] - 7, to[1] - 7, 14, 14)
        out.push({ at: to, from, axis, end, way })
      }
      const unit: [number, number] = len > 0.01 ? [way[0] / len, way[1] / len] : [0, -1]
      if (how === 'size') for (const end of ['from', 'to'] as const) {
        const s = end === 'to' ? 1 : -1, side = on(add(o, dir, one!.half[axis] * s))
        square(side, [side[0] + unit[0] * 16 * s, side[1] + unit[1] * 16 * s], end)
      }
      else square(base, [base[0] + unit[0] * ARM, base[1] + unit[1] * ARM])
    })
    if (how === 'turn') { g.fillStyle = '#fff'; g.beginPath(); g.arc(...base, 5, 0, 7); g.fill(); g.strokeStyle = '#070B14'; g.stroke() }
    return out
  }
}

/** The ground of every space, and the box of each in a large block: the one that is placed is lit. */
function floor(g: CanvasRenderingContext2D, m: Model, on: (v: Vec) => [number, number], dark: boolean) {
  const [w, h, d] = m.size.map((n) => n * 16)
  const lines = (color: string, width: number, all: [Vec, Vec][]) => { g.strokeStyle = color; g.lineWidth = width; g.beginPath(); for (const [a, b] of all) { g.moveTo(...on(a)); g.lineTo(...on(b)) } g.stroke() }
  const across = (n: number, to: number) => Array.from({ length: n / to + 1 }, (_, i) => i * to)
  lines(dark ? 'rgba(150,180,255,0.13)' : 'rgba(30,55,110,0.13)', 1, [...across(w, 2).map((x): [Vec, Vec] => [[x, 0, 0], [x, 0, d]]), ...across(d, 2).map((z): [Vec, Vec] => [[0, 0, z], [w, 0, z]])])
  const strong = dark ? 'rgba(150,180,255,0.38)' : 'rgba(30,55,110,0.38)'
  lines(strong, 1, [...across(w, 16).map((x): [Vec, Vec] => [[x, 0, 0], [x, 0, d]]), ...across(d, 16).map((z): [Vec, Vec] => [[0, 0, z], [w, 0, z]])])
  // North, where the front of a block looks when it faces nowhere else.
  const n = on([w / 2, 0, -5]); g.fillStyle = strong; g.font = '700 12px "Geist Variable", system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('N', ...n)
  if (m.size.every((x) => x === 1)) return
  const edges = (a: Vec, b: Vec): [Vec, Vec][] => { const c = Array.from({ length: 8 }, (_, i) => [0, 1, 2].map((k) => (i & (1 << k) ? b[k] : a[k])) as Vec); return c.flatMap((v, i) => [1, 2, 4].filter((k) => !(i & k)).map((k): [Vec, Vec] => [v, c[i | k]])) }
  const boxes: [Vec, Vec][] = []
  for (let x = 0; x < w; x += 16) for (let y = 0; y < h; y += 16) for (let z = 0; z < d; z += 16) boxes.push(...edges([x, y, z], [x + 16, y + 16, z + 16]))
  lines(dark ? 'rgba(150,180,255,0.2)' : 'rgba(30,55,110,0.2)', 1, boxes)
  lines(BLUE, 2, edges([0, 0, 0], [16, 16, 16]))
}
