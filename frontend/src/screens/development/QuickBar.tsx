import Button from '../../components/atoms/Button'
import { Bucket, Checker, X } from '../../components/atoms/icons'
import { DYES } from '../../components/molecules/Swatches'
import { useApp } from '../../state'
import { seeThrough } from '../../utils/pixels'
import { BRUSHES, SHAPES, type Painter } from './usePainter'
import type { OpenTexture } from './useTexture'

/** What is used all the time, under the picture while the tool's options are out of sight: the color and the size, or what to do with a selection. */
export default function QuickBar({ painter, tex, onColor }: { painter: Painter; tex: OpenTexture; /** Opens the options, where any color can be mixed. */ onColor: () => void }) {
  const { t } = useApp()
  const e = t.dev.editor, { tool, options, set, color, setColor, sel } = painter
  if (sel) return (
    <span className="flex gap-2.5">
      <Button size="sm" variant="secondary" onClick={() => tex.commit(seeThrough(tex.base()!, sel, 1))}><Checker size={14} />{e.selected.clear}</Button>
      <Button size="sm" variant="idle" onClick={painter.fillSelection}><Bucket size={13} />{e.families.fill}</Button>
      <Button size="sm" square variant="idle" title={`${e.deselect} (Ctrl+D)`} aria-label={e.deselect} onClick={() => painter.setSel(null)}><X size={12} /></Button>
    </span>
  )
  const quick = [...new Set([...painter.recent, ...DYES].map((c) => c.toLowerCase()))].filter((c) => c !== color.toLowerCase()).slice(0, 5)
  const colors = tool === 'pencil' || tool === 'fill' || tool === 'gradient' || SHAPES.includes(tool), sized = BRUSHES.includes(tool) || SHAPES.includes(tool)
  return (colors || sized) && (
    <span className="flex items-center gap-3 min-w-0">
      {colors && <span className="flex items-center gap-1.5">
        <button type="button" title={e.mix} aria-label={e.mix} onClick={onColor} className="w-8 h-8 edged [--edge:var(--color-text)] cursor-pointer" style={{ background: color }} />
        {quick.map((c) => <button key={c} type="button" title={c} aria-label={c} onClick={() => setColor(c)} className="hidden @min-[620px]:block w-6 h-6 edged cursor-pointer hover:[--edge:var(--color-text)]" style={{ background: c }} />)}
      </span>}
      {sized && (
        <label className="flex items-center gap-2 text-xs" title={`${e.brush} ([ ])`}><span className="hidden @min-[620px]:inline">{e.brush}</span>
          <input type="range" className="slider w-20" aria-label={e.brush} min={1} max={Math.max(16, options.size)} value={options.size} onChange={(ev) => set({ size: Number(ev.target.value) })} /><span className="w-5 tabular-nums text-muted">{options.size}</span>
        </label>
      )}
    </span>
  )
}
