import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { api, gameTextureURL, onFileDrop } from '../../api/bridge'
import Button from '../../components/atoms/Button'
import { Checkbox } from '../../components/atoms/Field'
import { Copy, Download, Fit, Folder, Merge, MirrorX, Move, Plus, Redo, Reset, Trash, Turn, Undo, X, ZoomIn } from '../../components/atoms/icons'
import BackButton from '../../components/molecules/BackButton'
import ErrorMessage from '../../components/molecules/ErrorMessage'
import SegmentedControl from '../../components/molecules/SegmentedControl'
import StatusMessage from '../../components/molecules/StatusMessage'
import Tabs from '../../components/molecules/Tabs'
import { signal } from '../../hooks/useSignal'
import { useApp } from '../../state'
import { fmt } from '../../i18n/format'
import { messageOf } from '../../utils/errors'
import { addCube, cover, fits, gameFace, group, isLocked, membersOf, mirror, move, movesIn, paste, pickMore, rebuild, remove, sideOn, SIDES, takers, ungroup, withCube, type Model, type Picked, type Side, type Source, type Vec } from '../../utils/model'
import { pretty } from '../../utils/format'
import { animationWord, momentsOf, moveKeys, TICK } from '../../utils/mob'
import { readPicture } from '../../utils/picture'
import { addLayer, fitFloat, type Doc, type Image, type Point } from '../../utils/pixels'
import { DropArea } from '../instance/TabParts'
import LayersPanel from '../development/LayersPanel'
import PixelCanvas, { type CanvasControls } from '../development/PixelCanvas'
import SelectionPanel from '../development/SelectionPanel'
import ToolBar, { KEYS } from '../development/ToolBar'
import ToolPanel from '../development/ToolPanel'
import { usePainter, type Tool } from '../development/usePainter'
import { useTexture } from '../development/useTexture'
import AnimatePanel from './AnimatePanel'
import BuildPanel from './BuildPanel'
import CoverPanel, { CubesPanel } from './CoverPanel'
import GameTextureDialog from './GameTextureDialog'
import ModelForm from './ModelForm'
import Stage, { type BuildTool, type StageControls } from './Stage'
import Timeline from './Timeline'
import type { MadeModel } from '../../api/types'
import { gamePaint, MODEL, useGameTextures } from './work'

const NOTHING: Picked = { cubes: [] }
const BUILD_KEYS: Record<BuildTool, string> = { move: 'V', size: 'S', turn: 'R' }
/** Copied cubes, with the model they came from: they can be pasted into another one. */
let clipboard: { doc: Doc; picked: Picked } | null = null

/** A model: its cubes (Build) and what is painted on them (Paint). Both are
 *  one document with one undo (Doc.model), saved by the texture editor's autosave. */
export default function ModelEditor({ id }: { id: string }) {
  const { t, back } = useApp()
  const m = t.models, e = m.editor, d = t.dev
  const [info, setInfo] = useState<MadeModel | null>(null)
  const [step, setStep] = useState<'build' | 'paint' | 'animate'>('build')
  const [tool, setTool] = useState<BuildTool>('move')
  const [picked, setPicked] = useState<Picked>(NOTHING)
  const [tab, setTab] = useState<'tool' | 'layers'>('tool')
  const [grid, setGrid] = useState(true)
  const [choosing, setChoosing] = useState<{ id: number; sides: readonly Side[] } | null>(null)
  const [notMine, setNotMine] = useState<{ id: number; side: Side } | null>(null)
  /** The texture that clicks put on sides, while painting. When cubes are being picked instead, the last one they were filled with. */
  const [texture, setTexture] = useState<{ name: string; url: string; img: Image } | null>(null), [stretched, setStretched] = useState(false), [finding, setFinding] = useState<'sides' | 'cubes' | null>(null)
  const [picking, setPicking] = useState(false), [parts, setParts] = useState<Side[]>([])
  const [renaming, setRenaming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ kind: 'neutral' | 'success' | 'error'; text: string; folder?: boolean; /** What was made can be undone, while nothing else was. */ undo?: Doc } | null>(null)
  /** What was picked when it was not clear which group the cubes go to. */
  const [asking, setAsking] = useState<Picked | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [hover] = useState(() => signal<Point | null>(null))
  /** The open animation, and the moment of it that shows. */
  const [animation, setAnimation] = useState<number | null>(null), [playing, setPlaying] = useState(false), [time] = useState(() => signal(0))
  const canvas = useRef<CanvasControls | null>(null), stage = useRef<StageControls | null>(null)

  const home = useMemo(() => ({ id, scale: 1 }), [id])
  const tex = useTexture(home, useCallback(() => {}, []), MODEL)
  const painter = usePainter(tex, d.editor.image), { setSel } = painter, painting = useRef(painter)
  const { open } = tex
  useEffect(() => { api.GetModel(id).then((x) => { setInfo(x); return open(id) }).catch((x) => setError(messageOf(x))) }, [id]) // eslint-disable-line react-hooks/exhaustive-deps -- `open` changes with the language, which must not drop the undo
  const model = tex.doc?.model, game = useGameTextures(model)
  const moves = step === 'animate' ? model?.animations?.find((a) => a.id === animation) ?? model?.animations?.[0] : undefined
  const { id: moving, seconds = 1, loop } = moves ?? {}
  useEffect(() => { setPlaying(false); time.set(0) }, [moving, time])
  useEffect(() => {
    if (!playing || moving === undefined) return
    // From the start again when it had ended.
    let raf = 0, from = performance.now() - (time.get() >= seconds - 1e-6 ? 0 : time.get()) * 1000
    const run = () => {
      const t = (performance.now() - from) / 1000
      if (t >= seconds && !loop) { time.set(seconds); setPlaying(false); return }
      if (t >= seconds) from += Math.floor(t / seconds) * seconds * 1000
      time.set(t % seconds); raf = requestAnimationFrame(run)
    }
    raf = requestAnimationFrame(run)
    return () => { cancelAnimationFrame(raf); time.set(Math.min(seconds, Math.round(time.get() / TICK) * TICK)) } // where a pose can be kept
  }, [playing, moving, seconds, loop, time])
  // Undo may take away what is picked, and another layout moves everything a selection was drawn around.
  useEffect(() => { if (model && picked !== NOTHING && !membersOf(model, picked).length) setPicked(NOTHING) }, [model, picked])
  const sheet = model?.cubes.map((c) => [...c.at, ...c.box].join()).join('|')
  useEffect(() => { setSel(null); hover.set(null) }, [sheet, step, setSel, hover])
  useEffect(() => { if (!note) return; const timer = setTimeout(() => setNote(null), note.folder ? 12000 : 5000); return () => clearTimeout(timer) }, [note])
  const refuse = useCallback((text: string) => setNote({ kind: 'error', text }), [])

  /** Takes the changed model, texture and all; false when the game could not show it. */
  const change = (next: Model, sources?: Map<number, Source>): boolean => {
    const base = tex.base()!, was = base.model!
    if (!fits(next) && fits(was)) { refuse(next.size === was.size ? e.limit : e.limitSize); tex.cancel(); return false }
    const made = rebuild(base, next, sources)
    if (!made) { refuse(e.tooBig); tex.cancel(); return false }
    tex.commit(made)
    return true
  }
  const locked = !!model && isLocked(model, picked), any = !!model && membersOf(model, picked).length > 0
  const pick = (cube: number | null, more: boolean) => {
    if (cube === null) { if (!more) setPicked(NOTHING); return }
    if (step === 'animate') { const g = model!.cubes.find((c) => c.id === cube)?.group; if (g === undefined) refuse(e.animate.loose); else setPicked({ cubes: [], group: g }); return }
    setPicked((p) => (more ? pickMore(model!, p, [cube]) : { cubes: [cube] }))
  }
  const stop = () => setPlaying(false)
  const go = (v: typeof step) => { stop(); setStep(v); if (v === 'animate') { if (tool === 'size') setTool('turn'); if (picked.group === undefined) setPicked(NOTHING) } }
  const act = {
    add: () => { const { model: next, id: cube } = addCube(model!, `${e.cube} ${model!.cubes.length + 1}`); if (change(next)) setPicked({ cubes: [cube] }) },
    paste: (from: Doc, what: Picked) => { const p = paste(model!, from, what); if (p.sources.size && change(p.model, p.sources)) { setPicked(p.picked); setTool('move') } },
    copy: () => { if (any) act.paste(tex.base()!, picked) },
    mirror: () => { if (any && !locked) { const r = mirror(model!, tex.base()!, picked); change(r.model, r.sources) } },
    join: (into?: number) => {
      if (!any || locked) return
      const g = group(model!, picked, `${e.group} ${model!.groups.length + 1}`, into)
      if (g) { if (g.model === model || change(g.model)) setPicked(g.picked) }
      else if (takers(model!, picked).length) setAsking(picked)
      else refuse(e.joinMoving)
    },
    split: () => {
      const g = model!.groups.find((x) => x.id === picked.group), { animations, look } = movesIn(model!, g!), name = g!.name
      if (!change(ungroup(model!, g!.id))) return
      setPicked(NOTHING)
      const lost = [animations.length && fmt(e.lostMoves, { name, list: animations.map((a) => animationWord(t.mods.mob.states, a)).join(', ') }), look && fmt(e.lostLook, { name })].filter(Boolean)
      if (lost.length) setNote({ kind: 'neutral', text: lost.join(' '), undo: tex.base()! })
    },
    remove: () => { if (any && !locked && change(remove(model!, picked))) setPicked(NOTHING) },
  }
  const place = async (get: () => Promise<{ name: string; url: string }>) => {
    try {
      const f = await get()
      if (!f.url) return
      const img = await readPicture(f.url), base = tex.base()!
      tex.commit(addLayer(base, f.name.slice(0, 32) || d.editor.image, fitFloat(img, [0, 0, base.w, base.h]))); setSel(null); painter.setTool('move'); setTab('tool')
    } catch (x) { setError(messageOf(x)) }
  }
  /** Takes a texture in hand, so from now on clicks put it on sides, or fills the picked cubes with it. */
  const take = async (get: () => Promise<{ name: string; url: string; img?: Image }>, what: typeof finding) => {
    try {
      const f = await get()
      if (!f.url) return
      const img = f.img ?? await readPicture(f.url)
      const next = { name: f.name, url: f.url, img }
      setTexture(next); setNotMine(null); painter.setTool('pencil'); setTab('tool'); go('paint'); setPicking(what === 'cubes')
      if (what === 'cubes') fill(next)
    } catch (x) { setError(messageOf(x)) }
    setFinding(null)
  }
  const takeGame = (path: string) => take(async () => {
    const img = await gamePaint(path)
    if (!img) throw new Error(e.texture.unread)
    return { name: pretty(path), url: gameTextureURL(path), img }
  }, finding)
  /** Puts it on some sides of these cubes, or on every side that shows. */
  const put = (cubes: number[], only: Side[] = [], what = texture!) => {
    const base = tex.base()!, sides = base.model!.cubes.filter((c) => cubes.includes(c.id)).flatMap((c) => (only.length ? only : SIDES.filter((s) => !c.faces[s]?.off)).map((s) => ({ id: c.id, side: s })))
    if (sides.length) tex.commit(cover(base, sides, what.img, stretched))
  }
  const fill = (what = texture!) => put(membersOf(tex.base()!.model!, picked).map((c) => c.id), parts, what)
  const cubing = step === 'paint' && picking
  const brush = !texture && !picking ? painter : { ...painter, down: (p: Point, k: Parameters<typeof painter.down>[1]) => {
    if (k.right || k.alt) { painter.down(p, k); return }
    const on = sideOn(tex.base()!.model!, p)
    if (picking) pick(on?.id ?? null, k.shift)
    else if (on) put([on.id], k.shift ? [] : [on.side])
  } }
  painting.current = brush
  const dropped = useRef(take); dropped.current = (get) => take(get, cubing && any ? 'cubes' : 'sides')
  useEffect(() => onFileDrop((paths) => { dropped.current(() => api.ReadImage(paths[0]), null) }), [])

  const pickCubes = () => { setPicking(true); setNotMine(null); painter.setTool('pencil'); setTab('tool') }
  const keys = useRef<(ev: KeyboardEvent) => void>(() => {})
  keys.current = (ev) => {
    if (!model || ev.defaultPrevented || document.querySelector('dialog[open]') || (ev.target instanceof HTMLElement && ev.target.closest('textarea, select, input:not([type=range], [type=checkbox])'))) return
    const k = ev.key.toLowerCase(), run = (fn: () => void) => { ev.preventDefault(); fn() }, build = step === 'build'
    if ((ev.ctrlKey || ev.metaKey) && (step !== 'animate' || k === 'z' || k === 'y')) {
      if (k === 'z' && !ev.shiftKey) run(tex.undo)
      else if (k === 'y' || k === 'z') run(tex.redo)
      else if (cubing && 'cxv'.includes(k)) return // they are for pixels, and none are picked
      else if (k === 'c') run(() => { if (!build) painter.copy(); else if (any) clipboard = { doc: tex.base()!, picked } })
      else if (k === 'x') run(() => { if (!build) painter.cut(); else if (any && !locked) { clipboard = { doc: tex.base()!, picked }; act.remove() } })
      else if (k === 'v') run(() => { if (!build) painter.paste(); else if (clipboard) act.paste(clipboard.doc, clipboard.picked) })
      else if (k === 'd') run(() => { if (build) act.copy(); else if (cubing) setPicked(NOTHING); else setSel(null) })
      else if (k === 'a') run(() => { if (build || cubing) setPicked({ cubes: model.cubes.map((c) => c.id) }); else setSel(new Uint8Array(tex.doc!.w * tex.doc!.h).fill(1)) })
      return
    }
    if (ev.altKey) return
    if (k === 'escape' && stage.current?.cancel()) return
    if (k === '1') { stage.current?.look(2, -1); return }
    if (k === '3') { stage.current?.look(0, 1); return }
    if (k === '7') { stage.current?.look(1, 1); return }
    if (k === 'f') { stage.current?.focus(); return }
    if (k === '0') { stage.current?.reset(); canvas.current?.fit(); return }
    if (step === 'animate') {
      const by = k === 'arrowleft' ? -TICK : k === 'arrowright' ? TICK : 0
      if (!moves || ev.target instanceof HTMLInputElement) return
      if (k === ' ') { if (!(ev.target instanceof HTMLButtonElement)) run(() => setPlaying(!playing)) }
      else if (by) run(() => { stop(); time.set(Math.max(0, Math.min(moves.seconds, Math.round((time.get() + by) / TICK) * TICK))) })
      else if ((k === 'delete' || k === 'backspace') && picked.group !== undefined) { const at = momentsOf(moves, picked.group).find((t) => Math.abs(t - time.get()) < TICK / 2); if (at !== undefined) run(() => change(moveKeys(model, moves.id, picked.group!, at, null))) }
      else if (k === 'v') setTool('move')
      else if (k === 'r') setTool('turn')
      return
    }
    if (!build) {
      const next = (Object.keys(KEYS) as Tool[]).find((x) => KEYS[x].toLowerCase() === k)
      if (k === 'delete' || k === 'backspace') { if (!cubing) run(painter.clear) }
      else if (k === 'escape' && cubing) { if (any) setPicked(NOTHING); else { setPicking(false); setTexture(null) } }
      else if (k === 'c') pickCubes()
      else if (k === 'escape') { if (texture) setTexture(null); else setSel(null) }
      else if (k === 't') run(() => setFinding('sides')) // or the search box it opens gets the letter
      else if (next) { setTexture(null); setPicking(false); painter.setTool(next); setTab('tool') }
      else if (k === 'x') painter.swap()
      else if (k === '[') painter.set({ size: Math.max(1, painter.options.size - 1) })
      else if (k === ']') painter.set({ size: Math.min(64, painter.options.size + 1) })
      return
    }
    const at = ({ arrowleft: [0, -1], arrowright: [0, 1], arrowup: [ev.shiftKey ? 2 : 1, 1], arrowdown: [ev.shiftKey ? 2 : 1, -1] } as Record<string, [number, number]>)[k]
    const way = at && stage.current && stage.current.ways()[at[0]].map((n) => n * at[1]) as Vec
    const next = (Object.keys(BUILD_KEYS) as BuildTool[]).find((x) => BUILD_KEYS[x].toLowerCase() === k)
    if (way) { if (any && !locked && !(ev.target instanceof HTMLInputElement)) run(() => change(move(model, picked, way))) }
    else if (k === 'delete' || k === 'backspace') run(act.remove)
    else if (k === 'escape') setPicked(NOTHING)
    else if (next) setTool(next)
  }
  useEffect(() => { const on = (ev: KeyboardEvent) => keys.current(ev); window.addEventListener('keydown', on); return () => window.removeEventListener('keydown', on) }, [])

  const download = async () => {
    setBusy(true); setError(null)
    try { await tex.flush(); await api.ExportModel(id); setNote({ kind: 'success', text: fmt(e.downloaded, { name: info!.name }), folder: true }) } catch (x) { setError(messageOf(x)) }
    setBusy(false)
  }
  /** The side goes from the game's texture to the player's own paint, which was there all along. */
  const paintSide = () => { const s = notMine!; setNotMine(null); change(withCube(model!, s.id, (c) => ({ ...c, faces: { ...c.faces, [s.side]: {} } }))) }

  const places = step === 'build' && model && asking === picked ? takers(model, picked) : []
  const animate = moving === undefined ? null : { id: moving, time, onGrab: stop }
  const problem = error ?? tex.error
  if (!info || !model || !tex.doc) return <main className="flex flex-col px-8 pb-6"><BackButton inner="px-0!" />{problem && <ErrorMessage message={problem} action={<Button variant="idle" size="sm" onClick={back}>{t.common.close}</Button>} />}</main>
  const tile = (key: string, icon: ReactNode, label: string, title: string, run: () => void, on?: boolean, off?: boolean) => (
    <button key={key} type="button" aria-pressed={on} title={title} disabled={off} onClick={run} className={`flex-none flex flex-col items-center justify-center gap-1 w-19 h-12 [@media(max-height:680px)]:h-10 [@media(max-height:680px)]:gap-0.5 cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${on ? 'selected' : 'bg-transparent enabled:hover:bg-idle'}`}>
      <span className="flex">{icon}</span><span className="max-w-full px-0.5 truncate text-[11px] leading-tight font-semibold">{label}</span>
    </button>
  )
  return (
    <main className="flex flex-col gap-3 pl-6 pr-6 pb-5 overflow-hidden!">
      <header className="flex items-center gap-3 min-w-0">
        <BackButton inner="px-0! pl-2!" />
        <button type="button" title={m.rename} onClick={() => setRenaming(true)} className="min-w-0 bg-transparent cursor-pointer hover:text-primary-hover"><span className="block font-display text-xl truncate">{info.name}</span></button>
        <span className="hidden min-[900px]:inline-flex tag bg-tag-gray">{m.kinds[model.kind]}</span>
        <span className="flex-1 text-xs text-muted whitespace-nowrap" role="status">{tex.saving ? d.editor.saving : d.editor.saved}</span>
        <Button size="sm" square variant="idle" title={t.skins.editor.undo} aria-label={t.skins.editor.undo} disabled={!tex.canUndo} onClick={tex.undo}><Undo size={15} /></Button>
        <Button size="sm" square variant="idle" title={t.skins.editor.redo} aria-label={t.skins.editor.redo} disabled={!tex.canRedo} onClick={tex.redo}><Redo size={15} /></Button>
        <SegmentedControl className="shrink-0" aria-label={e.step} value={step} onChange={go} options={(model.kind === 'mob' ? (['build', 'paint', 'animate'] as const) : (['build', 'paint'] as const)).map((v) => ({ value: v, label: e.steps[v] }))} />
        <Button variant="secondary" size="sm" title={model.kind === 'mob' ? e.downloadMobHint : e.downloadHint} loading={busy} onClick={download}><span className="flex text-primary-hover"><Download size={13} /></span>{e.download}</Button>
      </header>
      {problem && <ErrorMessage message={problem} onDismiss={() => { setError(null); tex.setError(null) }} />}
      <div className="flex-1 min-h-0 flex gap-3 p-1">
        {step === 'paint' ? <ToolBar painter={painter} parts={{ label: e.texture.tool, hint: `${e.texture.toolHint} (T)`, on: !!texture && !picking }} onParts={() => setFinding('sides')} cubes={{ label: e.cubes, hint: `${e.fillCubes.hint} (C)`, on: picking, run: pickCubes }} onPick={() => { setTab('tool'); setTexture(null); setPicking(false) }} onImage={() => { setTexture(null); setPicking(false); place(api.PickImage) }} /> : (
          <nav className="panel p-1.5 flex flex-col gap-0.5 overflow-y-auto [scrollbar-width:none]" aria-label={t.skins.editor.toolbar}>
            {([['move', <Move key="i" size={17} />], ['size', <Fit key="i" size={17} />], ['turn', <Turn key="i" size={17} />]] as const).map(([k, icon]) => tile(k, icon, e.tools[k], e.toolHints[k], () => setTool(k), tool === k, step === 'animate' && k === 'size'))}
            {step === 'build' && <><hr className="w-full my-1.5 h-0.5 flex-none border-0 bg-line" />
            {tile('add', <Plus size={17} />, e.add, e.add, act.add)}
            {tile('copy', <Copy size={17} />, e.copy, `${e.copy} (Ctrl+D)`, act.copy, undefined, !any)}
            {tile('mirror', <MirrorX size={17} />, e.mirror, e.mirrorHint, act.mirror, undefined, !any || locked)}
            {tile('join', picked.group === undefined ? <Folder size={17} /> : <Merge size={17} />, picked.group === undefined ? e.join : e.split, picked.group === undefined ? e.joinHint : e.split, () => (picked.group === undefined ? act.join() : act.split()), undefined, !any || locked)}
            {tile('remove', <Trash size={17} />, e.remove, `${e.remove} (Del)`, act.remove, undefined, !any || locked)}</>}
          </nav>
        )}
        <section className="@container flex-1 min-w-0 min-h-0 flex flex-col gap-2.5">
          {notMine && step === 'paint' && <div className="flex items-center gap-3 pl-3 pr-2 py-1.5 bg-panel-2 edged" role="status"><span className="flex-1 text-[13px] font-semibold">{e.notYours}</span><Button size="sm" variant="primary" onClick={paintSide}>{e.paintIt}</Button></div>}
          {places.length > 1 && <div className="flex flex-wrap items-center gap-2.5 pl-3 pr-2 py-1.5 bg-panel-2 edged" role="status"><span className="flex-1 min-w-40 text-[13px] font-semibold">{e.joinWhere}</span>{places.map((g) => <Button key={g.id} size="sm" variant="secondary" onClick={() => act.join(g.id)}><Folder size={13} />{g.name}</Button>)}<Button size="sm" square variant="ghost" title={t.common.cancel} aria-label={t.common.cancel} onClick={() => setAsking(null)}><X size={12} /></Button></div>}
          <DropArea className="@container flex-1 min-h-0 grid">
            <div className={`min-h-0 grid gap-3 ${step === 'paint' ? '@min-[440px]:grid-cols-2 @max-[439px]:grid-rows-2' : ''}`}>
              {step === 'paint' && <div className="relative well overflow-hidden min-w-0 min-h-0"><PixelCanvas tex={tex} painter={brush} template={null} unit={1} guides={false} game={false} art={null} grid={grid} repeat={false} controls={canvas} hover={hover} partAt={() => null} label={info.name} /></div>}
              <div className="relative well overflow-hidden min-w-0 min-h-0 flex"><Stage tex={tex} game={game} painter={step === 'paint' && !picking ? painting : null} tool={step === 'paint' ? null : tool} picked={picked} onPick={pick} onChange={change} onLimit={() => refuse(e.limit)} onGameSide={(cube, side, all) => { if (texture) put([cube], all ? [] : [side]); else setNotMine({ id: cube, side }) }} hover={hover} grid={grid} controls={stage} animate={animate} /></div>
            </div>
          </DropArea>
          {moves && <Timeline model={model} animation={moves} group={picked.group} time={time} playing={playing} onPlay={setPlaying} onGroup={(group) => setPicked({ cubes: [], group })} onMove={(group, from, to) => change(moveKeys(model, moves.id, group, from, to))} onRemove={(group, t) => change(moveKeys(model, moves.id, group, t, null))} />}
          <div className="flex items-center gap-4 min-h-8 text-xs text-muted">
            <span className="flex-1 min-w-0">{step === 'build' ? e.hint : step === 'animate' ? e.animate.hint : picking ? e.fillCubes.how : texture ? e.texture.how : `${d.editor.hint3d}. ${e.onlySides}`}</span>
            {step === 'paint' && <Checkbox className="text-xs! gap-1.5!" label={d.editor.gridShort} checked={grid} onChange={(ev) => setGrid(ev.target.checked)} />}
            {(step !== 'paint' || picking) && <Button size="sm" square variant="idle" title={e.focus} aria-label={e.focus} disabled={!any} onClick={() => stage.current?.focus()}><ZoomIn size={14} /></Button>}
            <Button size="sm" square variant="idle" title={e.reset} aria-label={e.reset} onClick={() => { stage.current?.reset(); canvas.current?.fit() }}><Reset size={14} /></Button>
          </div>
        </section>
        <aside className="panel flex-none w-62 min-[1100px]:w-72 min-h-0 flex flex-col gap-3 p-3" aria-label={d.editor.optionsLabel}>
          {step === 'build' ? <div className="flex-1 min-h-0 overflow-y-auto -mx-1 px-1 pb-1"><BuildPanel model={model} picked={picked} onPick={setPicked} onChange={change} onGame={(cube, sides) => setChoosing({ id: cube, sides })} /></div> : step === 'animate' ? <div className="flex-1 min-h-0 overflow-y-auto -mx-1 px-1 pb-1"><AnimatePanel model={model} animation={moves} picked={picked} time={time} onOpen={setAnimation} onChange={change} /></div> : <>
            {painter.sel && <SelectionPanel painter={painter} tex={tex} />}
            <Tabs value={tab} onChange={setTab} options={(['tool', 'layers'] as const).map((v) => ({ value: v, label: d.editor.tabs[v] }))} />
            <div className="flex-1 min-h-0 overflow-y-auto -mx-1 px-1 pb-1">{tab === 'tool' && picking ? <CubesPanel model={model} picked={picked} onPick={setPicked} onChange={change} sides={parts} onSides={setParts} texture={texture} stretched={stretched} onStretched={setStretched} onFill={() => fill()} onFind={() => setFinding('cubes')} /> : tab === 'tool' && texture ? <CoverPanel texture={texture} stretched={stretched} onStretched={setStretched} onAll={() => put(model.cubes.filter((c) => !c.hidden && !model.groups.find((g) => g.id === c.group)?.hidden).map((c) => c.id))} onOther={() => setFinding('sides')} onDone={() => setTexture(null)} /> : tab === 'tool' ? <ToolPanel painter={painter} tex={tex} slots={false} area={() => [0, 0, tex.doc!.w, tex.doc!.h]} hint={d.editor.hint2d} /> : <LayersPanel tex={tex} doc={tex.doc} />}</div>
          </>}
        </aside>
      </div>
      {note && (!note.undo || note.undo === tex.doc) && <StatusMessage kind={note.kind} className="fixed bottom-5 right-8 z-60 w-88" headline={note.undo ? <span className="flex items-center justify-between gap-3">{note.text}<Button size="sm" variant="secondary" onClick={() => { tex.undo(); setNote(null) }}>{t.instance.undo}</Button></span> : note.text} detail={note.folder && <span className="block mt-2"><Button size="sm" variant="idle" onClick={() => api.OpenDownloads()}>{d.openFolder}</Button></span>} onDismiss={() => setNote(null)} />}
      {renaming && <ModelForm model={info} onClose={() => setRenaming(false)} onDone={async () => { setRenaming(false); setInfo(await api.GetModel(id)) }} />}
      {finding && <GameTextureDialog onClose={() => setFinding(null)} onPick={takeGame} onFile={() => take(api.PickImage, finding)} />}
      {choosing && <GameTextureDialog blocks={model.kind === 'block'} onClose={() => setChoosing(null)} onPick={(path) => { const { id: cube, sides } = choosing; setChoosing(null); change(withCube(model, cube, (c) => ({ ...c, faces: { ...c.faces, ...Object.fromEntries(sides.map((s) => [s, gameFace(c, s, path)])) } }))) }} />}
    </main>
  )
}
