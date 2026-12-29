import { useCallback, useEffect, useState } from 'react'
import { api, onFileDrop, textureURL } from '../../api/bridge'
import Button from '../../components/atoms/Button'
import CardLink from '../../components/atoms/CardLink'
import { Folder, Pencil, Trash } from '../../components/atoms/icons'
import PixelIcon from '../../components/atoms/PixelIcon'
import { ConfirmDialog } from '../../components/molecules/Dialog'
import ErrorMessage from '../../components/molecules/ErrorMessage'
import NewTile from '../../components/molecules/NewTile'
import { VersionTag } from '../../components/molecules/Tags'
import { useApp } from '../../state'
import { fmt } from '../../i18n/format'
import { messageOf } from '../../utils/errors'
import { ago } from '../../utils/format'
import { DropArea } from '../instance/TabParts'
import type { PackImport, TexturePack } from '../../api/types'
import PackForm from './PackForm'

/** The creator tools, a section each. For now: texture packs, as cards that open the editor. */
export default function Development({ create }: { create?: number }) {
  const { t, go, cameBack } = useApp()
  const d = t.dev
  const [packs, setPacks] = useState<TexturePack[] | null>(null)
  const [form, setForm] = useState<{ pack?: TexturePack; from?: PackImport } | null>(null)
  const [deleting, setDeleting] = useState<TexturePack | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(() => api.ListTexturePacks().then(setPacks).catch((e) => setError(messageOf(e))), [])
  useEffect(() => { load() }, [load])
  // The sidebar's New button; coming Back here must not ask again.
  useEffect(() => { if (create && !cameBack) setForm({}) }, [create]) // eslint-disable-line react-hooks/exhaustive-deps
  const read = useCallback(async (path: string) => {
    if (!path) return
    setError(null)
    try { setForm({ from: await api.ReadTexturePack(path) }) } catch (e) { setError(messageOf(e)) }
  }, [])
  useEffect(() => onFileDrop((paths) => { read(paths[0]) }), [read])
  return (
    <main className="flex flex-col gap-6 pt-8 px-8 pb-10">
      <div>
        <h2 className="mb-1 flex items-center gap-3"><PixelIcon name="diamond_pickaxe" size={32} />{d.title}</h2>
        <p className="m-0 text-muted">{d.subtitle}</p>
      </div>
      {error && <ErrorMessage message={error} onDismiss={() => setError(null)} />}
      <DropArea className="flex flex-col gap-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div><h3 className="mb-1">{d.packs}</h3><p className="m-0 text-sm text-muted">{d.packsHint}</p></div>
          <Button variant="secondary" size="sm" title={d.drop} onClick={() => api.PickTexturePack().then(read, (e) => setError(messageOf(e)))}><span className="flex text-primary-hover"><Folder size={13} /></span>{d.open}</Button>
        </div>
        <div className="grid gap-6" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(300px, 100%), 1fr))' }}>
          {packs?.map((p) => <PackCard key={p.id} pack={p} onSettings={() => setForm({ pack: p })} onDelete={() => setDeleting(p)} />)}
          {packs && <NewTile label={d.new} icon="diamond_pickaxe" onClick={() => setForm({})} />}
        </div>
      </DropArea>
      {form && <PackForm {...form} onClose={() => setForm(null)} onDone={(p) => { if (form.pack) { setForm(null); load() } else go({ name: 'packEditor', id: p.id }) }} />}
      {deleting && <ConfirmDialog danger title={d.removeTitle} body={fmt(d.removeBody, { name: deleting.name })} confirmLabel={t.common.delete} onClose={() => setDeleting(null)}
        onConfirm={async () => { const { id } = deleting; setDeleting(null); try { await api.DeleteTexturePack(id) } catch (e) { setError(messageOf(e)) } load() }} />}
    </main>
  )
}

/** A pack: its last textures, name and version. The whole card opens it. */
function PackCard({ pack, onSettings, onDelete }: { pack: TexturePack; onSettings: () => void; onDelete: () => void }) {
  const { t, go, language } = useApp()
  const d = t.dev, shown = pack.edited.filter((p) => p !== 'pack.png').slice(0, 5)
  return (
    <div className="panel panel-hover relative flex flex-col justify-between gap-5 p-5">
      <CardLink label={pack.name} onClick={() => go({ name: 'packEditor', id: pack.id })} />
      <div className="relative flex items-center gap-2.5 h-10 pointer-events-none">
        {shown.length
          ? shown.map((p) => <img key={p} src={textureURL(pack.id, p, pack.updatedAt)} alt="" className="w-10 h-10 bg-well edged object-cover object-top [image-rendering:pixelated]" />)
          : <><PixelIcon name="stone" size={32} /><span className="text-xs text-muted">{d.untouched}</span></>}
      </div>
      <div className="relative flex items-center gap-4 pointer-events-none">
        <div className="flex-1 min-w-0 flex flex-col gap-1.5">
          <span className="font-bold text-base leading-[1.2] truncate" title={pack.name}>{pack.name}</span>
          <span className="flex items-center gap-2 min-w-0"><VersionTag versions={[pack.version]} /><span className="truncate text-xs text-muted">{pack.edited.length ? `${fmt(d.changed, { n: pack.edited.length })} · ` : ''}{ago(pack.updatedAt, language)}</span></span>
        </div>
        <span className="flex-none flex gap-3 pointer-events-auto">
          <Button variant="idle" size="sm" square title={d.settings} aria-label={d.settings} onClick={onSettings}><Pencil size={13} /></Button>
          <Button variant="danger" size="sm" square title={d.remove} aria-label={d.remove} onClick={onDelete}><Trash size={13} /></Button>
        </span>
      </div>
    </div>
  )
}
