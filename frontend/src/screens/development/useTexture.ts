import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../../api/bridge'
import { useApp } from '../../state'
import { messageOf } from '../../utils/errors'
import { signal } from '../../hooks/useSignal'
import { encodeAway } from '../../utils/encodeAway'
import { saveOnClose } from '../../utils/unsaved'
import { compose, docOf, resizeDoc, type Doc, type Pixels } from '../../utils/pixels'
import { dropCanvas, passCanvas, readPicture, unpackLayers } from '../../utils/picture'
import type { TextureFile } from '../../api/types'

/** What undo may keep: this many steps, and about this many bytes of pictures. */
const UNDO_STEPS = 200, UNDO_BYTES = 256e6
/** The longest side a texture gets by itself from the pack's size: Minecraft's
 *  screens are 256 pixels to begin with, and four times that is as sharp as most
 *  windows show them. A large screen shows more: the size can be raised by hand. */
const START_SIDE = 1024

/** Where textures are read from and saved to: a texture pack, or a model or GUI, which come with their own part of the Doc. */
export type TextureHome = { read: (id: string, path: string) => Promise<TextureFile & { extra?: Partial<Doc> }>; save: (id: string, path: string, doc: Doc, png: string, layers: string) => Promise<void> }
const PACK: TextureHome = { read: (id, path) => api.GetTexture(id, path, false), save: (id, path, _doc, png, layers) => api.SaveTexture(id, path, png, layers) }
/** The save made when an editor closes: a list that shows pictures waits for it. */
export const lastSave = { done: Promise.resolve() }
saveOnClose(() => lastSave.done)

/** The newest steps that fit. Layers that did not change are the same bytes in every step, so they count once. */
function trimmed(steps: Doc[]): Doc[] {
  const seen = new Set<Pixels>()
  let bytes = 0, at = steps.length
  while (at > 0 && steps.length - at < UNDO_STEPS) {
    for (const l of steps[at - 1].layers) for (const px of [l.px, l.float?.src.px]) if (px && !seen.has(px)) { seen.add(px); bytes += px.length }
    if (bytes > UNDO_BYTES && steps.length - at >= 3) break
    at--
  }
  return steps.slice(at)
}

/** The open texture: its layers, undo, and the autosave. `live` shows a
 *  change still being made (a stroke under way) through `shown`, which the
 *  canvases draw from without rendering anything; `commit` makes it a step in
 *  undo and saves it shortly after. Everything that leaves the texture or
 *  hands the pack to the game calls `flush` first. */
export function useTexture(pack: { id: string; scale: number } | undefined, onSaved: (path: string, edited: boolean, size: { w: number; h: number }) => void, home = PACK) {
  const { t } = useApp()
  const [path, setPath] = useState<string | null>(null)
  const [doc, setDoc] = useState<Doc | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const committed = useRef<Doc | null>(null)
  const [shown] = useState(() => signal<Doc | null>(null))
  const whole = useRef<{ doc: Doc; px: Pixels } | null>(null)
  const undo = useRef<Doc[]>([]), redo = useRef<Doc[]>([])
  const wanted = useRef<string | null>(null)
  const pending = useRef<{ path: string; doc: Doc } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const chain = useRef<Promise<void>>(Promise.resolve())
  const id = pack?.id ?? '', scale = pack?.scale ?? 1
  const saved = useRef(onSaved); saved.current = onSaved

  /** Saves now what is still waiting, one save at a time. */
  const flush = useCallback(() => {
    clearTimeout(timer.current)
    const todo = pending.current
    pending.current = null
    if (todo) {
      const { path, doc } = todo
      chain.current = chain.current.then(async () => {
        try {
          const { png, layers } = await encodeAway(doc)
          await home.save(id, path, doc, png, layers)
          setError(null); saved.current(path, true, doc)
        } catch (e) {
          pending.current ??= todo // kept, so the next change or flush tries again
          setError(messageOf(e))
        }
        if (!pending.current) setSaving(false)
      })
    }
    return chain.current
  }, [id, home])
  useEffect(() => { const off = saveOnClose(flush); return () => { off(); lastSave.done = flush() } }, [flush])

  const show = (d: Doc | null) => { committed.current = d; setDoc(d); shown.set(d) }
  const changed = (d: Doc) => {
    // A step kept for undo needs its pixels, not its canvas, which takes as much memory again.
    for (const l of committed.current?.layers ?? []) if (!d.layers.some((n) => n.px === l.px)) dropCanvas(l.px)
    show(d); setSaving(true)
    pending.current = { path: wanted.current!, doc: d }
    clearTimeout(timer.current)
    timer.current = setTimeout(flush, 600)
  }
  const commit = (d: Doc) => {
    if (!committed.current || d === committed.current) { shown.set(committed.current); return }
    undo.current = trimmed([...undo.current, committed.current]); redo.current = []
    changed(d)
  }
  const live = (d: Doc) => {
    // The frame before is done with: its canvases serve this one.
    const kept = new Set(committed.current?.layers.map((l) => l.px))
    for (const l of d.layers) {
      const px = shown.get()?.layers.find((o) => o.id === l.id)?.px
      if (px && px !== l.px && !kept.has(px)) passCanvas(px, { w: d.w, h: d.h, px: l.px })
    }
    shown.set(d)
  }
  const step = (from: typeof undo, to: typeof undo) => {
    const d = from.current.pop()
    if (!d || !committed.current) return
    to.current.push(committed.current)
    changed(d)
  }

  /** reload: read it again although it is the open one (a restored version, a reset). */
  const open = useCallback(async (next: string | null) => {
    wanted.current = next
    await flush()
    if (!next) { setPath(null); show(null); return }
    try {
      const f = await home.read(id, next)
      let d = f.layers ? await unpackLayers(f.layers) : docOf(await readPicture(f.png), t.dev.editor.base)
      const k = Math.min(scale, Math.max(1, Math.floor(START_SIDE / Math.max(d.w, d.h))))
      if (!f.edited && k > 1 && next !== 'pack.png') d = resizeDoc(d, d.w * k, d.h * k)
      if (f.extra) d = { ...d, ...f.extra }
      if (wanted.current !== next) return
      undo.current = []; redo.current = []
      setPath(next); show(d); setError(null)
    } catch (e) { setError(messageOf(e)) }
  }, [id, scale, flush, t, home])

  return {
    path, /** The last finished state, what everything but the canvases shows. */ doc,
    /** The same, or the change being made to it. It may be a smaller copy while the pointer moves (lowRes). */ shown,
    error, saving, open, flush, commit, setError, live,
    /** The last finished state, which tools build on. */
    base: () => committed.current,
    /** Its layers as one picture, worked out when asked for. */
    pixels: (): Pixels => {
      const d = committed.current!
      if (whole.current?.doc !== d) whole.current = { doc: d, px: compose(d) }
      return whole.current.px
    },
    /** Paints on another layer: nothing to undo or save. */
    choose: (layer: number) => { if (committed.current) show({ ...committed.current, active: layer }) },
    cancel: () => shown.set(committed.current),
    undo: () => step(undo, redo), redo: () => step(redo, undo), canUndo: undo.current.length > 0, canRedo: redo.current.length > 0,
  }
}
export type OpenTexture = ReturnType<typeof useTexture>
