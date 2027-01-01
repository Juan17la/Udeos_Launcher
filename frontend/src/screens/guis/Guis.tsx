import { useCallback, useEffect, useState } from 'react'
import { api } from '../../api/bridge'
import Button from '../../components/atoms/Button'
import CardLink from '../../components/atoms/CardLink'
import { Input } from '../../components/atoms/Field'
import { Pencil, Search, Trash } from '../../components/atoms/icons'
import PixelIcon from '../../components/atoms/PixelIcon'
import { ConfirmDialog } from '../../components/molecules/Dialog'
import ErrorMessage from '../../components/molecules/ErrorMessage'
import NewTile from '../../components/molecules/NewTile'
import { useApp } from '../../state'
import { fmt } from '../../i18n/format'
import { messageOf } from '../../utils/errors'
import { ago } from '../../utils/format'
import { lastSave } from '../development/useTexture'
import type { MadeGui, ModCard } from '../../api/types'
import GuiForm from './GuiForm'
import GuiPreview from './GuiPreview'

/** The GUIs being made, as cards that open the editor. */
export default function Guis({ create }: { create?: number }) {
  const { t, go, cameBack, language } = useApp()
  const m = t.guis
  const [guis, setGuis] = useState<MadeGui[] | null>(null), [mods, setMods] = useState<ModCard[]>([])
  const [text, setText] = useState('')
  const [form, setForm] = useState<{ gui?: MadeGui } | null>(null)
  const [deleting, setDeleting] = useState<MadeGui | null>(null)
  const [error, setError] = useState<string | null>(null)
  const usedBy = (id: string) => mods.filter((x) => x.guis.includes(id)).map((x) => x.name).join(', ')
  const load = useCallback(() => lastSave.done.then(() => api.ListGuis()).then(setGuis).catch((e) => setError(messageOf(e))), [])
  useEffect(() => { load(); api.ListModProjects().then(setMods).catch(() => {}) }, [load])
  useEffect(() => { if (create && !cameBack) setForm({}) }, [create]) // eslint-disable-line react-hooks/exhaustive-deps
  const words = text.trim().toLowerCase(), shown = guis?.filter((x) => x.name.toLowerCase().includes(words))
  return (
    <main className="flex flex-col gap-6 pt-8 px-8 pb-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><h2 className="mb-1 flex items-center gap-3"><PixelIcon name="oak_planks" size={32} />{m.title}</h2><p className="m-0 text-muted">{m.hint}</p></div>
        {!!guis?.length && <Input className="w-52" icon={<Search />} aria-label={m.search} placeholder={m.search} value={text} onChange={(e) => setText(e.target.value)} />}
      </div>
      {error && <ErrorMessage message={error} onDismiss={() => setError(null)} />}
      {words && !shown?.length ? <p className="m-0 text-muted">{m.none}</p> : <div className="grid gap-6" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(240px, 100%), 1fr))' }}>
        {shown?.map((x) => (
          <div key={x.id} className="panel panel-hover relative flex flex-col gap-4 p-4">
            <CardLink label={x.name} onClick={() => go({ name: 'guiEditor', id: x.id })} />
            <div className="relative pointer-events-none"><GuiPreview gui={x} /></div>
            <div className="relative flex items-center gap-3 pointer-events-none">
              <div className="flex-1 min-w-0 flex flex-col gap-1.5">
                <span className="font-bold text-base leading-[1.2] truncate" title={x.name}>{x.name}</span>
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0"><span className="tag bg-tag-gray">{x.slots ? m.form.with : m.form.without}</span><span className="truncate text-xs text-muted">{ago(x.updatedAt, language)}</span></span>
                {usedBy(x.id) && <span className="truncate text-xs text-muted">{fmt(t.models.usedIn, { list: usedBy(x.id) })}</span>}
              </div>
              <span className="flex-none flex gap-3 pointer-events-auto">
                <Button variant="idle" size="sm" square title={m.rename} aria-label={m.rename} onClick={() => setForm({ gui: x })}><Pencil size={13} /></Button>
                <Button variant="danger" size="sm" square title={m.remove} aria-label={m.remove} onClick={() => setDeleting(x)}><Trash size={13} /></Button>
              </span>
            </div>
          </div>
        ))}
        {guis && !words && <NewTile label={m.new} icon="oak_planks" onClick={() => setForm({})} />}
      </div>}
      {form && <GuiForm {...form} onClose={() => setForm(null)} onDone={(id) => { if (form.gui) { setForm(null); load() } else go({ name: 'guiEditor', id }) }} />}
      {deleting && <ConfirmDialog danger title={m.removeTitle} body={[fmt(m.removeBody, { name: deleting.name }), usedBy(deleting.id) && fmt(t.models.removeUsed, { list: usedBy(deleting.id) })].filter(Boolean).join(' ')} confirmLabel={t.common.delete} onClose={() => setDeleting(null)}
        onConfirm={async () => { const { id } = deleting; setDeleting(null); try { await api.DeleteGui(id) } catch (e) { setError(messageOf(e)) } load() }} />}
    </main>
  )
}
