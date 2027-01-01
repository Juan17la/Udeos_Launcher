import { useState } from 'react'
import { api } from '../../api/bridge'
import Button from '../../components/atoms/Button'
import { Input, Label } from '../../components/atoms/Field'
import Dialog from '../../components/molecules/Dialog'
import ErrorMessage from '../../components/molecules/ErrorMessage'
import SegmentedControl from '../../components/molecules/SegmentedControl'
import { useApp } from '../../state'
import { encodeAway } from '../../utils/encodeAway'
import { messageOf } from '../../utils/errors'
import { fromTemplate, templatesFor, type Template } from '../../utils/gui'
import type { MadeGui } from '../../api/types'
import { workOf } from './work'

/** The form of a new GUI or, with `gui`, its name. */
export default function GuiForm({ gui, called, onClose, onDone }: { gui?: MadeGui; /** The name it starts with: that of what it is for. */ called?: string; onClose: () => void; onDone: (id: string, name: string) => void }) {
  const { t } = useApp()
  const f = t.guis.form
  const [name, setName] = useState(gui?.name ?? called?.slice(0, 48) ?? f.defaultName), [slots, setSlots] = useState(true), [from, setFrom] = useState<Template>('chest')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const submit = async () => {
    setBusy(true); setError(null)
    try {
      if (gui) { await api.RenameGui(gui.id, name); onDone(gui.id, name); return }
      const doc = fromTemplate(from, slots, name.trim(), t.guis.editor.layer, f.words), { png, layers } = await encodeAway(doc)
      onDone((await api.CreateGui(name, await workOf(doc, png, layers))).id, name)
    } catch (e) { setError(messageOf(e)); setBusy(false) }
  }
  return (
    <Dialog title={gui ? t.guis.rename : t.guis.new} width={500} onClose={onClose} actions={<>
      <Button variant="idle" disabled={busy} onClick={onClose}>{t.common.cancel}</Button>
      <Button variant="primary" loading={busy} disabled={!name.trim()} onClick={submit}>{gui ? t.common.save : f.create}</Button>
    </>}>
      <div className="flex flex-col gap-4">
        <div><Label htmlFor="gui-name">{f.name}</Label><Input id="gui-name" autoFocus maxLength={48} value={name} onFocus={(e) => e.target.select()} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && name.trim() && !busy) submit() }} /></div>
        {!gui && <>
          <div><Label>{f.kind}</Label><SegmentedControl aria-label={f.kind} value={slots ? 'with' : 'without'} onChange={(v) => { setSlots(v === 'with'); setFrom(templatesFor(v === 'with')[0]) }} options={(['with', 'without'] as const).map((v) => ({ value: v, label: f[v] }))} /><p className="m-0 mt-2 text-xs text-muted">{slots ? f.withHint : f.withoutHint}</p></div>
          <div><Label>{f.from}</Label><SegmentedControl aria-label={f.from} value={from} onChange={setFrom} options={templatesFor(slots).map((v) => ({ value: v, label: f.templates[v] }))} /></div>
        </>}
        {error && <ErrorMessage message={error} />}
      </div>
    </Dialog>
  )
}
