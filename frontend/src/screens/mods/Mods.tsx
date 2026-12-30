import { useCallback, useEffect, useState } from 'react'
import { api } from '../../api/bridge'
import Button from '../../components/atoms/Button'
import CardLink from '../../components/atoms/CardLink'
import { Input } from '../../components/atoms/Field'
import { Folder, Search, Trash } from '../../components/atoms/icons'
import PixelIcon from '../../components/atoms/PixelIcon'
import { ConfirmDialog } from '../../components/molecules/Dialog'
import ErrorMessage from '../../components/molecules/ErrorMessage'
import NewTile from '../../components/molecules/NewTile'
import { useApp } from '../../state'
import { fmt } from '../../i18n/format'
import { messageOf } from '../../utils/errors'
import { ago } from '../../utils/format'
import type { ModCard } from '../../api/types'
import ModForm from './ModForm'

/** The mods being made, as cards that open the editor. */
export default function Mods({ create }: { create?: number }) {
  const { t, go, cameBack } = useApp()
  const m = t.mods
  const [mods, setMods] = useState<(ModCard & { icon: string })[] | null>(null)
  const [text, setText] = useState('')
  const [form, setForm] = useState(false)
  const [deleting, setDeleting] = useState<ModCard | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(() => api.ListModProjects().then((l) => Promise.all(l.map(async (x) => ({ ...x, icon: await api.GetModPicture(x.id, 'mod-icon').then((p) => p.png).catch(() => '') })))).then(setMods).catch((e) => setError(messageOf(e))), [])
  useEffect(() => { load() }, [load])
  useEffect(() => { if (create && !cameBack) setForm(true) }, [create]) // eslint-disable-line react-hooks/exhaustive-deps
  const open = async () => {
    setError(null)
    try { const path = await api.PickModFolder(); if (path) go({ name: 'modEditor', id: (await api.ImportMod(path)).id }) } catch (e) { setError(messageOf(e)) }
  }
  const words = text.trim().toLowerCase(), shown = mods?.filter((x) => x.name.toLowerCase().includes(words))
  return (
    <main className="flex flex-col gap-6 pt-8 px-8 pb-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><h2 className="mb-1 flex items-center gap-3"><PixelIcon name="redstone_block" size={32} />{m.title}</h2><p className="m-0 text-muted">{m.hint}</p></div>
        <span className="flex items-center gap-3">
          {!!mods?.length && <Input className="w-52" icon={<Search />} aria-label={m.search} placeholder={m.search} value={text} onChange={(e) => setText(e.target.value)} />}
          <Button variant="secondary" title={m.openHint} onClick={open}><span className="flex text-primary-hover"><Folder size={13} /></span>{m.open}</Button>
        </span>
      </div>
      {error && <ErrorMessage message={error} onDismiss={() => setError(null)} />}
      {words && !shown?.length ? <p className="m-0 text-muted">{m.none}</p> : <div className="grid gap-6" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(300px, 100%), 1fr))' }}>
        {shown?.map((x) => <Card key={x.id} mod={x} onDelete={() => setDeleting(x)} />)}
        {mods && !words && <NewTile label={m.new} icon="redstone_block" onClick={() => setForm(true)} />}
      </div>}
      {form && <ModForm onClose={() => setForm(false)} onDone={(id) => go({ name: 'modEditor', id })} />}
      {deleting && <ConfirmDialog danger title={m.removeTitle} body={fmt(m.removeBody, { name: deleting.name })} confirmLabel={t.common.delete} onClose={() => setDeleting(null)}
        onConfirm={async () => { const { id } = deleting; setDeleting(null); try { await api.DeleteMod(id) } catch (e) { setError(messageOf(e)) } load() }} />}
    </main>
  )
}

function Card({ mod, onDelete }: { mod: ModCard & { icon: string }; onDelete: () => void }) {
  const { t, go, language } = useApp()
  const m = t.mods
  return (
    <div className="panel panel-hover relative flex flex-col justify-between gap-5 min-h-40 p-5">
      <CardLink label={mod.name} onClick={() => go({ name: 'modEditor', id: mod.id })} />
      <div className="relative flex items-center gap-4 pointer-events-none">
        {mod.icon ? <img src={`data:image/png;base64,${mod.icon}`} alt="" className="w-12 h-12 object-contain [image-rendering:pixelated]" /> : <PixelIcon name="redstone_block" size={48} />}
        <span className="min-w-0 flex flex-col gap-1.5"><span className="font-bold text-base leading-[1.2] truncate" title={mod.name}>{mod.name}</span><span className="tag bg-tag-gray self-start">{fmt(m.platform, { version: mod.minecraft })}</span></span>
      </div>
      <div className="relative flex items-center gap-3 pointer-events-none">
        <span className="flex-1 min-w-0 truncate text-xs text-muted">{fmt(m.things, { n: mod.elements })} · {ago(mod.updatedAt, language)}</span>
        <span className="pointer-events-auto"><Button variant="danger" size="sm" square title={m.remove} aria-label={m.remove} onClick={onDelete}><Trash size={13} /></Button></span>
      </div>
    </div>
  )
}
