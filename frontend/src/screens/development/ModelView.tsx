import { memo, useEffect, useRef, useState } from 'react'
import { api } from '../../api/bridge'
import Button from '../../components/atoms/Button'
import { Select } from '../../components/atoms/Field'
import { Reset } from '../../components/atoms/icons'
import { useApp } from '../../state'
import type { Signal } from '../../hooks/useSignal'
import { draw, hitAt, light, sceneOf, startCamera, type Frame, type Hit, type Scene } from '../../utils/model3d'
import { readPicture } from '../../utils/picture'
import { pretty } from '../../utils/format'
import { compose, type Doc, type Image, type Point } from '../../utils/pixels'
import type { PackModel } from '../../api/types'
import type { Painter } from './usePainter'

/** The block or item the texture is on, in the inventory's light: painting on
 *  it is painting the texture. Dragging beside it or with the right button
 *  turns it, the wheel zooms. A side with another texture opens that one. */
export default memo(function ModelView({ pack, path, w: width, shown, models, animated, painter, grid, hover, onOther, stamp }: {
  pack: string; path: string; /** The texture's width. */ w: number; shown: Signal<Doc | null>; models: PackModel[]; animated: ReadonlySet<string>; painter: { current: Painter }; grid: boolean
  hover: Signal<Point | null>; onOther: (path: string) => void; /** Changes when one of the pack's other pictures does. */ stamp: string
}) {
  const { t } = useApp()
  const e = t.dev.editor
  const [name, setName] = useState('')
  const model = models.find((m) => m.name === name) ?? models[0]
  const [others, setOthers] = useState<Map<string, Image>>(new Map())
  const flat = !model.elements.length
  const cam = useRef(startCamera(flat))
  const box = useRef<HTMLDivElement>(null), ref = useRef<HTMLCanvasElement>(null)
  const frame = useRef<Frame | null>(null)
  const drag = useRef<{ x: number; y: number; cam: typeof cam.current } | null>(null)
  const last = useRef<[number, number] | null>(null)
  const redraw = useRef(() => {})

  useEffect(() => { cam.current = startCamera(flat); redraw.current() }, [flat])

  // The other pictures on this model, as the pack has them.
  useEffect(() => {
    let off = false
    const paths = [...new Set([...model.layers, ...model.elements.flatMap((el) => Object.values(el.faces).map((f) => f.texture))])].filter((p) => p !== path)
    Promise.all(paths.map(async (p) => [p, await api.GetTexture(pack, p, false).then((f) => readPicture(f.png)).catch(() => null)] as const))
      .then((all) => { if (!off) setOthers(new Map(all.filter((x): x is [string, Image] => !!x[1]))) })
    return () => { off = true }
  }, [pack, model, path, stamp])

  // Drawn by hand, not by rendering. It is all worked out here, pixel by pixel, so it gives way:
  // after a drawing that took long it leaves the same time free for the canvas being painted on.
  useEffect(() => {
    const el = box.current!, c = ref.current!, g = c.getContext('2d')!
    let raf = 0, timer: ReturnType<typeof setTimeout> | undefined, free = 0, all = true
    let made: { doc: Doc; scene: Scene; textures: Map<string, Image>; out: ImageData } | null = null, unlight: (() => void) | null = null
    const run = () => {
      raf = 0
      const from = performance.now(), w = el.clientWidth, h = el.clientHeight, doc = shown.get()
      if (!w || !h || !doc || doc.w !== width) return // a smaller stand-in: wait for the real one
      if (all || !made) {
        const same = made?.doc === doc, textures = same ? made!.textures : new Map(others).set(path, { w: doc.w, h: doc.h, px: compose(doc) })
        const scene = same ? made!.scene : sceneOf(model, textures, animated), out = made?.out.width === w && made.out.height === h ? made.out : g.createImageData(w, h)
        if (c.width !== w || c.height !== h) { c.width = w; c.height = h }
        frame.current = draw(out.data, w, h, scene, textures, cam.current, grid)
        made = { doc, scene, textures, out }; unlight = null; all = false
      }
      unlight?.(); unlight = null
      const at = hover.get()
      if (at) unlight = light(made.out.data, frame.current!, made.scene, made.textures, { path, x: at[0], y: at[1] })
      g.putImageData(made.out, 0, 0)
      const end = performance.now(), took = end - from
      free = took > 6 ? end + took : 0
    }
    const ask = () => {
      if (raf || timer) return
      const wait = free - performance.now()
      if (wait > 0) timer = setTimeout(() => { timer = undefined; raf = requestAnimationFrame(run) }, wait)
      else raf = requestAnimationFrame(run)
    }
    const again = () => { all = true; ask() }
    redraw.current = again; again()
    const ro = new ResizeObserver(again), offs = [shown.subscribe(again), hover.subscribe(ask)]
    ro.observe(el)
    const wheel = (ev: WheelEvent) => { ev.preventDefault(); cam.current = { ...cam.current, zoom: Math.max(0.4, Math.min(12, cam.current.zoom * Math.exp(-ev.deltaY * (ev.deltaMode ? 0.05 : 0.0015)))) }; again() }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => { cancelAnimationFrame(raf); clearTimeout(timer); ro.disconnect(); offs.forEach((off) => off()); el.removeEventListener('wheel', wheel) }
  }, [shown, hover, others, path, width, model, animated, grid])

  const at = (ev: React.PointerEvent): [number, number] => { const r = ref.current!.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top] }
  const hit = (p: [number, number]): Hit | null => hitAt(frame.current, p[0], p[1])
  return (
    <div className="absolute inset-0 flex flex-col">
      <div ref={box} className="relative flex-1 min-h-0">
        <canvas ref={ref} role="img" aria-label={model.name} className="absolute inset-0 w-full h-full touch-none cursor-crosshair" onContextMenu={(ev) => ev.preventDefault()}
          onPointerDown={(ev) => {
            ref.current!.setPointerCapture(ev.pointerId)
            const p = at(ev), on = ev.button === 0 ? hit(p) : null
            if (!on) { drag.current = { x: ev.clientX, y: ev.clientY, cam: cam.current }; return }
            if (on.path !== path) { setName(model.name); onOther(on.path); return }
            last.current = p
            painter.current.down([on.x, on.y], { shift: ev.shiftKey, alt: ev.altKey })
          }}
          onPointerMove={(ev) => {
            const d = drag.current, p = at(ev)
            if (d) {
              const dx = ev.clientX - d.x, dy = ev.clientY - d.y
              cam.current = ev.shiftKey ? { ...d.cam, panX: d.cam.panX + dx, panY: d.cam.panY + dy } : { ...d.cam, yaw: d.cam.yaw + dx * 0.01, pitch: Math.max(-1.57, Math.min(1.57, d.cam.pitch + dy * 0.01)) }
              redraw.current()
              return
            }
            const on = hit(p)
            const next: Point | null = on && on.path === path ? [on.x, on.y] : null
            const now = hover.get()
            if (next?.[0] !== now?.[0] || next?.[1] !== now?.[1]) hover.set(next)
            if (!last.current) return
            // Sampled along the way on the screen, so a fast stroke has no gaps and may turn a corner of the block.
            const from = last.current, n = Math.ceil(Math.hypot(p[0] - from[0], p[1] - from[1])), pts: Point[] = []
            for (let i = 1; i <= n; i++) { const q = hit([from[0] + ((p[0] - from[0]) * i) / n, from[1] + ((p[1] - from[1]) * i) / n]), l = pts[pts.length - 1]; if (q && q.path === path && (!l || l[0] !== q.x || l[1] !== q.y)) pts.push([q.x, q.y]) }
            last.current = p
            if (pts.length) painter.current.move(pts, { shift: ev.shiftKey, alt: ev.altKey })
          }}
          onPointerUp={() => { drag.current = null; if (last.current) { last.current = null; painter.current.up() } }}
          onPointerCancel={() => { drag.current = null; if (last.current) { last.current = null; painter.current.up() } }}
          onPointerLeave={() => hover.set(null)} />
      </div>
      <div className="absolute top-2 inset-x-2 flex items-center justify-between gap-2 pointer-events-none">
        {models.length > 1
          ? <span className="pointer-events-auto min-w-0 max-w-56 flex-1" title={e.modelHint}><Select aria-label={e.model} className="[&>select]:h-8 [&>select]:text-[13px]" value={model.name} onChange={(ev) => setName(ev.target.value)}>
              {models.map((m) => <option key={m.name} value={m.name}>{pretty(m.name)}</option>)}
            </Select></span>
          : <span />}
        <Button variant="idle" size="sm" square className="pointer-events-auto" title={e.turnView} onClick={() => { cam.current = startCamera(flat); redraw.current() }}><Reset size={14} /></Button>
      </div>
    </div>
  )
})
