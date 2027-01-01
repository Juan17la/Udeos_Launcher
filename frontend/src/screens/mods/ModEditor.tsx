import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { api, copyText } from '../../api/bridge'
import Button from '../../components/atoms/Button'
import { Input, Label } from '../../components/atoms/Field'
import { Code, Download, Folder, ImageIcon, Play, Plus, Search } from '../../components/atoms/icons'
import { ProgressBar } from '../../components/atoms/Loader'
import BackButton from '../../components/molecules/BackButton'
import Dialog, { ConfirmDialog } from '../../components/molecules/Dialog'
import ErrorMessage from '../../components/molecules/ErrorMessage'
import StatusMessage from '../../components/molecules/StatusMessage'
import Empty from '../../components/molecules/Empty'
import LaunchStrip from '../../components/molecules/LaunchStrip'
import { useSignal } from '../../hooks/useSignal'
import { useApp, useLaunch } from '../../state'
import { fmt } from '../../i18n/format'
import { messageOf } from '../../utils/errors'
import { freeId, idFrom } from '../../utils/modIds'
import { lowRes, compose, docOf } from '../../utils/pixels'
import { craftedFrom, madeFrom, SHAPES, type ShapeKind } from '../../utils/shapes'
import { encodeAway } from '../../utils/encodeAway'
import { overPainted, readPicture, toPNG } from '../../utils/picture'
import { intoView } from '../../utils/scroll'
import { saveOnClose } from '../../utils/unsaved'
import type { EditorList, GameItem, Instance, MadeGui, MadeModel, ModBuild, ModElement, ModElementKind, ModInfo, ModProblem, ModProject, ModSpot } from '../../api/types'
import { lastSave } from '../development/useTexture'
import { build, building, cancelBuild, outcome } from '../../state/modBuild'
import GuiForm from '../guis/GuiForm'
import { ChangedDialog, CodePanel, EditorDialog, RestoreDialog } from './Code'
import ElementForm, { FIRST, usersOf } from './ElementForm'
import { knownNumbers } from './Events'
import { ElementIcon, gameItems, IdHint, nameIn, nameOf, type Art } from './parts'
import PicturePainter from './PicturePainter'

const KINDS: ModElementKind[] = ['block', 'item', 'mob', 'gui', 'recipe']
/** The page of custom code. No element has this ID. */
const CODE = '#code'
/** What was open in each mod, so coming back from a model lands on the block it is for. */
const lastOpen = new Map<string, string>()

/** In the order the backend lists them in, so nothing moves when the mod is read again. */
const byId = (elements: ModElement[]) => elements.sort((a, b) => (a.id < b.id ? -1 : 1))

/** A picture from the player's device, brought down to what the game shows. */
async function smallPNG(url: string, max: number): Promise<string> {
  const d = lowRes(docOf(await readPicture(url), ''), max)
  return toPNG({ w: d.w, h: d.h, px: compose(d) })
}

/** A mod: everything in it on the left, the open one's settings on the right. It saves itself. */
export default function ModEditor({ id }: { id: string }) {
  const { t, go, instances, refreshInstances } = useApp()
  const { launch, play } = useLaunch()
  const m = t.mods
  const [mod, setMod] = useState<ModProject | null>(null)
  const [library, setLibrary] = useState<MadeModel[]>([]), [guiLibrary, setGuiLibrary] = useState<MadeGui[]>([])
  const [guis, setGuis] = useState<Map<string, MadeGui>>(new Map())
  /** Making a new GUI: what to do with it when it is there. */
  const [newGui, setNewGui] = useState<{ /** For an event. */ then?: (element: string) => void } | null>(null)
  const [models, setModels] = useState<Map<string, MadeModel>>(new Map())
  const [pictures, setPictures] = useState<Map<string, string>>(new Map())
  const [items, setItems] = useState<GameItem[] | null>(null)
  const [open, setOpenId] = useState<string | null>(lastOpen.get(id) ?? null)
  const [painting, setPainting] = useState<false | 'picture' | 'worn'>(false)
  const [text, setText] = useState('')
  const [dialog, setDialog] = useState<{ add: ModElementKind } | 'info' | 'export' | 'remove' | { first: 'test' | 'export' } | { editors: EditorList; /** What to open then. */ then?: () => void } | { restore: ModSpot } | null>(null)
  /** The changed files the player wants to decide about later. */
  const [later, setLater] = useState('')
  const [note, setNote] = useState<{ text: string; folder?: boolean; path?: string; /** What went wrong all the same. */ but?: string } | null>(null)
  /** What was not finished when the player last tried to build: only then is it marked as wrong. */
  const [tried, setTried] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const busy = useSignal(building), ended = useSignal(outcome)
  /** What opened the painter: the keyboard goes back to it. */
  const opener = useRef<Element | null>(null)
  useLayoutEffect(() => { if (painting) return; if (opener.current instanceof HTMLElement) opener.current.focus(); opener.current = null }, [painting])
  const setOpen = (el: string | null) => { setOpenId(el); setPainting(false); if (el) lastOpen.set(id, el); else lastOpen.delete(id) }

  // ── Loading ──
  const load = useCallback(async () => {
    await lastSave.done // a model just left may still be saving
    const [p, lib, screens] = await Promise.all([api.OpenMod(id), api.ListModels(), api.ListGuis()])
    setMod(p); setLibrary(lib); setGuiLibrary(screens)
  }, [id])
  useEffect(() => { load().catch((e) => setError(messageOf(e))) }, [load])
  const wanted = mod ? [...new Set(mod.elements.map((e) => e.model).filter(Boolean))].sort().join('\n') : ''
  useEffect(() => {
    let off = false
    // The library's own when it has it; else the copy the project keeps.
    Promise.all(wanted.split('\n').filter(Boolean).map(async (x) => [x, library.find((l) => l.id === x) ?? await api.ModModel(id, x).catch(() => null)] as const)).then((all) => { if (!off) setModels(new Map(all.filter((a): a is [string, MadeModel] => !!a[1]))) })
    return () => { off = true }
  }, [id, wanted, library])
  const screens = mod ? [...new Set(mod.elements.map((e) => e.gui).filter(Boolean))].sort().join('\n') : ''
  useEffect(() => {
    let off = false
    Promise.all(screens.split('\n').filter(Boolean).map(async (x) => [x, guiLibrary.find((l) => l.id === x) ?? await api.ModGui(id, x).catch(() => null)] as const)).then((all) => { if (!off) setGuis(new Map(all.filter((a): a is [string, MadeGui] => !!a[1]))) })
    return () => { off = true }
  }, [id, screens, guiLibrary])
  const drawn = mod ? mod.elements.filter((e) => e.kind === 'item' && e.picture === 'own').map((e) => e.id).join('\n') : ''
  const loadPictures = useCallback(async () => setPictures(new Map((await Promise.all(drawn.split('\n').filter(Boolean).map(async (x) => [x, (await api.GetModPicture(id, x).catch(() => null))?.png] as const))).filter((x): x is [string, string] => !!x[1]).map(([x, png]) => [x, `data:image/png;base64,${png}`]))), [id, drawn])
  useEffect(() => { loadPictures() }, [loadPictures])
  const needsItems = !!mod?.elements.some((e) => e.kind === 'recipe' || e.drop.what === 'item' || e.gear.repair || e.mob.follow || e.mob.drops?.length || e.events?.some((v) => [...v.if, ...v.do].some((s) => s.item || s.block)))
  useEffect(() => { if (needsItems) gameItems().then(setItems).catch(() => {}) }, [needsItems]) // without them the slots show no pictures
  const art: Art = useMemo(() => ({ modId: mod?.modId ?? '', elements: mod?.elements ?? [], models, pictures, guis, items, groups: m.items.groups }), [mod, models, pictures, guis, items, m])
  const numbers = useMemo(() => knownNumbers(mod?.elements ?? [], guis), [mod, guis])

  // ── Saving: half a second after the last change, and before anything that needs it ──
  const pending = useRef(new Map<string, ModElement>()), timer = useRef<ReturnType<typeof setTimeout>>(undefined), chain = useRef(Promise.resolve())
  const refresh = useCallback(() => api.OpenMod(id).then((p) => { setMod((cur) => cur && { ...cur, problems: p.problems, toolsReady: p.toolsReady, instanceId: p.instanceId, trusted: p.trusted, code: p.code }); return p }).catch(() => null), [id])
  // Code is written in another window: look again when the player is back.
  useEffect(() => { window.addEventListener('focus', refresh); return () => window.removeEventListener('focus', refresh) }, [refresh])
  const flush = useCallback(() => {
    clearTimeout(timer.current)
    const todo = [...pending.current.values()]
    pending.current.clear()
    if (todo.length) chain.current = chain.current.then(async () => {
      for (const e of todo) try { await api.SaveModElement(id, e) } catch (x) { if (!pending.current.has(e.id)) pending.current.set(e.id, e); setError(messageOf(x)) }
      await refresh()
    })
    return chain.current
  }, [id, refresh])
  useEffect(() => { const off = saveOnClose(flush); return () => { off(); flush() } }, [flush])
  const change = (e: ModElement) => {
    setMod((cur) => cur && { ...cur, elements: cur.elements.map((x) => (x.id === e.id ? e : x)) })
    pending.current.set(e.id, e); clearTimeout(timer.current); timer.current = setTimeout(flush, 500)
  }
  /** Puts a GUI of the library in the mod, with an ID no other element has. */
  const addGui = async (gui: string, name: string): Promise<string | null> => {
    try {
      await flush()
      const el = freeId(idFrom(name) || 'gui', mod!.elements.map((e) => e.id))
      const e = { ...await api.AddModElement(id, 'gui', el, name), gui }
      await api.SaveModElement(id, e)
      setMod((cur) => cur && { ...cur, elements: byId([...cur.elements, e]) }); setGuiLibrary(await api.ListGuis())
      return el
    } catch (x) { setError(messageOf(x)); return null }
  }
  const addShapes = async (of: ModElement, kinds: ShapeKind[], recipes: boolean) => {
    const made: ModElement[] = [], taken = mod!.elements.map((e) => e.id)
    const add = async (kind: ModElementKind, word: string, name: string, patch: (el: string) => Partial<ModElement>) => {
      const el = freeId(word, taken), e = { ...await api.AddModElement(id, kind, el, name), ...patch(el) }
      taken.push(el); made.push(e); await api.SaveModElement(id, e)
      return el
    }
    try {
      await flush()
      for (const k of kinds) {
        const name = fmt(m.shapes.named[k], { name: nameOf(of) }).slice(0, 64), el = await add('block', `${of.id.slice(0, 25)}_${SHAPES[k].id}`, name, () => madeFrom(of, k))
        if (recipes) await add('recipe', el, name, () => ({ recipe: craftedFrom(`${mod!.modId}:${of.id}`, k, `${mod!.modId}:${el}`) }))
      }
    } catch (x) { setError(messageOf(x)) }
    setMod((cur) => cur && { ...cur, elements: byId([...cur.elements, ...made]) }); await refresh()
  }
  const element = mod?.elements.find((e) => e.id === open) ?? null

  // ── Code ──
  const openCode = async (at?: ModSpot) => {
    const open = () => api.OpenModCode(id, at?.file ?? '', at?.line ?? 0).catch((e) => setError(messageOf(e)))
    try { const editors = await api.ListEditors(); if (editors.chosen) await open(); else setDialog({ editors, then: open }) } catch (e) { setError(messageOf(e)) }
  }
  const writeEvent = async (el: string, on: string) => {
    try { await flush(); const at = await api.WriteModEvent(id, el, on); await refresh(); await openCode(at) } catch (e) { setError(messageOf(e)) }
  }
  const settle = async (how: 'KeepModFile' | 'RestoreModFile', at: ModSpot) => { try { await api[how](id, at.file) } catch (e) { setError(messageOf(e)) } await refresh() }
  const changedFiles = mod?.code.changed.map((f) => f.file).join('\n') ?? ''

  // ── Building ──
  const inst = instances.find((i) => i.id === mod?.instanceId), launching = launch.status === 'preparing' && !!inst && launch.instanceId === inst.id
  const run = async (how: 'test' | 'export', sure = false) => {
    if (!mod) return
    setNote(null); setError(null); setDialog(null)
    await flush()
    if (pending.current.size) return // it could not be saved, and the page says why
    const now = await refresh()
    if (now?.code.changed.length) { setLater(''); return } // the launcher's files, changed by hand: ask first
    // Something is missing: said here, since a build downloads its tools before it looks.
    if (now?.problems.some((p) => p.code !== 'notFood')) { setTried(now.problems.map((p) => p.element)); outcome.set({ id, build: { jar: '', problems: now.problems, faults: null, message: '', log: '', instanceId: '', path: '' } }); return }
    if (!sure && !mod.toolsReady) { setDialog({ first: how }); return }
    const b = await build(id, mod.name, how)
    refresh()
    if (!b) return
    if (how === 'test') { await refreshInstances(); play(b.instanceId) }
    else setNote({ text: fmt(m.exported, { name: b.path.split(/[\\/]/).pop()! }), folder: true, path: b.path })
  }
  const addImage = async () => {
    try {
      const f = await api.PickImage()
      if (!f.url || !element) return
      const d = lowRes(docOf(await readPicture(f.url), ''), 64), img = { w: d.w, h: d.h, px: compose(d) }, was = await api.GetModPicture(id, element.id)
      const { png, layers } = was.png ? await encodeAway(await overPainted(was, img, f.name.slice(0, 32) || t.dev.editor.image, t.dev.editor.base)) : { png: toPNG(img), layers: '' }
      await api.SaveModPicture(id, element.id, png, layers)
      change({ ...element, picture: 'own', model: '' }); await loadPictures(); await flush()
      setPictures((p) => new Map(p)) // the same item, another picture
    } catch (e) { setError(messageOf(e)) }
  }

  if (!mod) return <main className="flex flex-col px-8 pb-6"><BackButton inner="px-0!" />{error && <ErrorMessage message={error} />}</main>
  const words = text.trim().toLowerCase(), mine = busy?.id === id ? busy : null
  const wrong = (p: ModProblem) => !FIRST.includes(p.code) || tried.includes(p.element)
  const needs = new Set(mod.problems.map((p) => p.element)), broken = new Set(mod.problems.filter(wrong).map((p) => p.element))
  // A button that is off shows no title of its own.
  const off = busy ? m.busy : undefined, noTest = off ?? (mod.elements.length ? undefined : m.testEmpty)
  const row = (e: ModElement): ReactNode => (
    <li key={e.id}><button ref={e.id === open ? intoView : undefined} type="button" aria-current={e.id === open || undefined} onClick={() => setOpen(e.id)} className={`scroll-mt-8 scroll-mb-1 flex items-center gap-2.5 w-full min-h-9 py-1 px-2 text-left text-[13px] cursor-pointer ${e.id === open ? 'selected' : 'bg-transparent hover:bg-idle'}`}>
      <ElementIcon element={e} art={art} size={24} /><span title={nameOf(e)} className="flex-1 min-w-0 line-clamp-2 break-words leading-[1.3]">{nameOf(e)}</span>{needs.has(e.id) && <span className={`flex-none w-2 h-2 ${broken.has(e.id) ? 'bg-error' : 'bg-gold'}`} title={m.element.needsWork} role="img" aria-label={m.element.needsWork} />}
    </button></li>
  )
  return (
    <main className="flex flex-col gap-3 pl-6 pr-6 pb-5 overflow-hidden!">
      {/* Its own width decides what fits: the sidebar takes 68 or 232 pixels of the window's. */}
      <header className="@container flex items-center gap-3 min-w-0">
        <BackButton inner="px-0! pl-2!" />
        <button type="button" title={m.info.title} onClick={() => setDialog('info')} className="min-w-0 bg-transparent cursor-pointer hover:text-primary-hover"><span className="block font-display text-xl truncate">{mod.name}</span></button>
        <span className="hidden @min-[880px]:inline-flex tag bg-tag-gray">{fmt(m.platform, { version: mod.minecraft })}</span>
        <span className="flex-1" />
        <Button variant="ghost" size="sm" disabled={!mod.trusted} title={m.code.openAll} onClick={() => openCode()}><Code size={14} /><span className="hidden @min-[1040px]:inline">{m.code.openAll}</span></Button>
        <Button variant="ghost" size="sm" title={m.folder} onClick={() => api.OpenModFolder(id)}><Folder size={13} /><span className="hidden @min-[1040px]:inline">{m.folder}</span></Button>
        {mine ? <span className="flex items-center gap-3" role="status"><span className="w-52 flex flex-col gap-1.5"><span className="flex justify-between text-xs"><span>{m.steps[mine.step]}…</span>{mine.percent >= 0 && <span className="font-mono">{mine.percent}%</span>}</span><ProgressBar value={mine.percent >= 0 ? mine.percent : undefined} label={m.steps[mine.step]} /></span><Button variant="idle" size="sm" onClick={cancelBuild}>{t.common.cancel}</Button></span>
          : launching ? <LaunchStrip id={inst.id} compact className="w-56" /> : <>
            <span className="flex" title={off}><Button variant="secondary" size="sm" disabled={!!busy || !mod.trusted} title={off} onClick={() => { flush(); setDialog('export') }}><span className="flex text-primary-hover"><Download size={13} /></span>{m.export}</Button></span>
            <span className="flex" title={noTest}><Button variant="primary" size="sm" disabled={!!busy || !mod.trusted || launch.status === 'preparing' || !mod.elements.length} title={noTest ?? (inst?.running ? m.againHint : m.testHint)} onClick={() => run('test')}><span className="flex"><Play size={11} /></span>{inst?.running ? m.again : m.test}</Button></span>
          </>}
      </header>
      {error && <ErrorMessage message={error} onDismiss={() => setError(null)} />}
      {!mod.trusted && <div role="status" className="flex items-center gap-4 px-4 py-3 bg-panel-2 edged [--edge:var(--color-gold)]"><span className="flex-1 text-[13px]"><b>{m.trust.text}</b> {m.trust.hint}</span><Button size="sm" variant="secondary" onClick={() => api.TrustMod(id).then(refresh, (e) => setError(messageOf(e)))}>{m.trust.allow}</Button></div>}

      <div className="flex-1 min-h-0 flex gap-4 p-1">
        <aside className={`panel flex-none w-56 min-h-0 flex flex-col gap-3 p-3 ${element && painting ? 'max-[1099px]:hidden' : ''}`} aria-label={mod.name}>
          <Input icon={<Search />} aria-label={m.find} placeholder={m.find} value={text} onChange={(e) => setText(e.target.value)} />
          <div className="flex-1 min-h-0 overflow-y-auto -mx-1 px-1 flex flex-col gap-3">
            {KINDS.map((k) => { const l = mod.elements.filter((e) => e.kind === k && nameOf(e).toLowerCase().includes(words)); return l.length > 0 && <section key={k}><h6 className="mb-1 px-2">{m.kinds[k]}</h6><ul className="m-0 p-0.5 list-none">{l.map(row)}</ul></section> })}
          </div>
          <button type="button" aria-current={open === CODE || undefined} onClick={() => setOpen(CODE)} className={`flex items-center gap-2.5 h-9 px-2 text-left text-[13px] cursor-pointer ${open === CODE ? 'selected' : 'bg-transparent hover:bg-idle'}`}><Code size={16} /><span className="flex-1 truncate">{m.code.title}</span>{mod.code.files.length + mod.code.locked.length > 0 && <span className="font-mono text-xs text-muted">{mod.code.files.length + mod.code.locked.length}</span>}</button>
          <div className="grid grid-cols-2 gap-2.5">{KINDS.map((k) => <Button key={k} size="sm" variant="idle" className="px-1! last:col-span-2" title={m.add[k]} aria-label={m.add[k]} onClick={() => setDialog({ add: k })}><Plus />{m.one[k]}</Button>)}</div>
        </aside>
        {element && painting && <PicturePainter key={element.id + painting} mod={id} id={painting === 'worn' ? `${element.id}-worn` : element.id} worn={painting === 'worn'} title={fmt(painting === 'worn' ? m.picture.titleWorn : m.picture.title, { name: nameOf(element) })}
          start={painting === 'worn' ? { path: `assets/minecraft/textures/entity/equipment/${element.gear.what === 'leggings' ? 'humanoid_leggings' : 'humanoid'}/iron.png` } : element.picture && element.picture !== 'own' ? { path: element.picture, instead: true } : undefined}
          onTouched={() => { if (painting === 'picture' && element.picture !== 'own') change({ ...element, picture: 'own', model: '' }) }} onSaved={loadPictures} onDone={async () => { setPainting(false); await loadPictures(); refresh() }} />}
        {/* Out of sight while painting, so everything in it is as it was after that. */}
        <section key={open} hidden={!!(element && painting)} className="panel flex-1 min-w-0 min-h-0 overflow-y-auto p-5">
              {open === CODE ? <CodePanel mod={mod} onOpen={openCode} onRestore={(restore) => setDialog({ restore })} onEditor={async () => { try { setDialog({ editors: await api.ListEditors() }) } catch (e) { setError(messageOf(e)) } }} /> : element ? <ElementForm onShapes={(kinds, recipes) => addShapes(element, kinds, recipes)} element={element} art={art} library={library} problems={mod.problems.filter((p) => p.element === element.id && wrong(p))} onChange={change} onDelete={() => setDialog('remove')} onImage={addImage}
                guiLibrary={guiLibrary} onNewGui={() => setNewGui({})} onEditGui={async (x) => { await flush(); go({ name: 'guiEditor', id: x }) }}
                locked={mod.code.locked.filter((f) => f.element === element.id)} onRestore={(restore) => setDialog({ restore })}
                events={{ code: mod.code.events.filter((s) => s.element === element.id), onWrite: (on) => writeEvent(element.id, on), onOpenCode: openCode, library: guiLibrary, numbers, onAddGui: addGui, onNewGui: (then) => setNewGui({ then }) }}
                // One of the game's pictures stays until something is painted on it.
                onPaint={(worn) => { opener.current = document.activeElement; if (!worn && (!element.picture || element.model)) change({ ...element, picture: 'own', model: '' }); setPainting(worn ? 'worn' : 'picture') }}
                onEditModel={async (x) => { await flush(); go({ name: 'modelEditor', id: x }) }} />
                : <div className="h-full flex items-center justify-center text-center text-muted">{mod.elements.length ? m.pick : <Empty icon="redstone_block" action={<span className="flex gap-3">{(['block', 'item'] as const).map((k) => <Button key={k} variant="secondary" onClick={() => setDialog({ add: k })}><span className="flex text-primary-hover"><Plus /></span>{m.add[k]}</Button>)}</span>}>{m.empty}</Empty>}</div>}
            </section>
      </div>

      {note && <StatusMessage kind={note.but ? 'error' : 'success'} className="fixed bottom-5 right-8 z-60 w-96" headline={note.text} onDismiss={() => setNote(null)}
        detail={note.folder ? <Exported path={note.path!} version={mod.minecraft} onAdded={(name, api) => setNote(api ? { text: fmt(m.added, { name }) } : { text: fmt(m.addedNoApi, { name }), but: m.noApi })} onError={setError} /> : note.but} />}
      {typeof dialog === 'object' && dialog && 'add' in dialog && <AddDialog mod={id} taken={mod.elements.map((e) => e.id)} kind={dialog.add} onClose={() => setDialog(null)} onDone={async (e) => { setDialog(null); await flush(); await load(); setOpen(e.id) }} />}
      {typeof dialog === 'object' && dialog && 'editors' in dialog && <EditorDialog editors={dialog.editors} onClose={() => setDialog(null)} onDone={() => { setDialog(null); dialog.then?.() }} />}
      {typeof dialog === 'object' && dialog && 'restore' in dialog && <RestoreDialog file={dialog.restore} onClose={() => setDialog(null)} onConfirm={() => { setDialog(null); settle('RestoreModFile', dialog.restore) }} />}
      {!dialog && changedFiles && later !== changedFiles && <ChangedDialog files={mod.code.changed} onKeep={(f) => settle('KeepModFile', f)} onRestore={(f) => settle('RestoreModFile', f)} onLater={() => setLater(changedFiles)} />}
      {typeof dialog === 'object' && dialog && 'first' in dialog && <ConfirmDialog title={m.first.title} body={m.first.body} confirmLabel={m.first.go} onClose={() => setDialog(null)} onConfirm={() => run(dialog.first, true)} />}
      {(dialog === 'info' || dialog === 'export') && <InfoDialog mod={mod} exporting={dialog === 'export'} onClose={() => setDialog(null)} onDone={async () => { await load(); if (dialog === 'export') run('export'); else setDialog(null) }} />}
      {newGui && <GuiForm called={!newGui.then && element ? nameOf(element) : undefined} onClose={() => setNewGui(null)} onDone={async (gui, name) => {
        const { then } = newGui
        setNewGui(null)
        if (then) { const el = await addGui(gui, name); if (el) then(el) } else if (element) change({ ...element, gui })
        await flush(); go({ name: 'guiEditor', id: gui })
      }} />}
      {dialog === 'remove' && element && <ConfirmDialog danger title={fmt(m.element.removeTitle, { name: nameOf(element) })} confirmLabel={t.common.delete} onClose={() => setDialog(null)}
        body={[m.element.removeBody, usersOf(element.id, mod.modId, mod.elements, t).length > 0 && fmt(m.element.used, { list: usersOf(element.id, mod.modId, mod.elements, t).join(', ') })].filter(Boolean).join(' ')}
        onConfirm={async () => { setDialog(null); await flush(); try { await api.DeleteModElement(id, element.id); setOpen(null) } catch (e) { setError(messageOf(e)) } load() }} />}
      {ended?.id === id && !busy && <FailedDialog build={ended.build} error={ended.error} mod={mod} onOpen={(e) => { outcome.set(null); setOpen(e) }} onCode={openCode} onClose={() => outcome.set(null)} />}
    </main>
  )
}

/** After an export: the folder it is in, or straight into one of the player's own instances. */
function Exported({ path, version, onAdded, onError }: { path: string; version: string; /** api: it has Fabric API, without which the mod does not start. */ onAdded: (name: string, api: boolean) => void; onError: (m: string) => void }) {
  const { t, go, instances, refreshInstances } = useApp()
  const m = t.mods, fits = instances.filter((i) => i.loader === 'Fabric' && i.version === version && !i.testMod)
  const [adding, setAdding] = useState('')
  const add = async (i: Instance) => {
    setAdding(i.id)
    try {
      await api.AddOwnMod(i.id, path)
      const has = await api.AddFabricAPI(i.id).then(() => true, () => false)
      await refreshInstances(); onAdded(i.name, has)
    } catch (e) { onError(messageOf(e)) } finally { setAdding('') }
  }
  return (
    <span className="mt-2 flex flex-col gap-2.5">
      <span>{fmt(m.exportedNeeds, { version })}</span>
      <Button size="sm" variant="idle" onClick={() => api.OpenDownloads()}>{m.openDownloads}</Button>
      {fits.length ? <span className="flex flex-col gap-1.5"><span className="text-xs text-muted">{m.addTo}</span><span className="flex flex-wrap gap-2">{fits.map((i) => <Button key={i.id} size="sm" variant="secondary" disabled={!!adding} loading={adding === i.id} onClick={() => add(i)}>{i.name}</Button>)}</span></span> : <><span className="text-xs text-muted">{fmt(m.noInstance, { version })}</span><Button size="sm" variant="secondary" onClick={() => go({ name: 'create' })}><Plus />{t.nav.newInstance}</Button></>}
    </span>
  )
}

function AddDialog({ mod, taken, kind, onClose, onDone }: { mod: string; /** The IDs it has. */ taken: string[]; kind: ModElementKind; onClose: () => void; onDone: (e: ModElement) => void }) {
  const { t } = useApp()
  const m = t.mods
  const [name, setName] = useState(''), [own, setOwn] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const id = own ?? freeId(idFrom(name), taken)
  const submit = async () => { try { onDone(await api.AddModElement(mod, kind, id, name.trim())) } catch (e) { setError(messageOf(e)) } }
  return (
    <Dialog title={m.add[kind]} onClose={onClose} actions={<><Button variant="idle" onClick={onClose}>{t.common.cancel}</Button><Button variant="primary" disabled={!name.trim() || !id} onClick={submit}>{m.element.add}</Button></>}>
      <div className="flex flex-col gap-4">
        <div><Label htmlFor="el-name">{kind === 'recipe' ? m.element.recipeName : m.element.name}</Label><Input id="el-name" autoFocus maxLength={64} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && name.trim() && id) submit() }} /></div>
        <div><Label htmlFor="el-id">{m.element.id}</Label><Input id="el-id" className="font-mono" maxLength={41} spellCheck={false} value={id} onChange={(e) => setOwn(e.target.value.toLowerCase())} /><IdHint lacks={!!name.trim() && !id} hint={m.element.idHint} /></div>
        {error && <ErrorMessage message={error} />}
      </div>
    </Dialog>
  )
}

/** The mod's own details; before an export they are looked over once more. */
function InfoDialog({ mod, exporting, onClose, onDone }: { mod: ModProject; exporting: boolean; onClose: () => void; onDone: () => void }) {
  const { t } = useApp()
  const m = t.mods, f = m.info
  const [info, setInfo] = useState<ModInfo>({ name: mod.name, version: mod.version, description: mod.description, author: mod.author, license: mod.license })
  const [icon, setIcon] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { api.GetModPicture(mod.id, 'mod-icon').then((p) => setIcon(p.png)).catch(() => {}) }, [mod.id])
  const field = (k: keyof ModInfo, label: string, hint?: string, max = 120) => <div><Label htmlFor={`mod-${k}`}>{label}</Label><Input id={`mod-${k}`} maxLength={max} value={info[k]} onChange={(e) => setInfo({ ...info, [k]: e.target.value })} />{hint && <p className="m-0 mt-1.5 text-xs text-muted">{hint}</p>}</div>
  const pick = async () => { try { const i = await api.PickImage(); if (!i.url) return; const png = await smallPNG(i.url, 256); await api.SaveModPicture(mod.id, 'mod-icon', png, ''); setIcon(png) } catch (e) { setError(messageOf(e)) } }
  const submit = async () => { setBusy(true); setError(null); try { await api.SetModInfo(mod.id, info); onDone() } catch (e) { setError(messageOf(e)); setBusy(false) } }
  return (
    <Dialog title={exporting ? f.exportTitle : f.title} width={500} onClose={onClose} actions={<><Button variant="idle" disabled={busy} onClick={onClose}>{t.common.cancel}</Button><Button variant="primary" loading={busy} disabled={!info.name.trim()} onClick={submit}>{exporting ? m.export : t.common.save}</Button></>}>
      <div className="flex flex-col gap-4">
        <div className="flex items-end gap-4">
          <span className="flex-none well w-16 h-16 flex items-center justify-center">{icon ? <img src={`data:image/png;base64,${icon}`} alt="" className="w-14 h-14 object-contain [image-rendering:pixelated]" /> : <span className="text-muted"><ImageIcon size={24} /></span>}</span>
          <Button size="sm" variant="idle" onClick={pick}>{f.pickIcon}</Button>
        </div>
        {field('name', m.form.name, undefined, 48)}<div className="grid grid-cols-2 gap-4">{field('version', f.version, f.versionHint, 32)}{field('author', f.author)}</div>{field('description', f.description, undefined, 300)}{field('license', f.license, f.licenseHint)}
        {error && <ErrorMessage message={error} />}
      </div>
    </Dialog>
  )
}

/** Why there is no jar: what is missing, or where the mistake is, and everything Gradle said. */
function FailedDialog({ build: b, error, mod, onOpen, onCode, onClose }: { build?: ModBuild; error?: string; mod: ModProject; onOpen: (element: string) => void; onCode: (at: ModSpot) => void; onClose: () => void }) {
  const { t } = useApp()
  const m = t.mods, f = m.failed
  const name = (id: string) => { const e = mod.elements.find((x) => x.id === id); return e ? nameIn(e, t) : id }
  const show = (id: string) => mod.elements.some((x) => x.id === id) && <Button size="sm" variant="idle" onClick={() => onOpen(id)}>{f.show}</Button>
  const line = (key: number, id: string, title: string, detail: string, more?: ReactNode) => <li key={key} className="flex items-center gap-3 px-3 py-2 bg-panel-2 edged"><span className="flex-1 min-w-0"><b className="block">{title}</b><span className="text-[13px] break-words">{detail}</span></span>{more}{show(id)}</li>
  return (
    <Dialog title={f.title} width={600} onClose={onClose} actions={<><Button variant="idle" onClick={() => api.OpenModFolder(mod.id)}>{f.openFolder}</Button><Button variant="primary" onClick={onClose}>{t.common.close}</Button></>}>
      <div className="flex flex-col gap-4">
        {!!b?.problems?.length && <><p className="m-0">{f.problems}</p><ul className="m-0 p-0.5 list-none flex flex-col gap-2 max-h-60 overflow-y-auto">{b.problems.map((p, i) => line(i, p.element, name(p.element) || mod.name, fmt(m.problems[p.code], { detail: p.detail })))}</ul></>}
        {!!b?.faults?.length && <><p className="m-0">{f.faults}</p><ul className="m-0 p-0.5 list-none flex flex-col gap-2 max-h-60 overflow-y-auto">{b.faults.map((x, i) => line(i, x.element, x.message, `${x.element ? `${name(x.element)} · ` : ''}${fmt(f.at, { file: x.file, line: x.line })}`, x.file.startsWith('src/') && <Button size="sm" variant="secondary" onClick={() => { onClose(); onCode({ element: x.element, on: '', file: x.file, line: x.line, super: false }) }}><Code size={14} />{m.code.open}</Button>))}</ul></>}
        {(error || b?.message) && <ErrorMessage message={(error || b?.message)!} />}
        {b?.log && <details><summary className="cursor-pointer text-[13px] font-semibold">{f.log}</summary><pre className="well mt-2 p-3 max-h-56 overflow-auto text-xs whitespace-pre-wrap select-text">{b.log}</pre><Button size="sm" variant="idle" className="mt-2.5" onClick={() => copyText(b.log)}>{f.copy}</Button></details>}
      </div>
    </Dialog>
  )
}
