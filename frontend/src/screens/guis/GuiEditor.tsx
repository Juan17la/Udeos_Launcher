import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api, onFileDrop } from '../../api/bridge'
import Button from '../../components/atoms/Button'
import { Plus, Redo, Undo } from '../../components/atoms/icons'
import BackButton from '../../components/molecules/BackButton'
import ErrorMessage from '../../components/molecules/ErrorMessage'
import SegmentedControl from '../../components/molecules/SegmentedControl'
import Tabs from '../../components/molecules/Tabs'
import { signal, useSignal } from '../../hooks/useSignal'
import { useApp } from '../../state'
import { messageOf } from '../../utils/errors'
import { addPiece, changePiece, KINDS, NEEDS_SLOTS, removePiece, resizeGui, type Gui, type PieceKind } from '../../utils/gui'
import { readPicture } from '../../utils/picture'
import { addLayer, fitFloat, type Point } from '../../utils/pixels'
import type { GameItem, MadeGui } from '../../api/types'
import { DropArea } from '../instance/TabParts'
import LayersPanel from '../development/LayersPanel'
import { paintKey } from '../development/paintKey'
import PixelCanvas, { type CanvasControls } from '../development/PixelCanvas'
import SelectionPanel from '../development/SelectionPanel'
import ToolBar from '../development/ToolBar'
import ToolPanel from '../development/ToolPanel'
import { usePainter } from '../development/usePainter'
import { useTexture } from '../development/useTexture'
import ZoomButtons from '../development/ZoomButtons'
import { artOf, gameItems, type ModArt } from '../mods/parts'
import GuiForm from './GuiForm'
import GuiStage from './GuiStage'
import PiecePanel from './PiecePanel'
import { GUI, useAccepted, useGameLook, useImages, usePictures, useSurroundings } from './work'

/** Pieces that say something: a new one says what it is, in the player's language. */
const TEXTS: PieceKind[] = ['label', 'button', 'tooltip']

/** A GUI: its pieces (Edit), what is painted behind them (Paint), and how the game shows it (Preview).
 *  Pieces and paint are one document with one undo, saved by the texture editor's autosave. */
export default function GuiEditor({ id }: { id: string }) {
  const { t, back } = useApp()
  const m = t.guis, e = m.editor, d = t.dev
  const [info, setInfo] = useState<MadeGui | null>(null)
  const [step, setStep] = useState<'edit' | 'paint' | 'preview'>('edit')
  const [scale, setScale] = useState('2')
  const [picked, setPicked] = useState<string | null>(null)
  const [tab, setTab] = useState<'tool' | 'layers'>('tool')
  const [renaming, setRenaming] = useState(false)
  const [items, setItems] = useState<GameItem[] | null>(null), [mods, setMods] = useState<ModArt[]>([])
  const [error, setError] = useState<string | null>(null)
  const [hover] = useState(() => signal<Point | null>(null))
  const home = useMemo(() => ({ id, scale: 1 }), [id])
  const tex = useTexture(home, useCallback(() => {}, []), GUI), painter = usePainter(tex, d.editor.image), { setSel } = painter
  const { open } = tex
  useEffect(() => { api.GetGui(id).then((x) => { setInfo(x); return open(id) }).catch((x) => setError(messageOf(x))) }, [id]) // eslint-disable-line react-hooks/exhaustive-deps -- `open` changes with the language, which must not drop the undo
  const live = useSignal(tex.shown), gui = live?.gui ?? tex.doc?.gui, images = useImages(gui), art = useGameLook()
  // While painting the layers are the painter's to show; the stage draws the finished ones.
  const pictures = usePictures(tex.doc && gui ? { ...tex.doc, gui } : null, images)
  const around = useSurroundings(step === 'paint' ? gui : undefined, images)
  useEffect(() => { setSel(null); hover.set(null) }, [step, tex.doc?.w, tex.doc?.h, setSel, hover])
  useEffect(() => { if (gui?.pieces.some((p) => p.accepts?.length)) gameItems().then(setItems).catch(() => {}) }, [!!gui]) // eslint-disable-line react-hooks/exhaustive-deps

  const accepted = useAccepted(step === 'preview' ? gui : undefined, items, mods)
  // Its slots can be for the things of the mods it is in.
  useEffect(() => { let off = false; api.ListModProjects().then((l) => Promise.all(l.filter((x) => x.guis.includes(id)).map((x) => api.OpenMod(x.id).then(artOf)))).then((l) => { if (!off) setMods(l) }).catch(() => {}); return () => { off = true } }, [id])

  const change = (g: Gui) => { if (g !== tex.base()!.gui) tex.commit({ ...tex.base()!, gui: g }) }
  const add = (kind: (typeof KINDS)[number]) => { const r = addPiece(tex.base()!.gui!, kind, TEXTS.includes(kind) ? { text: e.kinds[kind] } : {}); change(r.gui); setPicked(r.name); setStep('edit') }
  const place = async (get: () => Promise<{ name: string; url: string }>) => {
    try { const f = await get(); if (!f.url) return; const img = await readPicture(f.url), b = tex.base()!; tex.commit(addLayer(b, f.name.slice(0, 32) || d.editor.image, fitFloat(img, [0, 0, b.w, b.h]))); setSel(null); painter.setTool('move'); setTab('tool'); setStep('paint') } catch (x) { setError(messageOf(x)) }
  }
  const dropped = useRef(place); dropped.current = place
  useEffect(() => onFileDrop((paths) => { dropped.current(() => api.ReadImage(paths[0])) }), [])

  const canvas = useRef<CanvasControls | null>(null), letGo = useRef(() => false)
  const keys = useRef<(ev: KeyboardEvent) => void>(() => {})
  keys.current = (ev) => {
    const g = tex.base()?.gui
    if (!g || document.querySelector('dialog[open]') || (ev.target instanceof HTMLElement && ev.target.closest('textarea, select, input:not([type=range], [type=checkbox])'))) return
    if (step === 'paint') { paintKey(ev, tex, painter, canvas.current, () => setTab('tool')); return }
    const k = ev.key.toLowerCase(), run = (fn: () => void) => { ev.preventDefault(); fn() }, p = g.pieces.find((x) => x.name === picked)
    if (ev.ctrlKey || ev.metaKey) {
      if (k === 'z' && !ev.shiftKey) run(tex.undo)
      else if (k === 'y' || k === 'z') run(tex.redo)
      else if (k === 'd' && p && p.kind !== 'inventory') run(() => { const r = addPiece(g, p.kind, { ...p, x: Math.min(p.x + 8, g.w - p.w), y: Math.min(p.y + 8, g.h - p.h) }); change(r.gui); setPicked(r.name) })
      return
    }
    const way = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[k]
    if (step !== 'edit' || !p) return
    if (way) run(() => change(changePiece(g, p.name, { x: p.x + way[0] * (ev.shiftKey ? 18 : 1), y: p.y + way[1] * (ev.shiftKey ? 18 : 1) })))
    else if (k === 'delete' || k === 'backspace') run(() => { change(removePiece(g, p.name)); setPicked(null) })
    else if (k === 'escape') { if (letGo.current()) tex.cancel(); else setPicked(null) }
  }
  useEffect(() => { const on = (ev: KeyboardEvent) => keys.current(ev); window.addEventListener('keydown', on); return () => window.removeEventListener('keydown', on) }, [])

  const problem = error ?? tex.error
  if (!info || !tex.doc || !gui || !pictures) return <main className="flex flex-col px-8 pb-6"><BackButton inner="px-0!" />{problem && <ErrorMessage message={problem} action={<Button variant="idle" size="sm" onClick={back}>{t.common.close}</Button>} />}</main>
  return (
    <main className="flex flex-col gap-3 pl-6 pr-6 pb-5 overflow-hidden!">
      <header className="flex items-center gap-3 min-w-0">
        <BackButton inner="px-0! pl-2!" />
        <button type="button" title={m.rename} onClick={() => setRenaming(true)} className="min-w-0 bg-transparent cursor-pointer hover:text-primary-hover"><span className="block font-display text-xl truncate">{info.name}</span></button>
        <span className="hidden min-[1000px]:inline-flex tag bg-tag-gray">{gui.slots ? m.form.with : m.form.without}</span>
        <span className="flex-1 text-xs text-muted whitespace-nowrap" role="status">{tex.saving ? d.editor.saving : d.editor.saved}</span>
        <Button size="sm" square variant="idle" title={t.skins.editor.undo} aria-label={t.skins.editor.undo} disabled={!tex.canUndo} onClick={tex.undo}><Undo size={15} /></Button>
        <Button size="sm" square variant="idle" title={t.skins.editor.redo} aria-label={t.skins.editor.redo} disabled={!tex.canRedo} onClick={tex.redo}><Redo size={15} /></Button>
        <SegmentedControl className="shrink-0" aria-label={t.models.editor.step} value={step} onChange={setStep} options={(['edit', 'paint', 'preview'] as const).map((v) => ({ value: v, label: e.steps[v] }))} />
      </header>
      {problem && <ErrorMessage message={problem} onDismiss={() => { setError(null); tex.setError(null) }} />}
      <div className="flex-1 min-h-0 flex gap-3 p-1">
        {step === 'paint' && <ToolBar painter={painter} parts={null} onParts={() => {}} onPick={() => setTab('tool')} onImage={() => place(api.PickImage)} />}
        {step === 'edit' && <nav className="panel flex-none w-44 p-2 flex flex-col gap-0.5 overflow-y-auto" aria-label={e.pieces}>
          <h6 className="mb-1 px-2 pt-1">{e.pieces}</h6>
          {KINDS.filter((k) => (gui.slots || !NEEDS_SLOTS.includes(k)) && !(k === 'inventory' && gui.pieces.some((p) => p.kind === 'inventory'))).map((k) => <button key={k} type="button" title={e.kindsHint[k]} onClick={() => add(k)} className="flex items-center gap-2 h-9 px-2 text-left text-[13px] bg-transparent hover:bg-idle cursor-pointer"><span className="flex text-muted"><Plus size={12} /></span>{e.kinds[k]}</button>)}
        </nav>}
        <section className="flex-1 min-w-0 min-h-0 flex flex-col gap-2.5">
          <DropArea className="flex-1 min-h-0 grid"><div className="relative well overflow-hidden min-w-0 min-h-0">
            {step === 'paint' ? <PixelCanvas tex={tex} painter={painter} template={null} unit={1} guides={false} game={false} art={null} grid repeat={false} controls={canvas} hover={hover} partAt={() => null} label={info.name} under={around?.under} over={around?.over} />
              : <GuiStage gui={gui} pictures={pictures} art={art} accepted={accepted} picked={picked} onPick={setPicked} onLive={(g) => tex.live({ ...tex.base()!, gui: g })} onDone={change} letGo={letGo} scale={step === 'preview' ? Number(scale) : 0} />}
          </div></DropArea>
          <div className="flex items-center gap-4 min-h-8 text-xs text-muted">
            <span className="flex-1 min-w-0">{e.hints[step]}</span>
            {step === 'paint' && <ZoomButtons canvas={canvas} />}
            {step === 'preview' && <><span>{e.scale}</span><SegmentedControl aria-label={e.scale} value={scale} onChange={setScale} options={['1', '2', '3', '4'].map((v) => ({ value: v, label: v }))} /></>}
          </div>
        </section>
        {step !== 'preview' && <aside className="panel flex-none w-62 min-[1100px]:w-72 min-h-0 flex flex-col gap-3 p-3" aria-label={d.editor.optionsLabel}>
          {step === 'edit' ? <div className="flex-1 min-h-0 overflow-y-auto -mx-1 px-1 pb-1"><PiecePanel gui={gui} picked={picked} onPick={setPicked} onChange={change} onSize={(w, h) => tex.commit(resizeGui(tex.base()!, w, h))} items={items} mods={mods} onItems={() => gameItems().then(setItems).catch((x) => setError(messageOf(x)))} onError={(x) => setError(messageOf(x))} /></div> : <>
            {painter.sel && <SelectionPanel painter={painter} tex={tex} />}
            <Tabs value={tab} onChange={setTab} options={(['tool', 'layers'] as const).map((v) => ({ value: v, label: d.editor.tabs[v] }))} />
            <div className="flex-1 min-h-0 overflow-y-auto -mx-1 px-1 pb-1">{tab === 'tool' ? <ToolPanel painter={painter} tex={tex} slots={false} area={() => [0, 0, tex.doc!.w, tex.doc!.h]} hint={d.editor.hint2d} /> : <LayersPanel tex={tex} doc={tex.doc} />}</div>
          </>}
        </aside>}
      </div>
      {renaming && <GuiForm gui={info} onClose={() => setRenaming(false)} onDone={(_, name) => { setRenaming(false); setInfo({ ...info, name }) }} />}
    </main>
  )
}
