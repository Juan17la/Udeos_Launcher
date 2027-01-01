import { useEffect, useLayoutEffect, useRef, useState, type MutableRefObject } from 'react'
import { useApp } from '../../state'
import { changePiece, FIXED, pieceAt, snap, type Gui, type Piece } from '../../utils/gui'
import { drawGui, type GameLook, type Pictures, type State } from './work'

const BLUE = '#4E86F8', GRIP = 9

/** The GUI being laid out: a click picks a piece, dragging moves it, its corner square resizes it. With `scale` it is
 *  a preview instead: the game's size at that GUI scale, with items in it, buttons that light up and bars that run. */
export default function GuiStage({ gui, pictures, art, accepted, picked, onPick, onLive, onDone, letGo, scale }: {
  gui: Gui; pictures: Pictures; art: GameLook | null; accepted: State['accepted']; picked: string | null; onPick: (name: string | null) => void
  /** Shown while dragging, and what it came to. */ onLive: (g: Gui) => void; onDone: (g: Gui) => void; /** Forgets the drag under way; false when there is none. */ letGo: MutableRefObject<() => boolean>; /** 0 for editing. */ scale: number
}) {
  const { t, scheme } = useApp()
  const box = useRef<HTMLDivElement>(null), ref = useRef<HTMLCanvasElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const drag = useRef<{ from: Gui; piece: Piece; x: number; y: number; resize: boolean; last: Gui | null } | null>(null)
  const lines = useRef<{ x?: number; y?: number }[]>([])
  const [hover, setHover] = useState<string | null>(null), [on, setOn] = useState<Record<string, number>>({})
  useLayoutEffect(() => { const el = box.current!, ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight })); ro.observe(el); return () => ro.disconnect() }, [])
  const dpr = window.devicePixelRatio || 1
  // Whole canvas pixels per game pixel, so every pixel of the picture is the same size.
  const k = Math.max(1, scale ? Math.round(scale * dpr) : Math.floor(Math.min((size.w - 32) / gui.w, (size.h - 32) / gui.h) * dpr))
  const ox = Math.round((size.w * dpr - gui.w * k) / 2), oy = Math.round((size.h * dpr - gui.h * k) / 2)

  const draw = (now: number) => {
    const c = ref.current
    if (!c || !size.w) return
    if (c.width !== Math.round(size.w * dpr) || c.height !== Math.round(size.h * dpr)) { c.width = Math.round(size.w * dpr); c.height = Math.round(size.h * dpr) }
    const g = c.getContext('2d')!
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height)
    if (scale) { // what is behind a screen in the game: the world, darkened
      for (const [a, b, color] of [[0, 0.55, '#3d5a8a'], [0.55, 0.62, '#3f6b2c'], [0.62, 1, '#5a4030']] as const) { g.fillStyle = color; g.fillRect(0, c.height * a, c.width, c.height * (b - a) + 1) }
      const run = Math.round((now / 40) % 130), values = Object.fromEntries(gui.pieces.filter((p) => p.kind === 'bar').map((p) => [p.name, (Math.min(100, run) * (p.max ?? 100)) / 100]))
      drawGui(g, gui, pictures, art, ox, oy, k, { values: { ...values, ...on }, hover, items: true, accepted })
      return
    }
    drawGui(g, gui, pictures, art, ox, oy, k, { values: Object.fromEntries(gui.pieces.filter((p) => p.kind === 'bar').map((p) => [p.name, (p.max ?? 100) / 2])), items: false })
    const rect = (p: Piece, color: string, dash: number[]) => { g.strokeStyle = color; g.lineWidth = Math.max(1, Math.round(dpr)); g.setLineDash(dash.map((n) => n * dpr)); g.strokeRect(ox + p.x * k - 0.5, oy + p.y * k - 0.5, p.w * k + 1, p.h * k + 1); g.setLineDash([]) }
    for (const p of gui.pieces) if (p.kind === 'tooltip' || (p.kind === 'image' && !p.image)) rect(p, scheme === 'dark' ? '#5BE38A' : '#15803D', [4, 3])
    g.strokeStyle = '#E5566B'; g.lineWidth = Math.round(dpr)
    for (const l of lines.current) { g.beginPath(); if (l.x !== undefined) { g.moveTo(ox + l.x * k, 0); g.lineTo(ox + l.x * k, c.height) } if (l.y !== undefined) { g.moveTo(0, oy + l.y * k); g.lineTo(c.width, oy + l.y * k) } g.stroke() }
    const p = gui.pieces.find((x) => x.name === picked)
    if (!p) return
    g.lineWidth = 2 * dpr; g.strokeStyle = BLUE; g.strokeRect(ox + p.x * k - dpr, oy + p.y * k - dpr, p.w * k + 2 * dpr, p.h * k + 2 * dpr)
    if (!FIXED.includes(p.kind)) { const s = GRIP * dpr, [x, y] = [ox + (p.x + p.w) * k - s / 2, oy + (p.y + p.h) * k - s / 2]; g.fillStyle = '#fff'; g.fillRect(x, y, s, s); g.strokeRect(x, y, s, s) }
  }
  const latest = useRef(draw); latest.current = draw
  useEffect(() => { if (!scale) latest.current(0) })
  // Only the preview moves: its bars fill and start again.
  useEffect(() => { if (!scale) return; let raf = requestAnimationFrame(function tick(now) { latest.current(now); raf = requestAnimationFrame(tick) }); return () => cancelAnimationFrame(raf) }, [scale])

  const at = (e: React.PointerEvent): [number, number] => { const r = ref.current!.getBoundingClientRect(); return [((e.clientX - r.left) * dpr - ox) / k, ((e.clientY - r.top) * dpr - oy) / k] }
  const onGrip = ([x, y]: [number, number]) => { const p = gui.pieces.find((q) => q.name === picked), near = (GRIP * dpr) / k; return !!p && !FIXED.includes(p.kind) && Math.abs(x - p.x - p.w) < near && Math.abs(y - p.y - p.h) < near }
  const move = (d: NonNullable<typeof drag.current>, [x, y]: [number, number], free: boolean): Gui => {
    const [dx, dy] = [x - d.x, y - d.y], p = d.piece
    lines.current = []
    if (d.resize) return changePiece(d.from, p.name, { w: p.w + dx, h: p.h + dy })
    if (free) return changePiece(d.from, p.name, { x: p.x + dx, y: p.y + dy })
    const s = snap(d.from, p, p.x + dx, p.y + dy)
    lines.current = s.lines
    return changePiece(d.from, p.name, s)
  }
  letGo.current = () => { const held = !!drag.current; drag.current = null; lines.current = []; return held }
  const end = (e: React.PointerEvent) => { const d = drag.current; drag.current = null; lines.current = []; if (d?.last) onDone(move({ ...d }, at(e), e.altKey)); lines.current = []; if (!scale) latest.current(0) }
  return (
    <div ref={box} className="absolute inset-0 overflow-auto">
      <canvas ref={ref} role="img" aria-label={t.guis.title} className="absolute inset-0 w-full h-full touch-none"
        onPointerDown={(e) => {
          const p = at(e)
          if (scale) { const hit = pieceAt(gui, ...p); if (hit?.kind === 'switch') setOn((o) => ({ ...o, [hit.name]: o[hit.name] ? 0 : 1 })); return }
          if (e.button !== 0) return
          const resize = onGrip(p), piece = resize ? gui.pieces.find((q) => q.name === picked)! : pieceAt(gui, ...p)
          onPick(piece?.name ?? null)
          if (piece) { ref.current!.setPointerCapture(e.pointerId); drag.current = { from: gui, piece, x: p[0], y: p[1], resize, last: null } }
        }}
        onPointerMove={(e) => {
          const p = at(e), d = drag.current
          if (scale) { const hit = pieceAt(gui, ...p); setHover(hit && (hit.kind === 'button' || hit.kind === 'switch') ? hit.name : null); return }
          if (!d) { ref.current!.style.cursor = onGrip(p) ? 'nwse-resize' : pieceAt(gui, ...p) ? 'move' : ''; return }
          if (!d.last && Math.hypot(p[0] - d.x, p[1] - d.y) * k < 4 * dpr) return
          d.last = move(d, p, e.altKey); onLive(d.last)
        }}
        onPointerUp={end} onPointerCancel={end} />
    </div>
  )
}
