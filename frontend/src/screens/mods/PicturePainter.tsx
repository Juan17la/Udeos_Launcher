import { useEffect, useMemo, useRef, useState } from 'react'
import { api, gameTextureURL, onFileDrop } from '../../api/bridge'
import Button from '../../components/atoms/Button'
import { Redo, Undo } from '../../components/atoms/icons'
import ErrorMessage from '../../components/molecules/ErrorMessage'
import Tabs from '../../components/molecules/Tabs'
import { signal } from '../../hooks/useSignal'
import { useApp } from '../../state'
import { fmt } from '../../i18n/format'
import { messageOf } from '../../utils/errors'
import { readPicture, toPNG } from '../../utils/picture'
import { addLayer, blank, fitFloat, type Point } from '../../utils/pixels'
import LayersPanel from '../development/LayersPanel'
import PixelCanvas from '../development/PixelCanvas'
import SelectionPanel from '../development/SelectionPanel'
import ToolBar, { KEYS } from '../development/ToolBar'
import ToolPanel from '../development/ToolPanel'
import { usePainter, type Tool } from '../development/usePainter'
import { useTexture, type TextureHome } from '../development/useTexture'

/** Where items' pictures are kept: in the mod's project. A new one is an empty 16×16, or the picture it starts from (without it, one as large as armor's). */
const picture = (start?: string): TextureHome => ({
  read: async (mod, id) => { const f = await api.GetModPicture(mod, id); return f.png ? f : { ...f, png: toPNG(start ? await readPicture(gameTextureURL(start)).catch(() => ({ w: 64, h: 32, px: blank(64, 32) })) : { w: 16, h: 16, px: blank(16, 16) }) } },
  save: (mod, id, _doc, png, layers) => api.SaveModPicture(mod, id, png, layers),
})

/** Paints an item's flat picture with the texture editor's tools. */
export default function PicturePainter({ mod, id, name, start, onDone }: { mod: string; id: string; name: string; /** One of the game's textures to start from. */ start?: string; onDone: () => void }) {
  const { t } = useApp()
  const e = t.dev.editor
  const home = useMemo(() => ({ id: mod, scale: 1 }), [mod]), where = useMemo(() => picture(start), [start]), saved = useRef(() => {})
  const tex = useTexture(home, saved.current, where), painter = usePainter(tex, e.image)
  const [tab, setTab] = useState<'tool' | 'layers'>('tool')
  const [error, setError] = useState<string | null>(null)
  const [hover] = useState(() => signal<Point | null>(null))
  const { open } = tex
  useEffect(() => { open(id) }, [id]) // eslint-disable-line react-hooks/exhaustive-deps
  const place = async (get: () => Promise<{ name: string; url: string }>) => {
    try { const f = await get(); if (!f.url) return; const img = await readPicture(f.url), d = tex.base()!; tex.commit(addLayer(d, f.name.slice(0, 32) || e.image, fitFloat(img, [0, 0, d.w, d.h]))); painter.setSel(null); painter.setTool('move'); setTab('tool') } catch (x) { setError(messageOf(x)) }
  }
  const latest = useRef(place); latest.current = place
  useEffect(() => onFileDrop((paths) => { latest.current(() => api.ReadImage(paths[0])) }), [])
  const keys = useRef<(ev: KeyboardEvent) => void>(() => {})
  keys.current = (ev) => {
    if (!tex.doc || (ev.target instanceof HTMLElement && ev.target.closest('dialog, textarea, select, input:not([type=range], [type=checkbox])'))) return
    const k = ev.key.toLowerCase(), run = (fn: () => void) => { ev.preventDefault(); fn() }
    if (ev.ctrlKey || ev.metaKey) { if (k === 'z' && !ev.shiftKey) run(tex.undo); else if (k === 'y' || k === 'z') run(tex.redo); else if (k === 'c') run(painter.copy); else if (k === 'x') run(painter.cut); else if (k === 'v') run(painter.paste); return }
    const tool = (Object.keys(KEYS) as Tool[]).find((x) => KEYS[x].toLowerCase() === k)
    if (k === 'delete' || k === 'backspace') run(painter.clear)
    else if (k === 'escape') painter.setSel(null)
    else if (tool) { painter.setTool(tool); setTab('tool') }
  }
  useEffect(() => { const on = (ev: KeyboardEvent) => keys.current(ev); window.addEventListener('keydown', on); return () => window.removeEventListener('keydown', on) }, [])
  const problem = error ?? tex.error
  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <span className="flex-1 min-w-0 truncate font-semibold">{fmt(t.mods.picture.title, { name })}</span>
        <Button size="sm" square variant="idle" title={t.skins.editor.undo} aria-label={t.skins.editor.undo} disabled={!tex.canUndo} onClick={tex.undo}><Undo size={15} /></Button>
        <Button size="sm" square variant="idle" title={t.skins.editor.redo} aria-label={t.skins.editor.redo} disabled={!tex.canRedo} onClick={tex.redo}><Redo size={15} /></Button>
        <Button size="sm" variant="primary" onClick={async () => { await tex.flush(); onDone() }}>{t.mods.picture.done}</Button>
      </div>
      {problem && <ErrorMessage message={problem} onDismiss={() => { setError(null); tex.setError(null) }} />}
      {tex.doc && <div className="flex-1 min-h-0 flex gap-3 p-1">
        <ToolBar painter={painter} parts={null} onParts={() => {}} onPick={() => setTab('tool')} onImage={() => place(api.PickImage)} />
        <div className="relative well flex-1 min-w-0 overflow-hidden"><PixelCanvas tex={tex} painter={painter} template={null} unit={1} guides={false} game={false} art={null} grid repeat={false} controls={{ current: null }} hover={hover} partAt={() => null} label={name} /></div>
        <aside className="panel flex-none w-62 min-[1100px]:w-72 min-h-0 flex flex-col gap-3 p-3" aria-label={e.optionsLabel}>
          {painter.sel && <SelectionPanel painter={painter} tex={tex} />}
          <Tabs value={tab} onChange={setTab} options={(['tool', 'layers'] as const).map((v) => ({ value: v, label: e.tabs[v] }))} />
          <div className="flex-1 min-h-0 overflow-y-auto -mx-1 px-1 pb-1">{tab === 'tool' ? <ToolPanel painter={painter} tex={tex} slots={false} area={() => [0, 0, tex.doc!.w, tex.doc!.h]} hint={e.hint2d} /> : <LayersPanel tex={tex} doc={tex.doc} />}</div>
        </aside>
      </div>}
    </div>
  )
}
