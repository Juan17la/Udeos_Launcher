import { useState } from 'react'
import { api } from '../../api/bridge'
import Button from '../../components/atoms/Button'
import { Code, Folder, Lock } from '../../components/atoms/icons'
import Dialog, { ConfirmDialog } from '../../components/molecules/Dialog'
import ErrorMessage from '../../components/molecules/ErrorMessage'
import { useApp } from '../../state'
import { fmt } from '../../i18n/format'
import { messageOf } from '../../utils/errors'
import type { EditorList, ModProject, ModSpot } from '../../api/types'
import { nameOf } from './parts'

export const fileName = (path: string) => path.split('/').pop()!

/** Everything written by hand in a mod, and where to go on writing. */
export function CodePanel({ mod, onOpen, onRestore, onEditor }: { mod: ModProject; onOpen: (at?: ModSpot) => void; onRestore: (at: ModSpot) => void; /** Choose another editor. */ onEditor: () => void }) {
  const { t } = useApp()
  const m = t.mods.code, nameFor = (at: ModSpot) => { const e = mod.elements.find((x) => x.id === at.element); return e && nameOf(e) }
  const list = (files: ModSpot[], locked: boolean) => <ul className="m-0 p-0.5 list-none flex flex-col gap-2">{files.map((f) => <li key={f.file} className="flex items-center gap-3 pl-4 pr-3 py-2 bg-panel-2 edged">
    {locked && <span className="flex-none text-muted"><Lock size={14} /></span>}
    <span className="flex-1 min-w-0"><b className="block text-[13.5px] truncate">{nameFor(f) ?? fileName(f.file)}</b><span className="block font-mono text-xs text-muted break-all select-text">{f.file}</span></span>
    <Button size="sm" variant="idle" disabled={!mod.trusted} onClick={() => onOpen(f)}><Code size={14} />{m.open}</Button>
    {locked && <Button size="sm" variant="danger" onClick={() => onRestore(f)}>{m.restore}</Button>}
  </li>)}</ul>
  return (
    <div className="flex flex-col gap-5">
      <div><h3 className="m-0">{m.title}</h3><p className="m-0 mt-2 text-[13px] text-muted">{m.hint}</p></div>
      <div className="flex flex-wrap gap-3">
        <Button size="sm" variant="secondary" disabled={!mod.trusted} onClick={() => onOpen()}><Code size={14} />{m.openAll}</Button>
        <Button size="sm" variant="idle" onClick={() => api.OpenModFolder(mod.id)}><Folder size={13} />{t.mods.folder}</Button>
        <Button size="sm" variant="ghost" onClick={onEditor}>{m.changeEditor}</Button>
      </div>
      <section className="flex flex-col gap-2.5"><h4 className="m-0 text-[15px]!">{m.files}</h4>{mod.code.files.length ? list(mod.code.files, false) : <p className="m-0 text-xs text-muted">{m.none}</p>}</section>
      {mod.code.locked.length > 0 && <section className="flex flex-col gap-2.5"><h4 className="m-0 text-[15px]!">{m.locked}</h4><p className="m-0 text-xs text-muted">{m.lockedHint}</p>{list(mod.code.locked, true)}</section>}
    </div>
  )
}

/** Which editor to open code in: one that was found, or any other program. */
export function EditorDialog({ editors, onClose, onDone }: { editors: EditorList; onClose: () => void; onDone: () => void }) {
  const { t } = useApp()
  const m = t.mods.code, [error, setError] = useState<string | null>(null)
  const pick = async () => { try { if (await api.PickEditor()) onDone() } catch (e) { setError(messageOf(e)) } }
  return (
    <Dialog title={m.editorTitle} onClose={onClose} actions={<><Button variant="idle" onClick={onClose}>{t.common.cancel}</Button><Button variant="secondary" onClick={pick}>{m.otherEditor}</Button></>}>
      <div className="flex flex-col gap-3">
        <p className="m-0">{editors.found.length ? m.editorHint : m.noEditor}</p>
        {editors.found.map((e) => <Button key={e.path} variant={e.path === editors.chosen ? 'primary' : 'idle'} aria-pressed={e.path === editors.chosen} title={e.path} block onClick={() => api.SetEditor(e.path).then(onDone, (x) => setError(messageOf(x)))}>{e.name}</Button>)}
        {error && <ErrorMessage message={error} />}
      </div>
    </Dialog>
  )
}

/** Files of the launcher's that were changed by hand: keep each one so, or have it back. */
export function ChangedDialog({ files, onKeep, onRestore, onLater }: { files: ModSpot[]; onKeep: (at: ModSpot) => void; onRestore: (at: ModSpot) => void; onLater: () => void }) {
  const { t } = useApp()
  const m = t.mods.code
  return (
    <Dialog title={m.changedTitle} width={600} onClose={onLater} actions={<Button variant="idle" onClick={onLater}>{m.later}</Button>}>
      <p className="m-0 mb-4">{m.changedBody}</p>
      <ul className="m-0 p-0.5 list-none flex flex-col gap-2 max-h-72 overflow-y-auto">{files.map((f) => <li key={f.file} className="flex items-center gap-3 px-3 py-2 bg-panel-2 edged">
        <span className="flex-1 min-w-0"><b className="block truncate">{fileName(f.file)}</b><span className="block font-mono text-xs text-muted break-all">{f.file}</span></span>
        <Button size="sm" variant="secondary" onClick={() => onKeep(f)}>{m.keep}</Button><Button size="sm" variant="danger" onClick={() => onRestore(f)}>{m.restore}</Button>
      </li>)}</ul>
    </Dialog>
  )
}

export function RestoreDialog({ file, onClose, onConfirm }: { file: ModSpot; onClose: () => void; onConfirm: () => void }) {
  const { t } = useApp()
  const m = t.mods.code
  return <ConfirmDialog danger title={m.restoreTitle} body={fmt(m.restoreBody, { file: fileName(file.file) })} confirmLabel={m.restore} onClose={onClose} onConfirm={onConfirm} />
}
