import { useEffect, useMemo, useState } from 'react'
import { api, openExternal } from '../../api/bridge'
import Button from '../../components/atoms/Button'
import { Input, Label, Select } from '../../components/atoms/Field'
import Dialog from '../../components/molecules/Dialog'
import ErrorMessage from '../../components/molecules/ErrorMessage'
import SegmentedControl from '../../components/molecules/SegmentedControl'
import { useApp } from '../../state'
import { fmt } from '../../i18n/format'
import { messageOf } from '../../utils/errors'
import type { PackImport, TexturePack } from '../../api/types'

/** The last release that reads each pack_format; a pack in between belongs to the one under it. */
const FORMATS: [number, string][] = [[1, '1.8.9'], [2, '1.10.2'], [3, '1.12.2'], [4, '1.14.4'], [5, '1.16.1'], [6, '1.16.5'], [7, '1.17.1'], [8, '1.18.2'], [9, '1.19.2'], [12, '1.19.4'], [15, '1.20.1'], [18, '1.20.2'], [22, '1.20.4'], [32, '1.20.6'],
  [34, '1.21.1'], [42, '1.21.3'], [46, '1.21.4'], [55, '1.21.5'], [63, '1.21.6'], [64, '1.21.8'], [69, '1.21.10'], [75, '1.21.11']]
const SIZES = [16, 32, 64, 128, 256]
/** 1.8 is the first version the test world is built for. */
const supported = (v: string) => { const [a, b] = v.split('.').map(Number); return a > 1 || b >= 8 }

/** The form of a new pack (from: an existing one to start from) or, with `pack`, its settings. */
export default function PackForm({ pack, from, onClose, onDone }: { pack?: TexturePack; from?: PackImport; onClose: () => void; onDone: (p: TexturePack) => void }) {
  const { t } = useApp()
  const f = t.dev.form
  const [name, setName] = useState(pack?.name ?? from?.name ?? f.defaultName)
  const [description, setDescription] = useState(pack?.description ?? from?.description ?? '')
  const [versions, setVersions] = useState<string[] | null>(null)
  const [version, setVersion] = useState(pack?.version ?? '')
  const [size, setSize] = useState(String((pack?.scale ?? 1) * 16))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (pack) return
    api.ListVersions().then((l) => {
      const all = l.versions.filter((v) => v.type === 'release' && supported(v.id)).map((v) => v.id)
      setVersions(all)
      const guess = from && from.format <= FORMATS[FORMATS.length - 1][0] ? [...FORMATS].reverse().find(([n]) => n <= from.format)?.[1] : undefined
      setVersion(guess && all.includes(guess) ? guess : l.latestRelease)
    }).catch((e) => setError(messageOf(e)))
  }, [pack, from])
  const sizes = useMemo(() => (SIZES.includes(Number(size)) ? SIZES : [...SIZES, Number(size)]), []) // eslint-disable-line react-hooks/exhaustive-deps
  const ready = !!name.trim() && !!version && !busy
  const submit = async () => {
    setBusy(true); setError(null)
    try {
      onDone(pack ? await api.SetTexturePack(pack.id, name, description, Number(size) / 16) : await api.CreateTexturePack(name, description, version, Number(size) / 16, from?.path ?? ''))
    } catch (e) { setError(messageOf(e)); setBusy(false) }
  }
  const old = version.startsWith('1.') && Number(version.split('.')[1]) < 14
  return (
    <Dialog title={pack ? t.dev.settings : t.dev.new} width={500} onClose={onClose} actions={<>
      <Button variant="idle" disabled={busy} onClick={onClose}>{t.common.cancel}</Button>
      <Button variant="primary" loading={busy} disabled={!ready} onClick={submit}>{pack ? t.common.save : f.create}</Button>
    </>}>
      <div className="flex flex-col gap-4" onKeyDown={(e) => { if (e.key === 'Enter' && e.target instanceof HTMLInputElement && ready) submit() }}>
        {from && <p className="m-0 text-muted"><b className="text-text">{fmt(f.from, { name: from.name, n: from.textures })}</b><br />{f.fromHint}</p>}
        <div><Label htmlFor="pack-name">{f.name}</Label><Input id="pack-name" autoFocus maxLength={48} value={name} onFocus={(e) => e.target.select()} onChange={(e) => setName(e.target.value)} /></div>
        <div><Label htmlFor="pack-desc">{f.description}</Label><Input id="pack-desc" maxLength={120} placeholder={f.descriptionHint} value={description} onChange={(e) => setDescription(e.target.value)} /></div>
        {!pack && (
          <div>
            <Label htmlFor="pack-version">{f.version}</Label>
            <Select id="pack-version" value={version} disabled={!versions} onChange={(e) => setVersion(e.target.value)}>
              {versions ? versions.map((v) => <option key={v} value={v}>{v}</option>) : <option value="">{t.common.loading}</option>}
            </Select>
            {old && <p className="m-0 mt-2 text-xs text-muted">{f.legacy}</p>}
          </div>
        )}
        <div>
          <Label>{f.size}</Label>
          <SegmentedControl aria-label={f.size} value={size} onChange={setSize} options={sizes.map((n) => ({ value: String(n), label: `${n}×${n}` }))} />
          <p className="m-0 mt-2 text-xs text-muted">{f.sizeHint}</p>
        </div>
        {!pack && (
          <p className="m-0 text-xs text-muted">{f.eulaNotice}{' '}
            <a href="https://aka.ms/MinecraftEULA" className="text-primary-hover underline" onClick={(e) => { e.preventDefault(); openExternal('https://aka.ms/MinecraftEULA') }}>{t.servers.create.eulaLink}</a>.
          </p>
        )}
        {error && <ErrorMessage message={error} />}
      </div>
    </Dialog>
  )
}
