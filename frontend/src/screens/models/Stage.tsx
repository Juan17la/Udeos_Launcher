import { useEffect, useRef, type MutableRefObject } from 'react'
import type { Signal } from '../../hooks/useSignal'
import { useApp } from '../../state'
import { posed, takePose } from '../../utils/mob'
import { axesOf, cornersOf, elementsOf, fits, gimbal, membersOf, move, OWN, pivotOf, placed, roll, setTurn, stretch, isLocked, type Model, type Picked, type Side, type Vec } from '../../utils/model'
import { basisOf, draw, hitAt, light, projector, sceneOf, startCamera, type Camera, type Frame, type Hit, type Scene } from '../../utils/model3d'
import { compose, type Image, type Layer, type Pixels, type Point } from '../../utils/pixels'
import type { Painter } from '../development/usePainter'
import type { OpenTexture } from '../development/useTexture'
import { framing, type GameTextures } from './work'

export type BuildTool = 'move' | 'size' | 'turn'
const RED = '#E5566B', GREEN = '#5BE38A', BLUE = '#4E86F8', COLORS = [RED, GREEN, BLUE]
/** How long an arrow is, how large the rings are, and how far from a handle still takes it, in CSS pixels. */
const ARM = 78, RING = 74, NEAR = 9
/** The ball in the corner: its size, and how far its middle is from the edges. */
const BALL = 34, CORNER = 48
/** A drawing slower than this is done at half the size while something moves. */
const SLOW = 12

type Flat = [number, number]
/** Something to drag. lines: where it is on the screen, `fat` thicker than a line. ways: what one step along each of its axes is there; for a ring, the two directions it lies in. No axes: the ball that turns freely. */
type Handle = { id: string; lines: [Flat, Flat][]; fat: number; axes: number[]; ways: Flat[]; end?: 'from' | 'to'; /** A ring seen from its edge is a line: which way along it turns. */ edge?: Flat }
type Drag = { x: number; y: number; moved: boolean } & ({ kind: 'view'; cam: Camera; pick: boolean; /** It started on the ball in the corner. */ ball?: boolean } | { kind: 'handle'; handle: Handle; from: Model; last: Model; /** Where the pointer is, how far it went around a ring, and what that comes to in words. */ at: Flat; swept: number; label: string })
export type StageControls = { reset: () => void; /** Straight at one side, or at the opposite one when it already is. */ look: (axis: number, sign: number) => void; /** Closer to what is picked, and turns around it from then on. */ focus: () => void; /** Lets go of a handle as if it had not been dragged. */ cancel: () => boolean; /** Where the arrow keys go: to the right, up, and up with Shift, as it looks on the screen. */ ways: () => [Vec, Vec, Vec] }

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const awayFrom = ([x, y]: Flat, h: Handle) => Math.min(...h.lines.map(([a, b]) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy) })) - h.fat
/** A drag as so much along each of two directions. */
const split = ([x, y]: Flat, [a, b]: Flat[]): Flat => { const det = a[0] * b[1] - a[1] * b[0]; return [(x * b[1] - y * b[0]) / det, (a[0] * y - a[1] * x) / det] }
const signed = (n: number) => (n > 0 ? '+' : '') + n
const add = (a: Vec, b: Vec, k = 1): Vec => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]

/** The model in 3D. In Build a click picks a cube and the handles move, resize
 *  and turn it; in Paint a click paints. Dragging anywhere else turns the view.
 *  Drawn by hand like the texture editor's (ModelView): it draws when asked, not
 *  when React renders. */
export default function Stage({ tex, game, painter, tool, picked, onPick, onChange, onLimit, onGameSide, animate, hover, grid, controls }: {
  tex: OpenTexture; game: GameTextures; /** Set while painting. */ painter: { current: Painter } | null
  /** null: cubes can be picked, not changed. */ tool: BuildTool | null; picked: Picked; onPick: (id: number | null, more: boolean) => void; onChange: (m: Model) => void; onLimit: () => void
  /** A side that shows one of the game's textures was pressed while painting. */ onGameSide: (id: number, side: Side, /** Shift was held. */ all: boolean) => void
  /** The model is shown as it stands in this animation at this time, and moving a group moves its pose. */ animate?: { id: number; time: Signal<number>; /** A group is about to be moved. */ onGrab: () => void } | null
  hover: Signal<Point | null>; grid: boolean; controls: MutableRefObject<StageControls | null>
}) {
  const { t, scheme } = useApp()
  const box = useRef<HTMLDivElement>(null), ref = useRef<HTMLCanvasElement>(null)
  const cam = useRef(startCamera(false))
  const frame = useRef<Frame | null>(null), scale = useRef(1), scene = useRef<Scene | null>(null), ids = useRef<number[]>([])
  const drag = useRef<Drag | null>(null), handles = useRef<Handle[]>([]), over = useRef<string | null>(null)
  /** What the view turns around when it is not the middle of the model. */
  const focus = useRef<Vec | null>(null)
  const last = useRef<[number, number] | null>(null), painting = useRef(false)
  const now = useRef({ tool, picked, building: !painter }); now.current = { tool, picked, building: !painter }
  /** Where the rings are around. */
  const middle = useRef<Flat>([0, 0])
  const redraw = useRef((_what?: 'over') => {})
  const id = animate?.id, time = animate?.time, seen = useRef<{ from: Model; id?: number; t: number; out: Model } | null>(null)
  /** The model as it is shown: in its pose, while animating. */
  const inPose = useRef((m: Model) => m)
  inPose.current = (m) => {
    if (id === undefined) return m
    const t = time!.get(), was = seen.current
    if (was?.from !== m || was.id !== id || was.t !== t) seen.current = { from: m, id, t, out: posed(m, m.animations?.find((a) => a.id === id), t) }
    return seen.current!.out
  }
  /** What a change of the shown model means for the model itself. */
  const meant = (next: Model): Model => { const m = tex.base()!.model!; return id === undefined ? next : takePose(m, id, now.current.picked.group!, time!.get(), next) }
  const { shown, base } = tex, read = useRef(base); read.current = base

  useEffect(() => {
    const el = box.current!, c = ref.current!, g = c.getContext('2d')!, off = document.createElement('canvas')
    let raf = 0, timer: ReturnType<typeof setTimeout> | undefined, free = 0, all = true, full = 0, half = false
    let own: { layers: Layer[]; w: number; px: Pixels } | null = null, made: { model: Model; own: Pixels; textures: Map<string, Image> } | null = null, out: ImageData | null = null
    let unlight: (() => void) | null = null
    const run = () => {
      raf = 0
      const from = performance.now(), w = el.clientWidth, h = el.clientHeight, doc = shown.get(), still = doc?.model ?? read.current()?.model
      if (!w || !h || !doc || !still) return
      const model = inPose.current(still)
      const dpr = window.devicePixelRatio || 1
      if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); all = true }
      const moving = !!drag.current?.moved, small = moving && full > SLOW
      if (all || small !== half) {
        if (own?.layers !== doc.layers) own = { layers: doc.layers, w: doc.w, px: compose(doc) }
        if (made?.model !== model || made.own !== own.px) {
          const textures = new Map(game.pictures).set(OWN, { w: doc.w, h: doc.h, px: own.px }), e = elementsOf(model)
          scene.current = { ...sceneOf({ name: '', layers: [], elements: e.elements }, textures, game.animated), ...framing(still) }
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
      compass(g, w, cam.current, over.current, scheme === 'dark')
      if (drag.current?.kind === 'handle' && drag.current.label) tag(g, drag.current.at, drag.current.label, w)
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
    const ro = new ResizeObserver(again), offs = [shown.subscribe(again), hover.subscribe(ask), ...(time ? [time.subscribe(again)] : [])]
    ro.observe(el)
    // What is under the pointer stays there.
    const wheel = (ev: WheelEvent) => {
      ev.preventDefault()
      const r = el.getBoundingClientRect(), was = cam.current, zoom = Math.max(0.3, Math.min(16, was.zoom * Math.exp(-ev.deltaY * (ev.deltaMode ? 0.05 : 0.0015)))), k = zoom / was.zoom, x = ev.clientX - r.left - r.width / 2, y = ev.clientY - r.top - r.height / 2
      cam.current = { ...was, zoom, panX: x - (x - was.panX) * k, panY: y - (y - was.panY) * k }; again()
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => { cancelAnimationFrame(raf); clearTimeout(timer); ro.disconnect(); offs.forEach((f) => f()); el.removeEventListener('wheel', wheel) }
  }, [shown, hover, game, grid, scheme, id, time])
  useEffect(() => { redraw.current() }, [tool, picked, painter])
  const on = (c: Camera) => projector(scene.current!, box.current!.clientWidth, box.current!.clientHeight, c)
  /** The view from another angle, with what it turns around staying where it is. */
  const aimed = (from: Camera, yaw: number, pitch: number): Camera => {
    const c = { ...from, yaw, pitch }, f = focus.current
    if (!f || !scene.current) return c
    const a = on(from)(f), b = on(c)(f)
    return { ...c, panX: c.panX + a[0] - b[0], panY: c.panY + a[1] - b[1] }
  }
  controls.current = {
    reset: () => { cam.current = startCamera(false); focus.current = null; redraw.current() },
    look: (axis, sign) => {
      const c = cam.current
      if (basisOf(c)[2][axis] * sign > 0.999) sign = -sign
      cam.current = axis === 1 ? aimed(c, Math.round(c.yaw / (Math.PI / 2)) * (Math.PI / 2), sign * (Math.PI / 2)) : aimed(c, axis === 0 ? -sign * (Math.PI / 2) : sign > 0 ? 0 : Math.PI, 0)
      redraw.current()
    },
    focus: () => {
      const m = inPose.current(tex.base()!.model!), v = membersOf(m, picked).flatMap((c) => cornersOf(m, c)), el = box.current!
      if (!v.length || !scene.current) return
      const mid = [0, 1, 2].map((i) => (Math.min(...v.map((p) => p[i])) + Math.max(...v.map((p) => p[i]))) / 2) as Vec, flat = { ...cam.current, zoom: 1, panX: 0, panY: 0 }, c = on(flat)(mid)
      const far = Math.max(...v.map((p) => { const q = on(flat)(p); return Math.hypot(q[0] - c[0], q[1] - c[1]) })), zoom = Math.max(0.3, Math.min(8, (Math.min(el.clientWidth, el.clientHeight) * 0.28) / Math.max(far, 1))), to = on({ ...flat, zoom })(mid)
      cam.current = { ...flat, zoom, panX: el.clientWidth / 2 - to[0], panY: el.clientHeight / 2 - to[1] }; focus.current = mid; redraw.current()
    },
    cancel: () => { if (drag.current?.kind !== 'handle') return false; drag.current = null; tex.cancel(); redraw.current(); return true },
    ways: () => {
      const { yaw, pitch } = cam.current, k = Math.round(yaw / (Math.PI / 2)) * (Math.PI / 2), c = Math.round(Math.cos(k)), s = Math.round(Math.sin(k)), away: Vec = [s, 0, -c], up: Vec = [0, 1, 0]
      return Math.abs(pitch) < 0.25 ? [[c, 0, s], up, away] : [[c, 0, s], away, up] // seen level, up is up
    },
  }

  const at = (ev: React.PointerEvent): [number, number] => { const r = ref.current!.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top] }
  const hit = ([x, y]: [number, number]): Hit | null => hitAt(frame.current, x * scale.current, y * scale.current)
  /** The cube and side under a point. */
  const sideAt = ([x, y]: [number, number]): { id: number; side: Side } | null => {
    const f = frame.current, i = Math.floor(x * scale.current), j = Math.floor(y * scale.current)
    const q = f && i >= 0 && j >= 0 && i < f.w && j < f.h ? scene.current!.quads[f.id[j * f.w + i]] : undefined
    return q ? { id: ids.current[q.el], side: q.side as Side } : null
  }

  /** The handle under a point, or the ball in the corner. */
  const under = (p: Flat): Handle | 'ball' | null => {
    if (Math.hypot(p[0] - box.current!.clientWidth + CORNER, p[1] - CORNER) < BALL + 9) return 'ball'
    return handles.current.map((h) => ({ h, d: awayFrom(p, h) })).filter((x) => x.d < NEAR).sort((a, b) => a.d - b.d)[0]?.h ?? null
  }
  /** Follows the pointer around a ring. */
  const sweep = (d: Extract<Drag, { kind: 'handle' }>, p: Flat) => {
    const { ways, edge } = d.handle, was = d.at
    d.at = p
    if (now.current.tool !== 'turn' || !ways.length) return
    if (edge) { d.swept += (p[0] - was[0]) * edge[0] + (p[1] - was[1]) * edge[1]; return }
    const mid = middle.current, angle = (q: Flat) => { const [a, b] = split([q[0] - mid[0], q[1] - mid[1]], ways); return Math.atan2(b, a) }, by = angle(p) - angle(was)
    d.swept += (Math.atan2(Math.sin(by), Math.cos(by)) * 180) / Math.PI
  }

  /** What a handle dragged this far makes of the model it started from; the last that fits when it no longer does. */
  const dragged = (d: Extract<Drag, { kind: 'handle' }>, dx: number, dy: number, fine: boolean): Model => {
    const { handle: { axes, ways, end }, from } = d, p = now.current.picked
    if (now.current.tool === 'turn') {
      const turnOf = (m: Model) => (m.groups.find((x) => x.id === p.group) ?? membersOf(m, p)[0]).turn
      if (!axes.length) { const next = roll(from, p, basisOf(cam.current), (dy / RING) * 57.3, (dx / RING) * 57.3); d.label = turnOf(next).map((n) => `${n}°`).join('  '); return next }
      const step = fine ? 1 : 22.5, by = Math.round(d.swept / step) * step, was = turnOf(from), turn = [...was] as Vec
      turn[axes[0]] = (((was[axes[0]] + by + 180) % 360) + 360) % 360 - 180
      d.label = `${signed(by)}°`
      return setTurn(from, p, turn)
    }
    const step = fine ? 0.25 : 1, far = ways.length > 1 ? split([dx, dy], ways) : [(dx * ways[0][0] + dy * ways[0][1]) / (ways[0][0] ** 2 + ways[0][1] ** 2)], by = far.map((n) => Math.round(n / step) * step + 0)
    if (end) { const next = stretch(from, p.cubes[0], axes[0], end, by[0]), c = membersOf(next, p)[0]; d.label = `${'XYZ'[axes[0]]} ${Math.round((c.to[axes[0]] - c.from[axes[0]]) * 1000) / 1000}`; return next }
    const v: Vec = [0, 0, 0]; axes.forEach((axis, i) => { v[axis] = by[i] })
    d.label = axes.map((axis, i) => `${'XYZ'[axis]} ${signed(by[i])}`).join('   ')
    return move(from, p, v)
  }

  return (
    <div ref={box} className="relative flex-1 min-h-0">
      <canvas ref={ref} role="img" aria-label={t.nav.models} className={`absolute inset-0 w-full h-full touch-none ${painter ? 'cursor-crosshair' : 'cursor-default'}`} onContextMenu={(ev) => ev.preventDefault()}
        onPointerDown={(ev) => {
          ref.current!.setPointerCapture(ev.pointerId)
          const p = at(ev), start = { x: ev.clientX, y: ev.clientY, moved: false }, view = { ...start, kind: 'view' as const, cam: cam.current, pick: false }
          if (ev.button !== 0) { drag.current = view; return }
          const got = under(p)
          if (got === 'ball') { drag.current = { ...view, ball: true }; return }
          if (painter) {
            const on = hit(p)
            if (!on) { drag.current = view; return }
            if (on.path !== OWN) { const s = sideAt(p); if (s) onGameSide(s.id, s.side, ev.shiftKey); return }
            last.current = p; painting.current = true
            painter.current.down([on.x, on.y], { shift: ev.shiftKey, alt: ev.altKey })
            return
          }
          const model = inPose.current(tex.base()!.model!), free = got && !isLocked(model, picked)
          if (free) animate?.onGrab()
          drag.current = free ? { ...start, kind: 'handle', handle: got, from: model, last: model, at: p, swept: 0, label: '' } : { ...view, pick: true }
        }}
        onPointerMove={(ev) => {
          const d = drag.current, p = at(ev)
          if (d) {
            const dx = ev.clientX - d.x, dy = ev.clientY - d.y
            if (!d.moved && Math.hypot(dx, dy) < 4) return
            d.moved = true
            if (d.kind === 'view') {
              cam.current = ev.shiftKey || ev.buttons === 4 ? { ...d.cam, panX: d.cam.panX + dx, panY: d.cam.panY + dy } : aimed(d.cam, d.cam.yaw + dx * 0.01, Math.max(-1.57, Math.min(1.57, d.cam.pitch + dy * 0.01)))
              redraw.current()
              return
            }
            sweep(d, p)
            const next = dragged(d, dx, dy, ev.shiftKey)
            if (!fits(next) && fits(d.from)) { d.label = ''; onLimit(); redraw.current('over'); return }
            d.last = next; tex.live({ ...tex.base()!, model: meant(next) })
            return
          }
          const got = painting.current ? null : under(p), id = got === 'ball' ? `ball${endAt(cam.current, box.current!.clientWidth, p)?.join() ?? ''}` : got?.id ?? null
          ref.current!.style.cursor = got === 'ball' ? 'pointer' : got ? 'grab' : ''
          if (id !== over.current) { over.current = id; redraw.current('over') }
          if (!painter) return
          const on = got ? null : hit(p), next: Point | null = on && on.path === OWN ? [on.x, on.y] : null, was = hover.get()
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
          if (d?.kind === 'handle' && d.last !== d.from) onChange(meant(d.last))
          else if (d?.kind === 'view' && d.ball && !d.moved) { const end = endAt(cam.current, box.current!.clientWidth, at(ev)); if (end) controls.current!.look(...end) }
          else if (d?.kind === 'view' && d.pick && !d.moved) onPick(sideAt(at(ev))?.id ?? null, ev.ctrlKey || ev.metaKey || ev.shiftKey)
          else if (d?.moved) redraw.current() // sharp again
        }}
        onPointerCancel={() => { const d = drag.current; drag.current = null; if (painting.current) { painting.current = false; painter?.current.up() } else if (d?.kind === 'handle') tex.cancel(); redraw.current() }}
        onPointerLeave={() => { hover.set(null); if (over.current) { over.current = null; redraw.current('over') } }} />
    </div>
  )

  /** The outlines of what is picked, and the handles of the tool. */
  function marks(g: CanvasRenderingContext2D, m: Model, on: (v: Vec) => [number, number], p: Picked, how: BuildTool | null): Handle[] {
    const members = membersOf(m, p)
    if (!members.length) return []
    g.lineWidth = 2; g.strokeStyle = BLUE
    for (const c of members) { const v = cornersOf(m, c).map(on); g.beginPath(); for (let i = 0; i < 8; i++) for (const b of [1, 2, 4]) if (!(i & b)) { g.moveTo(...v[i]); g.lineTo(...v[i | b]) } g.stroke() }
    if (!how || isLocked(m, p)) return []
    const one = p.group === undefined && members.length === 1 ? placed(m, members[0]) : null, out: Handle[] = []
    const group = m.groups.find((x) => x.id === p.group)
    if (how === 'size' && !one) return []
    if (how === 'turn' && !one && !group) return []
    const world = axesOf([[1, 0, 0], [0, 1, 0], [0, 0, 1]])
    const axes = how === 'size' ? one!.axes : how === 'turn' ? gimbal((group ?? members[0]).turn, one?.group) : one ? axesOf(one.group) : world
    const all = members.flatMap((c) => cornersOf(m, c)), mid = [0, 1, 2].map((i) => (Math.min(...all.map((v) => v[i])) + Math.max(...all.map((v) => v[i]))) / 2) as Vec
    const o = how === 'turn' ? group?.pivot ?? pivotOf(m, members[0]) : one?.center ?? mid, base = on(o), [right, , eye] = basisOf(cam.current)
    const scale = on(add(o, right))[0] - base[0], held = drag.current?.kind === 'handle' ? drag.current.handle.id : over.current
    const paint = (id: string, axis: number) => { const lit = id === held; g.strokeStyle = g.fillStyle = lit ? '#fff' : COLORS[axis]; g.lineWidth = lit ? 5 : 3; g.lineCap = 'round' }
    const stroke = (lines: [Flat, Flat][]) => { g.beginPath(); for (const [a, b] of lines) { g.moveTo(...a); g.lineTo(...b) } g.stroke() }
    middle.current = base
    axes.forEach((dir, axis) => {
      if (how === 'turn') {
        // The ring's plane: another of the axes, which lies straight across this one, and a quarter turn on from it.
        const a = axes[axis === 1 ? 2 : 1], b: Vec = [dir[1] * a[2] - dir[2] * a[1], dir[2] * a[0] - dir[0] * a[2], dir[0] * a[1] - dir[1] * a[0]]
        const way = (v: Vec): Flat => { const p = on(add(o, v)); return [p[0] - base[0], p[1] - base[1]] }, r = RING / scale, id = `turn${axis}`, near: [Flat, Flat][] = [], back: [Flat, Flat][] = []
        const point = (n: number) => { const t = (n / 48) * Math.PI * 2, v = add([a[0] * Math.cos(t), a[1] * Math.cos(t), a[2] * Math.cos(t)], b, Math.sin(t)); return { at: on(add(o, v, r)), depth: dot(v, eye) } }
        for (let n = 0; n < 48; n++) { const p = point(n), q = point(n + 1); (p.depth + q.depth > -0.1 ? near : back).push([p.at, q.at]) }
        paint(id, axis); g.globalAlpha = 0.25; stroke(back); g.globalAlpha = 1; stroke(near)
        const t = Math.atan2(dot(b, eye), dot(a, eye)), along = way(add([a[0] * -Math.sin(t), a[1] * -Math.sin(t), a[2] * -Math.sin(t)], b, Math.cos(t))), k = 57.3 / RING / scale, edge: Flat | undefined = Math.abs(dot(dir, eye)) < 0.3 ? [along[0] * k, along[1] * k] : undefined
        out.push({ id, lines: near, fat: edge ? -3 : 0, axes: [axis], ways: [way(a), way(b)], edge }) // where rings cross, the one that shows as a ring is meant
        return
      }
      const tip = on(add(o, dir)), way: Flat = [tip[0] - base[0], tip[1] - base[1]], len = Math.hypot(...way)
      if (len < 0.6 || len < scale * 0.08) return // seen end on: a drag would send it flying
      const [x, y] = [way[0] / len, way[1] / len]
      const arm = (id: string, from: Flat, to: Flat, end?: 'from' | 'to') => {
        paint(id, axis); stroke([[from, to]])
        g.beginPath()
        if (end) g.rect(to[0] - 7, to[1] - 7, 14, 14)
        else { g.moveTo(to[0] + x * 14, to[1] + y * 14); g.lineTo(to[0] - y * 8, to[1] + x * 8); g.lineTo(to[0] + y * 8, to[1] - x * 8); g.closePath() }
        g.fill(); g.lineWidth = 2; g.lineJoin = 'round'; g.strokeStyle = '#070B14'; g.stroke()
        out.push({ id, lines: [[from, end ? to : [to[0] + x * 12, to[1] + y * 12]]], fat: 0, axes: [axis], ways: [way], end })
      }
      if (how === 'size') for (const end of ['from', 'to'] as const) {
        const s = end === 'to' ? 1 : -1, side = on(add(o, dir, one!.half[axis] * s))
        arm(`size${axis}${end}`, side, [side[0] + x * 18 * s, side[1] + y * 18 * s], end)
      }
      else arm(`move${axis}`, base, [base[0] + x * ARM, base[1] + y * ARM])
    })
    if (how === 'size') return out
    // The ball in the middle: turns any way, or moves across the plane that faces the eye most.
    const id = `${how}ball`, r = how === 'turn' ? 16 : 9, facing = axes.map((v) => Math.abs(dot(v, eye))), most = facing.indexOf(Math.max(...facing)), two = how === 'turn' ? [] : [0, 1, 2].filter((i) => i !== most)
    const shine = g.createRadialGradient(base[0] - r / 3, base[1] - r / 3, 1, base[0], base[1], r)
    shine.addColorStop(0, '#fff'); shine.addColorStop(1, id === held ? '#fff' : '#9FB4DC')
    g.fillStyle = shine; g.globalAlpha = id === held ? 1 : 0.85; g.beginPath(); g.arc(...base, r, 0, 7); g.fill(); g.globalAlpha = 1; g.lineWidth = 2; g.strokeStyle = '#070B14'; g.stroke()
    out.push({ id, lines: [[base, base]], fat: r + 2, axes: two, ways: two.map((i) => { const p = on(add(o, axes[i])); return [p[0] - base[0], p[1] - base[1]] }) })
    return out
  }
}

/** The ends of the ball in the corner, the far ones first. */
function endsOf(cam: Camera, w: number) {
  const [right, up, eye] = basisOf(cam)
  return [0, 1, 2].flatMap((axis) => [1, -1].map((sign) => ({ axis, sign, at: [w - CORNER + right[axis] * sign * BALL, CORNER - up[axis] * sign * BALL] as Flat, depth: eye[axis] * sign }))).sort((a, b) => a.depth - b.depth)
}
const endAt = (cam: Camera, w: number, p: Flat): [axis: number, sign: number] | null => { const e = endsOf(cam, w).reverse().find((e) => Math.hypot(e.at[0] - p[0], e.at[1] - p[1]) < 10); return e ? [e.axis, e.sign] : null }
/** The ball in the corner: drag it to turn the view, click an end to look from there. */
function compass(g: CanvasRenderingContext2D, w: number, cam: Camera, over: string | null, dark: boolean) {
  const mid: Flat = [w - CORNER, CORNER]
  g.lineCap = 'round'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 11px "Geist Variable", system-ui, sans-serif'
  g.fillStyle = over?.startsWith('ball') ? (dark ? 'rgba(150,180,255,0.22)' : 'rgba(30,55,110,0.18)') : dark ? 'rgba(150,180,255,0.1)' : 'rgba(30,55,110,0.08)'
  g.beginPath(); g.arc(...mid, BALL + 11, 0, 7); g.fill()
  for (const { axis, sign, at, depth } of endsOf(cam, w)) {
    const lit = over === `ball${axis},${sign}`
    g.globalAlpha = lit ? 1 : 0.7 + 0.3 * depth; g.strokeStyle = g.fillStyle = COLORS[axis]; g.lineWidth = 2.5
    if (sign > 0) { g.beginPath(); g.moveTo(...mid); g.lineTo(...at); g.stroke() }
    g.beginPath(); g.arc(...at, sign > 0 ? 9 : 6.5, 0, 7)
    if (sign > 0) g.fill()
    else { g.globalAlpha *= 0.45; g.fill(); g.globalAlpha = lit ? 1 : 0.7 + 0.3 * depth; g.lineWidth = 1.5; g.stroke() }
    if (lit) { g.strokeStyle = dark ? '#fff' : '#070B14'; g.lineWidth = 2; g.stroke() }
    if (sign > 0) { g.fillStyle = '#070B14'; g.fillText('XYZ'[axis], at[0], at[1] + 0.5) }
  }
  g.globalAlpha = 1
}
/** What a drag comes to, beside the pointer. */
function tag(g: CanvasRenderingContext2D, [x, y]: Flat, text: string, w: number) {
  g.font = '600 13px "Geist Mono Variable", monospace'; g.textAlign = 'left'; g.textBaseline = 'middle'
  const wide = g.measureText(text).width + 16, left = Math.max(4, Math.min(w - wide - 4, x + 18)), top = Math.max(4, y - 38)
  g.fillStyle = '#070B14'; g.fillRect(left, top, wide, 26); g.fillStyle = '#fff'; g.fillText(text, left + 8, top + 13.5)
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
