import { useEffect, useRef, useState, type ReactNode } from 'react'
import Button from '../../components/atoms/Button'
import { ChevronDown, Copy, Eye, EyeOff, Merge, Plus, Trash } from '../../components/atoms/icons'
import { useApp } from '../../state'
import { useSignal } from '../../hooks/useSignal'
import { fmt } from '../../i18n/format'
import { activeLayer, addLayer, duplicateLayer, mergeDown, moveLayer, removeLayer, withLayer, type Doc, type Layer } from '../../utils/pixels'
import { drawDoc } from '../../utils/picture'
import { Slider } from './ToolPanel'
import type { OpenTexture } from './useTexture'

/** The picture's layers, the top one first: click to paint on it, the eye hides it, double-click renames it. */
export default function LayersPanel({ tex, doc }: { tex: OpenTexture; doc: Doc }) {
  const { t } = useApp()
  const e = t.dev.editor
  const [renaming, setRenaming] = useState<number | null>(null)
  const at = doc.layers.findIndex((l) => l.id === doc.active), active = doc.layers[at]
  const name = fmt(e.layer, { n: Math.max(...doc.layers.map((l) => l.id)) + 1 })
  const tool = (label: string, icon: ReactNode, on: boolean, run: () => void) => <Button variant="idle" size="sm" className="px-1.5!" disabled={!on} onClick={run}>{icon}{label}</Button>
  return (
    <div className="flex flex-col gap-3">
      <p className="m-0 text-xs text-muted">{e.layersHint}</p>
      <Button size="sm" variant="secondary" block disabled={doc.layers.length >= 64} onClick={() => tex.commit(addLayer(doc, name))}><Plus />{e.addLayer}</Button>
      <ul className="m-0 p-0.5 flex flex-col gap-2 list-none">
        {[...doc.layers].reverse().map((l) => (
          <li key={l.id} className={`flex items-center gap-2 h-10 pl-1 pr-2 edged ${l.id === doc.active ? 'selected' : 'bg-panel-2'}`}>
            <Button variant="ghost" size="sm" square title={l.visible ? e.hide : e.show} aria-pressed={!l.visible} onClick={() => tex.commit(withLayer(doc, l.id, { visible: !l.visible }))}>{l.visible ? <Eye size={14} /> : <EyeOff size={14} />}</Button>
            <Thumb layer={l} doc={doc} />
            {renaming === l.id
              ? <input autoFocus defaultValue={l.name} maxLength={32} aria-label={e.rename} className="flex-1 min-w-0 h-7 px-1.5 bg-well text-[13px] text-text" onFocus={(ev) => ev.target.select()}
                  onBlur={(ev) => { setRenaming(null); const n = ev.target.value.trim(); if (n && n !== l.name) tex.commit(withLayer(doc, l.id, { name: n })) }}
                  onKeyDown={(ev) => { if (ev.key === 'Enter') ev.currentTarget.blur(); if (ev.key === 'Escape') setRenaming(null) }} />
              : <button type="button" title={e.rename} onClick={() => tex.choose(l.id)} onDoubleClick={() => setRenaming(l.id)} aria-pressed={l.id === doc.active}
                  className={`flex-1 min-w-0 h-full truncate text-left text-[13px] font-semibold bg-transparent cursor-pointer ${l.visible ? '' : 'text-muted'}`}>{l.name}</button>}
          </li>
        ))}
      </ul>
      <div className="grid grid-cols-[1fr_1fr] gap-2.5">{/* not grid-cols-2, whose columns may be narrower than their words */}
        {tool(e.up, <span className="flex rotate-180"><ChevronDown /></span>, at < doc.layers.length - 1, () => tex.commit(moveLayer(doc, active.id, 1)))}
        {tool(e.down, <ChevronDown />, at > 0, () => tex.commit(moveLayer(doc, active.id, -1)))}
        {tool(e.duplicate, <Copy size={14} />, true, () => tex.commit(duplicateLayer(doc, name)))}
        {tool(e.merge, <Merge size={14} />, at > 0, () => tex.commit(mergeDown(doc, active.id)))}
      </div>
      <Opacity tex={tex} label={e.opacity} />
      <Button variant="danger" size="sm" block disabled={doc.layers.length < 2} onClick={() => tex.commit(removeLayer(doc, active.id))}><Trash />{e.removeLayer}</Button>
    </div>
  )
}

function Opacity({ tex, label }: { tex: OpenTexture; label: string }) {
  const shown = useSignal(tex.shown), l = shown && activeLayer(shown), now = Math.round((l?.opacity ?? 1) * 100)
  const at = (n: number) => { const d = tex.base()!; return withLayer(d, d.active, { opacity: n / 100 }) }
  return <Slider label={label} value={now} min={0} max={100} unit="%" onChange={(n) => tex.live(at(n))} onDone={() => { if (activeLayer(tex.base()!).opacity * 100 !== now) tex.commit(at(now)) }} />
}

function Thumb({ layer, doc }: { layer: Layer; doc: Doc }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const g = ref.current!.getContext('2d')!, k = 28 / Math.max(doc.w, doc.h)
    g.clearRect(0, 0, 28, 28)
    drawDoc(g, { ...doc, layers: [{ ...layer, visible: true, opacity: 1 }] }, (28 - doc.w * k) / 2, (28 - doc.h * k) / 2, k)
  }, [layer.px, layer.float, doc.w, doc.h]) // eslint-disable-line react-hooks/exhaustive-deps
  return <canvas ref={ref} width={28} height={28} aria-hidden className="flex-none w-7 h-7 bg-well" />
}
