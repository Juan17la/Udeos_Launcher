import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { api, onFileDrop } from '../../api/bridge'
import Button from '../../components/atoms/Button'
import { Checkbox } from '../../components/atoms/Field'
import { Redo, Sliders, Tiles, Undo, X, ZoomIn, ZoomOut } from '../../components/atoms/icons'
import SegmentedControl from '../../components/molecules/SegmentedControl'
import Tabs from '../../components/molecules/Tabs'
import { useRemembered } from '../../hooks/useRemembered'
import { signal, useSignal, type Signal } from '../../hooks/useSignal'
import { useApp } from '../../state'
import { messageOf } from '../../utils/errors'
import { guiTemplate, isSlot, maskAt } from '../../utils/guiTemplates'
import { readPicture } from '../../utils/picture'
import { pretty } from '../../utils/format'
import { activeLayer, addLayer, bounds, fitFloat, invert, withLayer, type Point, type Rect } from '../../utils/pixels'
import { dressSlots, LOOKS, raiseSlots, restyle, styled, type SlotLook } from '../../utils/slots'
import { DropArea } from '../instance/TabParts'
import type { PackModel, PackTexture, TexturePack } from '../../api/types'
import { useGameArt } from './gameArt'
import LayersPanel from './LayersPanel'
import ModelView from './ModelView'
import PixelCanvas, { type CanvasControls } from './PixelCanvas'
import QuickBar from './QuickBar'
import SelectionPanel from './SelectionPanel'
import SlotsPanel, { Sample } from './SlotsPanel'
import { groupOf } from './TextureBrowser'
import TexturePanel from './TexturePanel'
import ToolBar, { KEYS } from './ToolBar'
import ToolPanel from './ToolPanel'
import type { Painter, Tool } from './usePainter'
import { useSlotStyle } from './useSlotStyle'
import type { OpenTexture } from './useTexture'

type Tab = 'tool' | 'layers' | 'texture'

/** The open texture. One place for each question: which tool (left), what can
 *  be done with it (the options on the right, which fold away), and how to look
 *  at the picture (around it). */
export default function Workspace({ pack, textures, tex, painter, stamps, browser, browsing, onBrowse, onOpen, onSize, onReset, onError }: {
  pack: TexturePack; textures: PackTexture[]; tex: OpenTexture; painter: Painter; stamps: Record<string, number>; browser: ReactNode; browsing: boolean
  onBrowse: () => void; onOpen: (path: string) => void; onSize: () => void; onReset: () => void; onError: (m: string) => void
}) {
  const { t } = useApp()
  const e = t.dev.editor
  const path = tex.path!, doc = tex.doc!
  const info = textures.find((x) => x.path === path), group = groupOf(path)
  const template = useMemo(() => guiTemplate(path, pack.version), [path, pack.version])
  const unit = template ? doc.w / 256 : 1
  const [models, setModels] = useState<PackModel[]>([])
  const [view, setView] = useState<'flat' | 'both' | 'model'>('both')
  const [tab, setTab] = useState<Tab>('tool')
  const [panel, setPanel] = useRemembered('udeos.editor.options', true)
  /** The screen's slots and parts are being edited, in place of a tool. */
  const [slotting, setSlotting] = useState(false)
  const { style, done, keep } = useSlotStyle(pack.id)
  const [look, setLook] = useState<SlotLook>(style.all ?? LOOKS.classic)
  const [game, setGame] = useState(false), [guides, setGuides] = useState(true), [grid, setGrid] = useState(true), [repeat, setRepeat] = useState(false), [frame, setFrame] = useState(false)
  const [hover] = useState(() => signal<Point | null>(null))
  const canvas = useRef<CanvasControls | null>(null)
  // The open texture's own saves change nothing for the pictures around it.
  const stamp = useMemo(() => Math.max(0, ...Object.entries(stamps).filter(([p]) => p !== path).map(([, at]) => at)) || pack.createdAt, [stamps, path, pack.createdAt])
  const art = useGameArt(pack.id, textures, template, game, stamp)
  const strips = textures.filter((x) => x.animated).map((x) => x.path).join('\n'), animated = useMemo(() => new Set(strips.split('\n')), [strips])
  useEffect(() => { let off = false; api.TextureModels(pack.id, path).then((m) => { if (!off) setModels(m) }).catch(() => {}); return () => { off = true } }, [pack.id, path])
  useEffect(() => { hover.set(null) }, [path, hover])
  const shown = models.length ? view : 'flat', parts = slotting && !!template && panel && tab === 'tool', quick = !panel || tab !== 'tool'
  const hasSlots = !!template?.zones.some(isSlot)
  // The slots made on another screen, offered here in one press before anything else is done.
  const others = template ? styled(template, style) : [], offered = others.length > 0 && !done.includes(path) && !doc.layers.some((l) => l.slots)
  const dressLikeOthers = () => { tex.commit(others.reduce((d, [l, boxes]) => dressSlots(d, boxes, l, e.slots.layer), tex.base()!)); setLook(others[0][0]); keep(style, path) }
  /** With Select in hand, a click on the picture picks a slot. */
  const editParts = () => { painter.setTool('select'); setGame(false); setSlotting(true); setTab('tool'); setPanel(true) }
  const showTool = () => { setSlotting(false); setTab('tool') }
  const painting = useRef(painter); painting.current = painter

  /** Where an image goes: the selection, the screen on a GUI, or everything. A few pixels selected are a slip of the pointer: an image put there could not be seen. */
  const area = (): Rect => { const s = painter.sel && bounds(doc.layers[0].px, doc.w, doc.h, painter.sel); return s && Math.min(s[2], s[3]) >= Math.max(4, doc.w / 64) ? s : whole() }
  const whole = (): Rect => (template ? [0, 0, Math.round(template.w * unit), Math.round(template.h * unit)] : [0, 0, doc.w, info?.animated ? doc.w : doc.h])
  const place = async (get: () => Promise<{ name: string; url: string }>) => {
    try {
      const f = await get()
      if (!f.url) return
      const img = await readPicture(f.url)
      tex.commit(raiseSlots(addLayer(tex.base()!, f.name.slice(0, 32) || e.image, fitFloat(img, area())))); painter.setSel(null); painter.setTool('move'); showTool(); setGame(false)
      if (shown === 'model') setView('flat')
    } catch (x) { onError(messageOf(x)) }
  }
  const latest = useRef(place); latest.current = place
  useEffect(() => onFileDrop((paths) => { latest.current(() => api.ReadImage(paths[0])) }), [])

  // Everything on the keyboard. Paste waits a moment for the system's own paste event, which carries pictures copied elsewhere.
  const pasted = useRef(false)
  const act = useRef<(ev: KeyboardEvent) => void>(() => {})
  act.current = (ev) => {
    if (ev.target instanceof HTMLElement && ev.target.closest('dialog, textarea, select, input:not([type=range], [type=checkbox])')) return
    const k = ev.key.toLowerCase(), mod = ev.ctrlKey || ev.metaKey
    const run = (fn: () => void) => { ev.preventDefault(); fn() }
    if (mod) {
      if (k === 'z' && !ev.shiftKey) run(tex.undo)
      else if (k === 'y' || k === 'z') run(tex.redo)
      else if (k === 'c') run(painter.copy)
      else if (k === 'x') run(painter.cut)
      else if (k === 'v') { pasted.current = false; setTimeout(() => { if (!pasted.current) painter.paste() }, 60) }
      else if (k === 'a') run(() => painter.setSel(new Uint8Array(doc.w * doc.h).fill(1)))
      else if (k === 'd') run(() => painter.setSel(null))
      else if (k === 'i') run(() => painter.setSel(invert(painter.sel, doc.w * doc.h)))
      return
    }
    if (ev.altKey) return
    const f = painter.tool === 'move' ? activeLayer(doc).float : undefined
    const step = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[k]
    const tool = (Object.keys(KEYS) as Tool[]).find((x) => KEYS[x].toLowerCase() === k)
    if (step && f) { if (!(ev.target instanceof HTMLInputElement)) run(() => tex.commit(withLayer(tex.base()!, doc.active, { float: { ...f, x: f.x + step[0] * (ev.shiftKey ? 8 : 1), y: f.y + step[1] * (ev.shiftKey ? 8 : 1) } }))) }
    else if (k === 'delete' || k === 'backspace') run(painter.clear)
    else if (k === 'escape') painter.setSel(null)
    else if (tool) { painter.setTool(tool); showTool() }
    else if (k === 'f') setPanel(!panel)
    else if (k === 'x') painter.swap()
    else if (k === '[') painter.set({ size: Math.max(1, painter.options.size - 1) })
    else if (k === ']') painter.set({ size: Math.min(64, painter.options.size + 1) })
    else if (k === '+' || k === '=') canvas.current?.zoom(1.25)
    else if (k === '-') canvas.current?.zoom(0.8)
    else if (k === '0') canvas.current?.fit()
  }
  useEffect(() => {
    const key = (ev: KeyboardEvent) => act.current(ev)
    const paste = (ev: ClipboardEvent) => {
      const file = [...(ev.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'))
      if (!file || (ev.target instanceof HTMLElement && ev.target.closest('dialog, input'))) return
      pasted.current = true
      latest.current(() => new Promise((ok, fail) => { const r = new FileReader(); r.onload = () => ok({ name: '', url: String(r.result) }); r.onerror = () => fail(r.error); r.readAsDataURL(file) }))
    }
    window.addEventListener('keydown', key); window.addEventListener('paste', paste)
    return () => { window.removeEventListener('keydown', key); window.removeEventListener('paste', paste) }
  }, [])

  const partAt = useCallback(([x, y]: Point) => template && maskAt(template, x / unit, y / unit, doc.w, doc.h, unit, frame), [template, unit, doc.w, doc.h, frame])
  const tinted = models.some((m) => m.elements.some((el) => Object.values(el.faces).some((f) => f.texture === path && f.tintindex !== undefined)))
  const note = tinted ? e.tinted : info?.animated ? e.animated : undefined
  const check = (label: string, on: boolean, run: (on: boolean) => void, title?: string) => <span className="flex" title={title}><Checkbox className="text-xs! gap-1.5!" label={label} checked={on} onChange={(ev) => run(ev.target.checked)} /></span>

  return (
    <div className="relative flex-1 min-h-0 flex gap-3 p-1">
      {browser && <div className="grid min-h-0 w-54 flex-none max-[1559px]:absolute max-[1559px]:z-20 max-[1559px]:left-26 max-[1559px]:top-12 max-[1559px]:bottom-1 max-[1559px]:w-80">{browser}</div>}
      <ToolBar painter={painter} parts={template && { label: hasSlots ? e.slots.tab : e.tabs.parts, hint: hasSlots ? `${e.slots.edit}. ${e.slots.hint}` : e.partsHint, on: parts }} onParts={editParts} onPick={showTool} onImage={() => place(api.PickImage)} />

      <section className="@container flex-1 min-w-0 min-h-0 flex flex-col gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <Button size="sm" variant="idle" className={browsing ? 'selected' : ''} aria-pressed={browsing} title={t.dev.textures} aria-label={t.dev.textures} onClick={onBrowse}><Tiles size={14} /><span className="hidden @min-[620px]:inline">{t.dev.textures}</span></Button>
          <span className="min-w-0 truncate font-semibold" title={path}>{path === 'pack.png' ? t.dev.icon : pretty(path)}</span>
          <span className="flex-1 hidden @min-[620px]:inline text-xs text-muted whitespace-nowrap" role="status">{tex.saving ? e.saving : info?.edited ? e.saved : ''}</span>
          <span className="flex-1 @min-[620px]:hidden" />
          <span className="flex gap-2">
            <Button size="sm" square variant="idle" title={t.skins.editor.undo} aria-label={t.skins.editor.undo} disabled={!tex.canUndo} onClick={tex.undo}><Undo size={15} /></Button>
            <Button size="sm" square variant="idle" title={t.skins.editor.redo} aria-label={t.skins.editor.redo} disabled={!tex.canRedo} onClick={tex.redo}><Redo size={15} /></Button>
          </span>
          {models.length > 0 && <SegmentedControl className="shrink-0 [&>button]:shrink-0 [&>button]:px-2.5!" aria-label={e.model} value={view} onChange={setView} options={(['flat', 'both', 'model'] as const).map((v) => ({ value: v, label: e.views[v] }))} />}
          {template?.title && <SegmentedControl className="shrink-0 [&>button]:shrink-0 [&>button]:px-2.5!" aria-label={t.dev.groups.gui} value={game ? 'game' : 'edit'} onChange={(v) => setGame(v === 'game')} options={(['edit', 'game'] as const).map((v) => ({ value: v, label: e.guiViews[v] }))} />}
          <Button size="sm" variant="idle" className={`shrink-0 ${panel ? 'selected' : ''}`} aria-pressed={panel} title={e.optionsHint} aria-label={e.optionsLabel} onClick={() => setPanel(!panel)}><Sliders size={14} /><span className="hidden @min-[620px]:inline">{e.optionsLabel}</span></Button>
        </div>
        {offered && !game && !parts && (
          <div className="flex items-center gap-3 pl-1.5 pr-2 py-1.5 bg-panel-2 edged" role="status">
            <Sample look={others[0][0]} /><span className="flex-1 min-w-0 text-[13px] font-semibold leading-tight">{e.slots.offer}</span>
            <Button size="sm" variant="primary" onClick={dressLikeOthers}>{e.apply}</Button>
            <Button size="sm" square variant="ghost" title={e.slots.decline} aria-label={e.slots.decline} onClick={() => keep(style, path)}><X size={12} /></Button>
          </div>
        )}
        <DropArea className="@container flex-1 min-h-0 grid">
          <div className={`min-h-0 grid gap-3 ${shown === 'both' ? '@min-[440px]:grid-cols-2 @max-[439px]:grid-rows-2' : ''}`}>
            {shown !== 'model' && <div className="relative well overflow-hidden min-w-0 min-h-0">
              <PixelCanvas tex={tex} painter={painter} template={template} unit={unit} guides={guides} game={game} art={art} grid={grid} repeat={repeat} controls={canvas} hover={hover} partAt={partAt} label={pretty(path)} />
              {!game && <Position hover={hover} />}
            </div>}
            {shown !== 'flat' && <div className="relative well overflow-hidden min-w-0 min-h-0">
              <ModelView pack={pack.id} path={path} w={doc.w} shown={tex.shown} models={models} animated={animated} painter={painting} grid={grid} hover={hover} onOther={onOpen} stamp={stamp} />
            </div>}
          </div>
        </DropArea>
        {game ? <p className="m-0 text-xs text-muted">{e.hintGame}</p> : <div className="flex items-center gap-4 min-w-0 min-h-8">
          {quick && <QuickBar painter={painter} tex={tex} onColor={() => { showTool(); setPanel(true) }} />}
          <span className={`gap-4 ${quick ? 'hidden @min-[700px]:flex' : 'flex'}`}>
            {check(e.gridShort, grid, setGrid)}
            {template && check(e.guides, guides, setGuides)}
            {group === 'block' && check(e.repeat, repeat, setRepeat, e.repeatHint)}
          </span>
          <span className="flex-1" />
          {shown !== 'model' && <span className="flex gap-2.5">
            <Button size="sm" square variant="idle" title={t.skins.editor.zoomOut} aria-label={t.skins.editor.zoomOut} onClick={() => canvas.current?.zoom(0.8)}><ZoomOut size={14} /></Button>
            <Button size="sm" variant="idle" className="px-2!" title={e.fitView} onClick={() => canvas.current?.fit()}>{e.fitShort}</Button>
            <Button size="sm" square variant="idle" title={t.skins.editor.zoomIn} aria-label={t.skins.editor.zoomIn} onClick={() => canvas.current?.zoom(1.25)}><ZoomIn size={14} /></Button>
          </span>}
        </div>}
        {note && <p className="m-0 truncate text-xs text-muted" title={note}>{note}</p>}
      </section>

      {panel && <aside className="panel flex-none w-62 min-[1100px]:w-72 min-h-0 flex flex-col gap-3 p-3" aria-label={e.optionsLabel}>
        {painter.sel && !parts && <SelectionPanel painter={painter} tex={tex} />}
        <Tabs value={tab} onChange={setTab} options={(['tool', 'layers', 'texture'] as const).map((v) => ({ value: v, label: e.tabs[v] }))} />
        <div className="flex-1 min-h-0 overflow-y-auto -mx-1 px-1 pb-1">
          {parts ? <><SlotsPanel template={template!} painter={painter} tex={tex} look={look} onLook={setLook} onWorn={(boxes, l) => keep(restyle(style, template!, boxes, l), path)} same={others.length ? dressLikeOthers : undefined} frame={frame} onFrame={setFrame} onEdit={() => setGame(false)} />{painter.sel && <div className="mt-4 p-0.5"><SelectionPanel painter={painter} tex={tex} /></div>}</>
            : tab === 'tool' ? <ToolPanel painter={painter} tex={tex} slots={!!template} area={area} hint={shown === 'model' ? e.hint3d : e.hint2d} />
            : tab === 'layers' ? <LayersPanel tex={tex} doc={doc} />
            : <TexturePanel painter={painter} tex={tex} preview={group === 'block' ? 'tiles' : group === 'item' ? 'slot' : null} animated={!!info?.animated} note={note} canReset={!!info?.edited || tex.canUndo} onSize={onSize} onReset={onReset} />}
        </div>
      </aside>}
    </div>
  )
}

/** The pixel under the pointer. */
function Position({ hover }: { hover: Signal<Point | null> }) {
  const p = useSignal(hover)
  return p && <span className="absolute left-0 bottom-0 px-1.5 py-0.5 bg-panel text-xs text-muted tabular-nums pointer-events-none">{p[0]}, {p[1]}</span>
}
