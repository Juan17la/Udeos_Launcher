import type { ReactNode } from 'react'
import Button from '../../components/atoms/Button'
import { Checkbox } from '../../components/atoms/Field'
import { Fit, MirrorX, MirrorY, Turn, ZoomIn } from '../../components/atoms/icons'
import SegmentedControl from '../../components/molecules/SegmentedControl'
import { useSignal } from '../../hooks/useSignal'
import { useApp } from '../../state'
import { fmt } from '../../i18n/format'
import { activeLayer, fitFloat, resizeDoc, settle, withLayer, type Float, type Rect } from '../../utils/pixels'
import ColorPanel from './ColorPanel'
import Fold from './Fold'
import { FAMILIES } from './ToolBar'
import { BRUSHES, SHAPES, type Painter } from './usePainter'
import type { OpenTexture } from './useTexture'

/** What the chosen tool does, its kinds and settings, and the color when it paints with one. */
export default function ToolPanel({ painter, tex, slots, mirror = true, area, hint }: { painter: Painter; tex: OpenTexture; /** The picture is a screen with slots to click. */ slots: boolean; /** It has halves to mirror. */ mirror?: boolean; /** Where Fit puts an image. */ area: () => Rect; /** How to get around the picture. */ hint: string }) {
  const { t } = useApp()
  const e = t.dev.editor, { tool, options: o, set } = painter, doc = tex.doc!
  const { tools } = FAMILIES.find((f) => f.tools.includes(tool))!
  const marks = BRUSHES.includes(tool) || SHAPES.includes(tool), image = tool === 'move' && !!activeLayer(doc).float
  const colors = tool === 'pencil' || tool === 'fill' || tool === 'gradient' || tool === 'picker' || SHAPES.includes(tool)
  const extras = [marks && o.mirror.x, marks && o.mirror.y, o.dither].filter(Boolean).length
  const check = (label: string, on: boolean, run: (on: boolean) => void) => <Checkbox className="text-[13px]! gap-2!" label={label} checked={on} onChange={(ev) => run(ev.target.checked)} />
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h4 className="mb-1 text-[15px]!">{e.tools[tool]}</h4>
        <p className="m-0 text-xs text-muted">{e.what[tool]}{slots && tool === 'select' && ` ${e.selectSlot}`}</p>
      </div>
      {tools.length > 1 && <SegmentedControl className="[&>button]:flex-1 [&>button]:px-1!" aria-label={e.tools[tool]} value={tool} onChange={painter.setTool} options={tools.map((x) => ({ value: x, label: e.kinds[x as keyof typeof e.kinds] }))} />}
      {marks && !(o.filled && (tool === 'rect' || tool === 'ellipse')) && <Slider label={e.brush} value={o.size} min={1} max={Math.max(16, Math.ceil(Math.max(doc.w, doc.h) / 8))} onChange={(size) => set({ size })} />}
      {tool === 'eraser' && <Slider label={e.clearAmount} value={Math.round(o.clear * 100)} min={5} max={100} unit="%" onChange={(n) => set({ clear: n / 100 })} />}
      {(tool === 'fill' || tool === 'wand') && <Slider label={e.tolerance} value={o.tolerance} min={0} max={128} onChange={(tolerance) => set({ tolerance })} />}
      {image && <ImageOptions tex={tex} area={area} onDone={() => painter.setTool('pencil')} />}
      {(tool === 'eraser' ? doc.layers.length > 1 : tool === 'rect' || tool === 'ellipse' || tool === 'fill' || tool === 'wand') && (
        <div className="flex flex-col items-start gap-1.5">
          {tool === 'eraser' && check(e.through, o.through, (through) => set({ through }))}
          {(tool === 'rect' || tool === 'ellipse') && check(e.filled, o.filled, (filled) => set({ filled }))}
          {(tool === 'fill' || tool === 'wand') && check(e.everywhere, o.everywhere, (everywhere) => set({ everywhere }))}
        </div>
      )}
      <div className="flex flex-col gap-1">
        {colors && <ColorPanel painter={painter} doc={doc} />}
        {(marks || tool === 'gradient') && (
          <Fold name="more" closed title={e.more} note={extras > 0 && fmt(e.moreOn, { n: extras })}>
            <div className="flex flex-col items-start gap-1.5">
              {marks && o.size > 2 && <SegmentedControl className="w-full mb-1 [&>button]:flex-1 [&>button]:px-1!" aria-label={e.tip} value={o.tip} onChange={(tip) => set({ tip })} options={(['square', 'round'] as const).map((v) => ({ value: v, label: e.tips[v] }))} />}
              {marks && mirror && check(e.mirrorX, o.mirror.x, (x) => set({ mirror: { ...o.mirror, x } }))}
              {marks && mirror && check(e.mirrorY, o.mirror.y, (y) => set({ mirror: { ...o.mirror, y } }))}
              {check(e.dither, o.dither, (dither) => set({ dither }))}
            </div>
          </Fold>
        )}
      </div>
      <p className="m-0 text-xs text-muted">{hint}</p>
    </div>
  )
}

/** A named slider with its value. */
export function Slider({ label, value, min, max, unit = '', onChange, onDone }: { label: string; value: number; min: number; max: number; unit?: string; onChange: (n: number) => void; onDone?: () => void }) {
  return (
    <label className="flex flex-col gap-1 text-[13px]">
      <span className="flex justify-between">{label}<span className="tabular-nums text-muted">{value}{unit}</span></span>
      <input type="range" className="slider w-full" min={min} max={max} value={value} onChange={(ev) => onChange(Number(ev.target.value))} onPointerUp={onDone} onKeyUp={onDone} />
    </label>
  )
}

/** Where Make it sharper stops: eight times Minecraft's screens, and as much as an imported image keeps. Larger ones take a lot of memory. */
const SHARPEST = 2048

/** The image being placed: its measures follow the pointer while it is dragged. */
function ImageOptions({ tex, area, onDone }: { tex: OpenTexture; area: () => Rect; onDone: () => void }) {
  const { t } = useApp()
  const e = t.dev.editor, doc = useSignal(tex.shown), f = doc && activeLayer(doc).float
  if (!f) return null
  // The image keeps all its pixels until it is part of the layer, so a texture with more of them shows more of the image.
  const base = tex.base()!, full = f.w >= f.src.w && f.h >= f.src.h, large = Math.max(base.w, base.h) * 2 > SHARPEST
  const change = (p: Partial<Float>) => tex.commit(withLayer(tex.base()!, tex.base()!.active, { float: { ...f, ...p } }))
  const act = (label: string, icon: ReactNode, run: () => void, wide?: boolean) => <Button size="sm" variant="idle" className={`px-1! ${wide ? 'col-span-2' : ''}`} onClick={run}>{icon}{label}</Button>
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2.5">
        {act(e.turn, <Turn size={14} />, () => change({ angle: (f.angle + 90) % 360 }))}
        {act(e.fit, <Fit size={14} />, () => { const { x, y, w, h } = fitFloat(f.src, area()); change({ x, y, w, h, angle: 0 }) })}
        {act(e.flipX, <MirrorX size={14} />, () => change({ flipX: !f.flipX }), true)}
        {act(e.flipY, <MirrorY size={14} />, () => change({ flipY: !f.flipY }), true)}
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="flex justify-between text-[13px]">{e.quality}<span className="font-mono text-muted">{base.w}×{base.h}</span></span>
        <Button size="sm" variant="idle" block disabled={full || large} onClick={() => tex.commit(resizeDoc(base, base.w * 2, base.h * 2))}><ZoomIn size={14} />{e.sharper}</Button>
        <p className="m-0 text-xs text-muted">{full ? e.sharpFull : large ? e.sharpMax : e.sharpHint}</p>
      </div>
      <Checkbox className="text-[13px]! gap-2!" label={e.smooth} checked={f.smooth} onChange={(ev) => change({ smooth: ev.target.checked })} />
      <Fold name="exact" closed title={e.exact}>
        <div className="grid grid-cols-3 gap-2.5">
          <Num label={e.w} value={f.w} min={1} onChange={(w) => change({ w })} />
          <Num label={e.h} value={f.h} min={1} onChange={(h) => change({ h })} />
          <Num label={e.angle} value={f.angle} min={-360} onChange={(a) => change({ angle: (a + 360) % 360 })} />
        </div>
      </Fold>
      <Button size="sm" variant="secondary" block onClick={() => { tex.commit(settle(tex.base()!, tex.base()!.active)); onDone() }}>{e.done}</Button>
    </div>
  )
}

function Num({ label, value, min, onChange }: { label: string; value: number; min: number; onChange: (n: number) => void }) {
  return (
    <label className="flex flex-col gap-1 min-w-0 text-xs text-muted">{label}
      <input type="number" min={min} max={8192} value={Math.round(value)} onChange={(ev) => { const n = Math.round(Number(ev.target.value)); if (ev.target.value !== '' && n >= min && n <= 8192) onChange(n) }}
        className="well w-full h-8 px-2 text-[13px] text-text [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none" />
    </label>
  )
}
