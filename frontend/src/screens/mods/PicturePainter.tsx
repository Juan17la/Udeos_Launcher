import { useEffect, useMemo, useRef, useState } from 'react'
import { api, onFileDrop } from '../../api/bridge'
import Button from '../../components/atoms/Button'
import { Redo, Undo } from '../../components/atoms/icons'
import ErrorMessage from '../../components/molecules/ErrorMessage'
import Tabs from '../../components/molecules/Tabs'
import { signal } from '../../hooks/useSignal'
import { useApp } from '../../state'
import { messageOf } from '../../utils/errors'
import { pretty } from '../../utils/format'
import { overPainted, readPicture, toPNG } from '../../utils/picture'
import { addLayer, blank, fitFloat, type Point } from '../../utils/pixels'
import LayersPanel from '../development/LayersPanel'
import { paintKey } from '../development/paintKey'
import PixelCanvas, { type CanvasControls } from '../development/PixelCanvas'
import SelectionPanel from '../development/SelectionPanel'
import ToolBar from '../development/ToolBar'
import ToolPanel from '../development/ToolPanel'
import { usePainter } from '../development/usePainter'
import { useTexture, type TextureHome } from '../development/useTexture'
import ZoomButtons from '../development/ZoomButtons'
import { gamePaint } from '../models/work'

/** What the painter starts from: one of the game's textures. instead: although there is a picture painted before, which goes under it, hidden. */
type Start = { path: string; instead?: true }
/** Where items' pictures are kept: in the mod's project. A new one is an empty 16×16, or the picture it starts from (how armor looks when worn: without it, an empty one as large). */
const picture = (start: Start | undefined, unread: string, base: string): TextureHome => ({
  read: async (mod, id) => {
    const f = await api.GetModPicture(mod, id)
    if (f.png && !start?.instead) return f
    if (!start) return { ...f, png: toPNG({ w: 16, h: 16, px: blank(16, 16) }) }
    const img = await gamePaint(start.path)
    if (!img && start.instead) throw new Error(unread)
    const png = toPNG(img ?? { w: 64, h: 32, px: blank(64, 32) })
    return f.png ? { ...f, extra: await overPainted(f, img!, pretty(start.path), base) } : { ...f, png }
  },
  save: (mod, id, _doc, png, layers) => api.SaveModPicture(mod, id, png, layers),
})

/** Paints an item's flat picture, or how it looks when worn, with the texture editor's tools. */
export default function PicturePainter({ mod, id, title, start, worn, onTouched, onSaved, onDone }: { mod: string; id: string; title: string; start?: Start; /** It is armor unfolded: nothing in it has two halves to mirror. */ worn: boolean; /** Something was painted. */ onTouched: () => void; onSaved: () => void; onDone: () => void }) {
  const { t } = useApp()
  const e = t.dev.editor
  // Where it started stays: once painted on, the item has a picture of its own.
  const [from] = useState(start), home = useMemo(() => ({ id: mod, scale: 1 }), [mod]), where = useMemo(() => picture(from, t.models.editor.texture.unread, e.base), [from, t, e]), canvas = useRef<CanvasControls | null>(null)
  const tex = useTexture(home, onSaved, where), painter = usePainter(tex, e.image)
  const [tab, setTab] = useState<'tool' | 'layers'>('tool')
  const [error, setError] = useState<string | null>(null)
  const [hover] = useState(() => signal<Point | null>(null))
  const { open } = tex
  useEffect(() => { open(id) }, [id]) // eslint-disable-line react-hooks/exhaustive-deps
  const touched = tex.canUndo
  useEffect(() => { if (touched) onTouched() }, [touched]) // eslint-disable-line react-hooks/exhaustive-deps
  const place = async (get: () => Promise<{ name: string; url: string }>) => {
    try { const f = await get(); if (!f.url) return; const img = await readPicture(f.url), d = tex.base()!; tex.commit(addLayer(d, f.name.slice(0, 32) || e.image, fitFloat(img, [0, 0, d.w, d.h]))); painter.setSel(null); painter.setTool('move'); setTab('tool') } catch (x) { setError(messageOf(x)) }
  }
  const latest = useRef(place); latest.current = place
  useEffect(() => onFileDrop((paths) => { latest.current(() => api.ReadImage(paths[0])) }), [])
  const keys = useRef<(ev: KeyboardEvent) => void>(() => {})
  keys.current = (ev) => {
    if (!tex.doc || (ev.target instanceof HTMLElement && ev.target.closest('dialog, textarea, select, input:not([type=range], [type=checkbox])'))) return
    paintKey(ev, tex, painter, canvas.current, () => setTab('tool'))
  }
  useEffect(() => { const on = (ev: KeyboardEvent) => keys.current(ev); window.addEventListener('keydown', on); return () => window.removeEventListener('keydown', on) }, [])
  const problem = error ?? tex.error
  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <span className="flex-1 min-w-0 truncate font-semibold">{title}</span>
        <Button size="sm" square variant="idle" title={t.skins.editor.undo} aria-label={t.skins.editor.undo} disabled={!tex.canUndo} onClick={tex.undo}><Undo size={15} /></Button>
        <Button size="sm" square variant="idle" title={t.skins.editor.redo} aria-label={t.skins.editor.redo} disabled={!tex.canRedo} onClick={tex.redo}><Redo size={15} /></Button>
        <Button size="sm" variant="primary" onClick={async () => { await tex.flush(); onDone() }}>{t.mods.picture.done}</Button>
      </div>
      {problem && <ErrorMessage message={problem} onDismiss={() => { setError(null); tex.setError(null) }} />}
      {tex.doc && <div className="flex-1 min-h-0 flex gap-3 p-1">
        <ToolBar painter={painter} parts={null} onParts={() => {}} onPick={() => setTab('tool')} onImage={() => place(api.PickImage)} />
        <div className="flex-1 min-w-0 flex flex-col gap-2.5">
          <div className="relative well flex-1 min-h-0 overflow-hidden"><PixelCanvas tex={tex} painter={painter} template={null} unit={1} guides={false} game={false} art={null} grid repeat={false} controls={canvas} hover={hover} partAt={() => null} label={title} /></div>
          <div className="flex items-center gap-4 min-h-8"><span className="flex-1 min-w-0 text-xs text-muted">{tex.doc.layers.some((l) => !l.visible) && t.mods.picture.before}</span><ZoomButtons canvas={canvas} /></div>
        </div>
        <aside className="panel flex-none w-62 min-[1100px]:w-72 min-h-0 flex flex-col gap-3 p-3" aria-label={e.optionsLabel}>
          {painter.sel && <SelectionPanel painter={painter} tex={tex} />}
          <Tabs value={tab} onChange={setTab} options={(['tool', 'layers'] as const).map((v) => ({ value: v, label: e.tabs[v] }))} />
          <div className="flex-1 min-h-0 overflow-y-auto -mx-1 px-1 pb-1">{tab === 'tool' ? <ToolPanel painter={painter} tex={tex} slots={false} mirror={!worn} area={() => [0, 0, tex.doc!.w, tex.doc!.h]} hint={e.hint2d} /> : <LayersPanel tex={tex} doc={tex.doc} />}</div>
        </aside>
      </div>}
    </div>
  )
}
