import { useEffect, useRef, useState } from 'react'
import Button from '../../components/atoms/Button'
import { Reset, Tiles } from '../../components/atoms/icons'
import { useApp } from '../../state'
import { activeLayer, adjust, lowRes, resizeMask, settle, withLayer, type Doc, type Mask } from '../../utils/pixels'
import { drawDoc } from '../../utils/picture'
import { Slider } from './ToolPanel'
import type { Painter } from './usePainter'
import type { OpenTexture } from './useTexture'

const NONE = { hue: 0, saturation: 0, brightness: 0 }

/** The texture as a whole: its size, its colors, how the game shows it, and the way back to Minecraft's own. */
export default function TexturePanel({ painter, tex, preview, animated, note, canReset, onSize, onReset }: {
  painter: Painter; tex: OpenTexture; preview: 'tiles' | 'slot' | null; animated: boolean; note?: string; canReset: boolean; onSize: () => void; onReset: () => void
}) {
  const { t } = useApp()
  const e = t.dev.editor, doc = tex.doc!
  // Shown on a small copy while a slider moves, done for real with Apply.
  const [v, setV] = useState(NONE), changed = Object.values(v).some(Boolean)
  const quick = useRef<Doc | null>(null)
  const next = (on: Doc, mask: Mask, n: typeof v) => { const d = settle(on, on.active); return withLayer(d, d.active, { px: adjust(activeLayer(d).px, n.hue, n.saturation / 100, n.brightness / 100, mask) }) }
  const slide = (k: keyof typeof v, max: number) => <Slider label={e[k]} value={v[k]} min={-max} max={max} onChange={(x) => {
    const n = { ...v, [k]: x }
    quick.current ??= lowRes(doc, 512)
    setV(n); tex.live(next(quick.current, resizeMask(painter.sel, doc, quick.current), n))
  }} />
  useEffect(() => { quick.current = null; setV(NONE) }, [doc])
  const { cancel } = tex, latest = useRef(cancel); latest.current = cancel
  useEffect(() => () => { if (quick.current) latest.current() }, []) // left without Apply
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <span className="flex justify-between text-[13px]">{e.sizeTitle}<span className="font-mono text-muted">{doc.w}×{doc.h}</span></span>
        <Button size="sm" variant="idle" block onClick={onSize}><Tiles size={13} />{e.size}</Button>
      </div>
      {note && <p className="m-0 text-xs text-muted">{note}</p>}
      <div className="flex flex-col gap-2">
        <span className="text-[13px] font-bold">{e.adjust}</span>
        {slide('hue', 180)}{slide('saturation', 100)}{slide('brightness', 100)}
        {changed && <div className="grid grid-cols-2 gap-2.5">
          <Button size="sm" variant="idle" onClick={() => { cancel(); quick.current = null; setV(NONE) }}>{t.common.cancel}</Button>
          <Button size="sm" variant="secondary" onClick={() => tex.commit(next(doc, painter.sel, v))}>{e.apply}</Button>
        </div>}
      </div>
      {preview && <Preview doc={doc} tiles={preview === 'tiles'} animated={animated} label={preview === 'tiles' ? e.previewTiles : e.preview} />}
      <Button size="sm" variant="idle" block className="whitespace-normal! h-auto! min-h-8 py-2" disabled={!canReset} onClick={onReset}><Reset size={13} />{e.reset}</Button>
    </div>
  )
}

/** The texture as small as the game shows it: an item in a slot, a block next to itself. */
function Preview({ doc, tiles, animated, label }: { doc: Doc; tiles: boolean; animated: boolean; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const g = ref.current!.getContext('2d')!
    g.clearRect(0, 0, 144, 144); g.fillStyle = '#8b8b8b'
    /** One frame of it in a square. */
    const put = (x: number, y: number, size: number) => { g.save(); g.beginPath(); g.rect(x, y, size, size); g.clip(); drawDoc(g, doc, x, y, animated ? size / doc.w : size / Math.max(doc.w, doc.h)); g.restore() }
    if (tiles) { for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) put(x * 48, y * 48, 48); return }
    g.fillRect(0, 0, 144, 144)
    // Four of the inventory's slots, lit from below right like the game's.
    for (let i = 0; i < 4; i++) {
      const x = (i % 2) * 72, y = Math.floor(i / 2) * 72
      g.fillStyle = '#373737'; g.fillRect(x, y, 72, 4); g.fillRect(x, y, 4, 72); g.fillStyle = '#fff'; g.fillRect(x, y + 68, 72, 4); g.fillRect(x + 68, y, 4, 72)
      if (i === 0) put(x + 4, y + 4, 64)
    }
  }, [doc, tiles, animated])
  return <div className="flex flex-col gap-2"><span className="text-[13px]">{label}</span><canvas ref={ref} width={144} height={144} role="img" aria-label={label} className="w-36 h-36 self-center edged" /></div>
}
