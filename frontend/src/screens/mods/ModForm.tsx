import { useState } from 'react'
import { api, openExternal } from '../../api/bridge'
import Button from '../../components/atoms/Button'
import { Input, Label } from '../../components/atoms/Field'
import Dialog from '../../components/molecules/Dialog'
import ErrorMessage from '../../components/molecules/ErrorMessage'
import { useApp } from '../../state'
import { fmt } from '../../i18n/format'
import { messageOf } from '../../utils/errors'
import { idFrom } from '../../utils/modIds'
import { IdHint } from './parts'

const EULA = 'https://aka.ms/MinecraftEULA'
/** The one Minecraft version mods are made for (internal/modmaker). */
export const MOD_VERSION = '26.3'

/** A new mod: its name, and the ID suggested from it until the player types one. */
export default function ModForm({ onClose, onDone }: { onClose: () => void; onDone: (id: string) => void }) {
  const { t } = useApp()
  const f = t.mods.form
  const [name, setName] = useState(f.defaultName), [id, setId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const modId = id ?? idFrom(name), ready = !!name.trim() && modId.length >= 2 && !busy
  const submit = async () => { setBusy(true); setError(null); try { onDone((await api.CreateMod(name, modId)).id) } catch (e) { setError(messageOf(e)); setBusy(false) } }
  return (
    <Dialog title={t.mods.new} width={480} onClose={onClose} actions={<>
      <Button variant="idle" disabled={busy} onClick={onClose}>{t.common.cancel}</Button>
      <Button variant="primary" loading={busy} disabled={!ready} onClick={submit}>{f.create}</Button>
    </>}>
      <div className="flex flex-col gap-4">
        <div><Label htmlFor="mod-name">{f.name}</Label><Input id="mod-name" autoFocus maxLength={48} value={name} onFocus={(e) => e.target.select()} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && ready) submit() }} /></div>
        <div><Label htmlFor="mod-id">{f.id}</Label><Input id="mod-id" className="font-mono" maxLength={41} spellCheck={false} value={modId} onChange={(e) => setId(e.target.value.toLowerCase())} /><IdHint lacks={!!name.trim() && modId.length < 2} hint={f.idHint} /></div>
        <p className="m-0 text-xs text-muted">{fmt(f.about, { version: MOD_VERSION })} {f.eula}{' '}<a href={EULA} className="text-primary-hover underline" onClick={(e) => { e.preventDefault(); openExternal(EULA) }}>{t.servers.create.eulaLink}</a>.</p>
        {error && <ErrorMessage message={error} />}
      </div>
    </Dialog>
  )
}
