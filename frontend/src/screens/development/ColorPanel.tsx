import { useEffect, useMemo, useState } from 'react'
import Button from '../../components/atoms/Button'
import { Input } from '../../components/atoms/Field'
import { Swap } from '../../components/atoms/icons'
import SegmentedControl from '../../components/molecules/SegmentedControl'
import Swatches, { DYES } from '../../components/molecules/Swatches'
import { useApp } from '../../state'
import { compose, fromHex, fromHsv, lowRes, paletteOf, toHex, toHsv, type Doc } from '../../utils/pixels'
import Fold from './Fold'
import type { Painter } from './usePainter'

type Palette = 'fromTexture' | 'dyes' | 'recent'

/** The color to paint with: a shade square, hue, opacity, the code, a second
 *  color to swap to (gradients end in it) and palettes. */
export default function ColorPanel({ painter, doc }: { painter: Painter; doc: Doc }) {
  const { t } = useApp()
  const e = t.dev.editor
  const { color, setColor, second, alpha, setAlpha, recent } = painter
  const [hsv, setHsv] = useState(() => toHsv(...fromHex(color)!))
  const [hex, setHex] = useState(color)
  const [palette, setPalette] = useState<Palette>('fromTexture')
  // Greys have no hue and black no saturation: keep the sliders where they were unless the color came from elsewhere.
  useEffect(() => { setHex(color); setHsv((cur) => (toHex(fromHsv(...cur)) === color ? cur : toHsv(...fromHex(color)!))) }, [color])
  const pickHsv = (h: number, s: number, v: number) => { setHsv([h, s, v]); setColor(toHex(fromHsv(h, s, v))) }
  const [h, s, v] = hsv
  const drag = (ev: React.PointerEvent<HTMLDivElement>) => {
    if (!ev.buttons) return
    const r = ev.currentTarget.getBoundingClientRect(), clamp = (n: number) => Math.max(0, Math.min(1, n))
    pickHsv(h, clamp((ev.clientX - r.left) / r.width), 1 - clamp((ev.clientY - r.top) / r.height))
  }
  const inTexture = useMemo(() => (palette === 'fromTexture' ? paletteOf(compose(lowRes(doc, 128))) : []), [palette, doc])
  const colors = palette === 'dyes' ? DYES : palette === 'recent' ? recent : inTexture
  const pure = toHex(fromHsv(h, 1, 1))
  return (
    <>
      <Fold name="color" title={e.color} note={<span className="w-5 h-5 edged" style={{ background: color }} />}>
        <div className="flex flex-col gap-3">
      <div aria-hidden className="relative h-24 edged cursor-crosshair touch-none" onPointerDown={(ev) => { ev.currentTarget.setPointerCapture(ev.pointerId); drag(ev) }} onPointerMove={drag}
        style={{ background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent), ${pure}` }}>
        <span className="absolute w-3 h-3 -ml-1.5 -mt-1.5 border-2 border-white outline-1 outline-black pointer-events-none" style={{ left: `${s * 100}%`, top: `${(1 - v) * 100}%`, background: color }} />
      </div>
      <Track label={e.hue} value={h} max={360} onChange={(n) => pickHsv(n, s, v)} background="linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)" />
      <span className="flex justify-between -mb-1.5 text-xs text-muted">{e.opacity}<span className="tabular-nums">{Math.round(alpha * 100)}%</span></span>
      <Track label={e.opacity} value={Math.round(alpha * 100)} max={100} onChange={(n) => setAlpha(n / 100)} background={`linear-gradient(to right, transparent, ${color}), repeating-conic-gradient(#8893a8 0 25%, #c9d2e2 0 50%) 0 0 / 8px 8px`} />
      {alpha < 1 && <p className="m-0 text-xs text-muted">{e.opacityHint}</p>}
      <div className="flex items-center gap-2">
        <span className="relative flex-none w-12 h-10" title={e.second}>
          <span className="absolute right-0 bottom-0 w-7 h-7 edged" style={{ background: second }} />
          <span className="absolute left-0 top-0 w-7 h-7 edged [--edge:var(--color-text)]" style={{ background: color, opacity: Math.max(0.15, alpha) }} />
        </span>
        <Button variant="ghost" size="sm" square title={e.swap} onClick={painter.swap}><Swap size={14} /></Button>
        <Input className="font-mono min-w-0" aria-label={e.hex} title={e.hex} value={hex} maxLength={7} spellCheck={false}
          onChange={(ev) => { setHex(ev.target.value); const c = fromHex(ev.target.value); if (c && ev.target.value.replace('#', '').length === 6) setColor(toHex(c)) }} onBlur={() => setHex(color)} />
      </div>
        </div>
      </Fold>
      <Fold name="palette" title={e.ready}>
        <div className="flex flex-col gap-3">
      <SegmentedControl className="[&>button]:flex-auto [&>button]:px-1!" aria-label={t.skins.editor.palette} value={palette} onChange={setPalette} options={(['fromTexture', 'dyes', 'recent'] as const).map((p) => ({ value: p, label: e[p] }))} />
      {/* A steady height, so picking a palette does not push what is below around. */}
      <div className="min-h-[84px] max-h-32 overflow-y-auto p-0.5"><Swatches colors={colors} color={color} onPick={setColor} label={e[palette]} /></div>
        </div>
      </Fold>
    </>
  )
}

/** A slider over a colored strip. */
function Track({ label, value, max, onChange, background }: { label: string; value: number; max: number; onChange: (n: number) => void; background: string }) {
  return (
    <span className="relative flex h-5" title={label}>
      <span aria-hidden className="absolute inset-x-0 inset-y-0.5 edged" style={{ background }} />
      <input type="range" min={0} max={max} value={value} aria-label={label} onChange={(ev) => onChange(Number(ev.target.value))}
        className="relative w-full h-5 appearance-none bg-transparent cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-2.5 [&::-webkit-slider-thumb]:h-5 [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow-[0_0_0_2px_#070B14]" />
    </span>
  )
}
