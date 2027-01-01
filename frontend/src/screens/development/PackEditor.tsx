import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { api, on, textureURL } from '../../api/bridge'
import Button from '../../components/atoms/Button'
import { BlockHop, ProgressBar } from '../../components/atoms/Loader'
import { Download, History, Play, Upload } from '../../components/atoms/icons'
import BackButton from '../../components/molecules/BackButton'
import { ConfirmDialog } from '../../components/molecules/Dialog'
import ErrorMessage from '../../components/molecules/ErrorMessage'
import LaunchStrip, { useIsLaunching } from '../../components/molecules/LaunchStrip'
import StatusMessage from '../../components/molecules/StatusMessage'
import { VersionTag } from '../../components/molecules/Tags'
import { progressPct } from '../../hooks/useLaunchProgress'
import { useApp, useLaunch } from '../../state'
import { fmt } from '../../i18n/format'
import { isCanceled, messageOf } from '../../utils/errors'
import { pretty } from '../../utils/format'
import { resizeDoc } from '../../utils/pixels'
import type { PackTexture, Progress, TexturePack } from '../../api/types'
import PackForm from './PackForm'
import SizeDialog from './SizeDialog'
import TextureBrowser, { groupOf, type Filter } from './TextureBrowser'
import { usePainter } from './usePainter'
import { useTexture } from './useTexture'
import VersionsDialog from './VersionsDialog'
import Workspace from './Workspace'

/** From this window width the texture list has its own column; below, it opens over the canvas and closes when one is picked. */
const WIDE = 1560
type Dialogs = 'versions' | 'settings' | 'size' | 'reset' | null
type Note = { headline: string; action?: ReactNode }

/** One texture pack: choose a texture, paint it (flat, on its block or item, or
 *  on the game's own screen) and see it in Minecraft. Everything saves itself. */
export default function PackEditor({ id, texture }: { id: string; texture?: string }) {
  const { t, go, instances, refreshInstances, back } = useApp()
  const { play, launch } = useLaunch()
  const d = t.dev, e = d.editor
  const [pack, setPack] = useState<TexturePack>()
  const [textures, setTextures] = useState<PackTexture[] | null>(null)
  const [progress, setProgress] = useState<Progress | null>(null)
  const [stamps, setStamps] = useState<Record<string, number>>({})
  const [filter, setFilter] = useState<Filter>({ group: 'item', text: '', changed: false })
  const [browsing, setBrowsing] = useState(() => window.innerWidth >= WIDE)
  const [dialog, setDialog] = useState<Dialogs>(null)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<Note | null>(null)
  const [busy, setBusy] = useState<'play' | 'update' | 'export' | null>(null)

  const tex = useTexture(pack, useCallback((path, edited, size) => {
    setStamps((s) => ({ ...s, [path]: Date.now() }))
    setTextures((all) => all && (all.some((x) => x.path === path) ? all.map((x) => (x.path === path ? { ...x, edited, w: size.w, h: size.h } : x)) : [...all, { path, edited, ...size }]))
  }, []))

  // The tool, colors and options stay when another texture opens; a selection belongs to its picture.
  const painter = usePainter(tex, e.image), { setSel } = painter
  useEffect(() => setSel(null), [tex.path, tex.doc?.w, tex.doc?.h, setSel])

  const load = useCallback(async () => {
    const p = (await api.ListTexturePacks()).find((x) => x.id === id)
    if (!p) { back(); return }
    setPack(p); setTextures(await api.OpenTexturePack(id))
  }, [id]) // eslint-disable-line react-hooks/exhaustive-deps
  const loading = useRef(true)
  const start = useCallback(() => { setError(null); loading.current = true; load().catch((x) => { const m = messageOf(x); if (!isCanceled(m)) setError(m) }).finally(() => { loading.current = false }) }, [load])
  useEffect(() => {
    const off = on('install:progress', (p) => { if (loading.current) setProgress(p) })
    start()
    return () => { off(); if (loading.current) api.CancelDownload('texpack:' + id) }
  }, [id, start])
  useEffect(() => {
    if (!note) return
    const timer = setTimeout(() => setNote(null), note.action || note.headline.length > 40 ? 12000 : 5000)
    return () => clearTimeout(timer)
  }, [note])

  const act = async (what: typeof busy, fn: () => Promise<void>) => {
    setBusy(what); setError(null); setNote(null)
    try { await tex.flush(); await fn() } catch (x) { setError(messageOf(x)) }
    setBusy(null)
  }
  const inst = instances.find((i) => i.id === pack?.instanceId)
  const launching = useIsLaunching(pack?.instanceId ?? '')
  const minor = pack?.version.startsWith('1.') ? Number(pack.version.split('.')[1]) : 99
  const test = () => act('play', async () => {
    const instanceId = await api.TestTexturePack(id)
    setPack((p) => p && { ...p, instanceId })
    await refreshInstances()
    if (minor < 20) setNote({ headline: d.pickWorld })
    play(instanceId)
  })
  const update = () => act('update', async () => {
    const u = await api.UpdateTexturePack(id)
    setNote({ headline: !u.running ? d.updatedClosed : u.auto ? d.updated : d.updatedManual })
  })
  const download = () => act('export', async () => {
    const path = await api.ExportTexturePack(id)
    setNote({ headline: fmt(d.downloaded, { name: path.split(/[\\/]/).pop()! }), action: <Button variant="idle" size="sm" onClick={() => api.OpenDownloads()}>{d.openFolder}</Button> })
  })
  // Always the same functions, so the long list of textures only renders when it changes.
  const { open } = tex
  // Each texture is a page of its own, so Back goes to the one before, then to the list, then out of the pack.
  const failed = !!texture && tex.path !== texture
  const openTexture = useCallback((path: string) => { if (failed && path === texture) open(path); else go({ name: 'packEditor', id, texture: path }) }, [go, id, texture, failed, open])
  const last = useRef<string | null>(null)
  const ready = !!pack && !!textures
  useEffect(() => {
    if (!ready) return
    if (texture) { last.current = texture; if (texture !== 'pack.png') setFilter((f) => ({ ...f, group: groupOf(texture) })) }
    open(texture ?? null)
  }, [ready, texture]) // eslint-disable-line react-hooks/exhaustive-deps -- `open` changes with the pack's settings, which must not reopen the picture and drop its undo
  const openFromList = useCallback((path: string) => { if (window.innerWidth < WIDE) setBrowsing(false); openTexture(path) }, [openTexture])

  if (!pack || !textures) {
    return (
      <main className="flex flex-col px-8 pb-6">
        <BackButton inner="px-0!" />
        <div className="flex-1 flex flex-col items-center justify-center gap-4 text-center">
          {error ? <div className="w-full max-w-md"><ErrorMessage message={error} action={<Button variant="idle" size="sm" onClick={start}>{t.launch.retry}</Button>} /></div> : pack && <>
            <BlockHop size={48} />
            <div><div className="font-semibold">{fmt(d.preparing, { version: pack.version })}</div><p className="m-0 text-xs text-muted">{d.preparingHint}</p></div>
            {progress && progress.total > 0 && <div className="w-72"><ProgressBar value={progressPct(progress)} label={d.preparing} /></div>}
          </>}
        </div>
      </main>
    )
  }
  return (
    <main className="flex flex-col gap-3 pl-6 pr-6 pb-5 overflow-hidden!">
      <header className="flex items-center gap-3 min-w-0">
        <BackButton inner="px-0! pl-2! max-[1099px]:[&_.truncate]:max-w-44" />
        <button type="button" title={d.settings} onClick={() => setDialog('settings')} className="min-w-0 flex items-center gap-2 bg-transparent cursor-pointer hover:text-primary-hover"><span className="font-display text-xl truncate">{pack.name}</span></button>
        <span className="hidden min-[1100px]:block"><VersionTag versions={[pack.version]} /></span>
        <span className="flex-1" />
        <Button variant="ghost" size="sm" onClick={async () => { await tex.flush(); setDialog('versions') }}><History size={14} />{d.versions.title}</Button>
        <Button variant="secondary" size="sm" title={d.downloadHint} loading={busy === 'export'} disabled={!!busy} onClick={download}><span className="flex text-primary-hover"><Download size={13} /></span>{d.download}</Button>
        <Button variant={inst?.running ? 'primary' : 'secondary'} size="sm" title={inst?.running ? d.updateHint : d.updateOff} loading={busy === 'update'} disabled={!!busy || !inst?.running} onClick={update}><span className="flex"><Upload size={13} /></span>{d.update}</Button>
        {launching ? <LaunchStrip id={inst?.id ?? ''} compact className="w-56" />
          : !inst?.running && <Button variant="primary" size="sm" title={d.playHint} loading={busy === 'play'} disabled={!!busy || launch.status === 'preparing'} onClick={test}><span className="flex"><Play size={11} /></span>{d.play}</Button>}
      </header>
      {(error ?? tex.error) && <ErrorMessage message={(error ?? tex.error)!} onDismiss={() => { setError(null); tex.setError(null) }} />}

      {texture && tex.path && tex.doc
        ? <Workspace pack={pack} textures={textures} tex={tex} painter={painter} stamps={stamps} onOpen={openTexture} onSize={() => setDialog('size')} onReset={() => setDialog('reset')} browsing={browsing} onBrowse={() => setBrowsing(!browsing)}
            browser={browsing && <TextureBrowser column pack={pack} textures={textures} stamps={stamps} filter={filter} onFilter={setFilter} open={tex.path} onOpen={openFromList} />} onError={setError} />
        : <div className="flex-1 min-h-0 flex flex-col gap-3 px-2">
            <div className="flex items-center justify-between gap-4">
              <h3 className="m-0">{d.pickTitle}</h3>
              <Button variant="ghost" size="sm" onClick={() => openTexture('pack.png')}><img src={textureURL(id, 'pack.png', stamps['pack.png'] ?? pack.updatedAt)} alt="" className="w-5 h-5 object-contain [image-rendering:pixelated]" onError={(x) => { x.currentTarget.style.display = 'none' }} />{d.icon}</Button>
            </div>
            <div className="flex-1 min-h-0 grid"><TextureBrowser pack={pack} textures={textures} stamps={stamps} filter={filter} onFilter={setFilter} open={last.current} onOpen={openTexture} /></div>
          </div>}

      {/* Over the picture while one is open: beside it are the options, and under it the zoom. */}
      {note && <StatusMessage kind="success" className={`fixed z-60 w-88 ${texture ? 'bottom-20 right-72 min-[1100px]:right-82' : 'bottom-5 right-8'}`} headline={note.headline} detail={note.action && <span className="block mt-2">{note.action}</span>} onDismiss={() => setNote(null)} />}
      {dialog === 'versions' && <VersionsDialog pack={pack} onClose={() => setDialog(null)} onRestored={async () => { setDialog(null); setNote({ headline: d.versions.restored }); setStamps({}); await load(); if (tex.path) tex.open(tex.path) }} />}
      {dialog === 'settings' && <PackForm pack={pack} onClose={() => setDialog(null)} onDone={(p) => { setPack(p); setDialog(null) }} />}
      {dialog === 'size' && tex.path && tex.doc && <SizeDialog pack={id} path={tex.path} w={tex.doc.w} h={tex.doc.h} onClose={() => setDialog(null)} onPick={(w, h) => { tex.commit(resizeDoc(tex.base()!, w, h)); setDialog(null) }} />}
      {dialog === 'reset' && tex.path && <ConfirmDialog danger title={e.resetTitle} body={fmt(e.resetBody, { name: pretty(tex.path) })} confirmLabel={e.resetConfirm} onClose={() => setDialog(null)}
        onConfirm={async () => { const path = tex.path!; setDialog(null); await tex.flush(); try { await api.ResetTexture(id, path); setTextures(await api.OpenTexturePack(id)); setStamps((s) => ({ ...s, [path]: Date.now() })); await tex.open(path) } catch (x) { setError(messageOf(x)) } }} />}
    </main>
  )
}
