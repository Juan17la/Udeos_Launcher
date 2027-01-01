import { useCallback, useEffect, useState } from 'react'
import { api, onFileDrop } from '../../api/bridge'
import Button from '../../components/atoms/Button'
import CardLink from '../../components/atoms/CardLink'
import { Input } from '../../components/atoms/Field'
import { Folder, Pencil, Search, Trash } from '../../components/atoms/icons'
import PixelIcon from '../../components/atoms/PixelIcon'
import { ConfirmDialog } from '../../components/molecules/Dialog'
import ErrorMessage from '../../components/molecules/ErrorMessage'
import NewTile from '../../components/molecules/NewTile'
import { useApp } from '../../state'
import { fmt } from '../../i18n/format'
import { messageOf } from '../../utils/errors'
import { ago } from '../../utils/format'
import { DropArea } from '../instance/TabParts'
import { lastSave } from '../development/useTexture'
import type { MadeModel, ModCard, ModelFile } from '../../api/types'
import ModelForm from './ModelForm'
import ModelPreview from './ModelPreview'

/** The 3D models being made, as cards that open the editor. */
export default function Models({ create }: { create?: number }) {
  const { t, go, cameBack } = useApp()
  const m = t.models
  const [models, setModels] = useState<MadeModel[] | null>(null)
  const [text, setText] = useState('')
  const [mods, setMods] = useState<ModCard[]>([])
  const usedBy = (id: string) => mods.filter((x) => x.models.includes(id)).map((x) => x.name).join(', ')
  const [form, setForm] = useState<{ model?: MadeModel; file?: ModelFile } | null>(null)
  const [deleting, setDeleting] = useState<MadeModel | null>(null)
  const [error, setError] = useState<string | null>(null)
  // An editor just left may still be saving: its card must show what was made.
  const load = useCallback(() => lastSave.done.then(() => api.ListModels()).then(setModels).catch((e) => setError(messageOf(e))), [])
  useEffect(() => { load(); api.ListModProjects().then(setMods).catch(() => {}) }, [load])
  useEffect(() => { if (create && !cameBack) setForm({}) }, [create]) // eslint-disable-line react-hooks/exhaustive-deps
  const read = useCallback(async (path: string) => {
    if (!path) return
    setError(null)
    try { setForm({ file: await api.ReadModelFile(path) }) } catch (e) { setError(messageOf(e)) }
  }, [])
  useEffect(() => onFileDrop((paths) => { read(paths[0]) }), [read])
  const words = text.trim().toLowerCase(), shown = models?.filter((x) => x.name.toLowerCase().includes(words))
  return (
    <main className="flex flex-col gap-6 pt-8 px-8 pb-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="mb-1 flex items-center gap-3"><PixelIcon name="bricks" size={32} />{m.title}</h2>
          <p className="m-0 text-muted">{m.hint}</p>
        </div>
        <span className="flex items-center gap-3">
          {!!models?.length && <Input className="w-52" icon={<Search />} aria-label={m.search} placeholder={m.search} value={text} onChange={(e) => setText(e.target.value)} />}
          <Button variant="secondary" title={m.drop} onClick={() => api.PickModelFile().then(read, (e) => setError(messageOf(e)))}><span className="flex text-primary-hover"><Folder size={13} /></span>{m.open}</Button>
        </span>
      </div>
      {error && <ErrorMessage message={error} onDismiss={() => setError(null)} />}
      <DropArea>
        {words && !shown?.length ? <p className="m-0 text-muted">{m.none}</p> : <div className="grid gap-6" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(220px, 100%), 1fr))' }}>
          {shown?.map((x) => <ModelCard key={x.id} model={x} usedBy={usedBy(x.id)} onRename={() => setForm({ model: x })} onDelete={() => setDeleting(x)} />)}
          {models && !words && <NewTile label={m.new} icon="bricks" onClick={() => setForm({})} />}
        </div>}
      </DropArea>
      {form && <ModelForm {...form} onClose={() => setForm(null)} onDone={(id) => { if (form.model) { setForm(null); load() } else go({ name: 'modelEditor', id }) }} />}
      {deleting && <ConfirmDialog danger title={m.removeTitle} body={[fmt(m.removeBody, { name: deleting.name }), usedBy(deleting.id) && fmt(m.removeUsed, { list: usedBy(deleting.id) })].filter(Boolean).join(' ')} confirmLabel={t.common.delete} onClose={() => setDeleting(null)}
        onConfirm={async () => { const { id } = deleting; setDeleting(null); try { await api.DeleteModel(id) } catch (e) { setError(messageOf(e)) } load() }} />}
    </main>
  )
}

function ModelCard({ model, usedBy, onRename, onDelete }: { model: MadeModel; usedBy: string; onRename: () => void; onDelete: () => void }) {
  const { t, go, language } = useApp()
  const m = t.models, [x, y, z] = model.shape?.size ?? [1, 1, 1]
  return (
    <div className="panel panel-hover relative flex flex-col gap-4 p-4">
      <CardLink label={model.name} onClick={() => go({ name: 'modelEditor', id: model.id })} />
      <div className="relative pointer-events-none"><ModelPreview model={model} /></div>
      <div className="relative flex items-center gap-3 pointer-events-none">
        <div className="flex-1 min-w-0 flex flex-col gap-1.5">
          <span className="font-bold text-base leading-[1.2] truncate" title={model.name}>{model.name}</span>
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0"><span className="tag bg-tag-gray">{m.kinds[model.baked.kind]}</span>{x * y * z > 1 && <span className="tag bg-tag-gray font-mono">{fmt(m.spaces, { x, y, z })}</span>}<span className="truncate text-xs text-muted">{ago(model.updatedAt, language)}</span></span>
          {usedBy && <span className="truncate text-xs text-muted" title={usedBy}>{fmt(m.usedIn, { list: usedBy })}</span>}
        </div>
        <span className="flex-none flex gap-3 pointer-events-auto">
          <Button variant="idle" size="sm" square title={m.rename} aria-label={m.rename} onClick={onRename}><Pencil size={13} /></Button>
          <Button variant="danger" size="sm" square title={m.remove} aria-label={m.remove} onClick={onDelete}><Trash size={13} /></Button>
        </span>
      </div>
    </div>
  )
}
