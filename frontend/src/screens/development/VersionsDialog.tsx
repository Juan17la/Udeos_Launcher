import { useCallback, useEffect, useState } from 'react'
import { api, textureURL } from '../../api/bridge'
import Button from '../../components/atoms/Button'
import { Input } from '../../components/atoms/Field'
import { SkeletonRows } from '../../components/atoms/Loader'
import Dialog from '../../components/molecules/Dialog'
import ErrorMessage from '../../components/molecules/ErrorMessage'
import { useApp } from '../../state'
import { fmt } from '../../i18n/format'
import { messageOf } from '../../utils/errors'
import { ago } from '../../utils/format'
import type { PackVersion, TexturePack } from '../../api/types'

/** The pack's saved versions, newest first, each with what changed in it; any can be gone back to. */
export default function VersionsDialog({ pack, onClose, onRestored }: { pack: TexturePack; onClose: () => void; onRestored: () => void }) {
  const { t, language } = useApp()
  const v = t.dev.versions
  const [list, setList] = useState<PackVersion[] | null>(null)
  const [label, setLabel] = useState('')
  const [busy, setBusy] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(() => api.ListPackVersions(pack.id).then(setList).catch((e) => setError(messageOf(e))), [pack.id])
  useEffect(() => { load() }, [load])
  const act = async (id: number, fn: () => Promise<unknown>) => {
    setBusy(id); setError(null)
    try { await fn() } catch (e) { setError(messageOf(e)) }
    setBusy(null)
  }
  return (
    <Dialog title={v.title} width={620} onClose={onClose} actions={<Button variant="idle" onClick={onClose}>{t.common.close}</Button>}>
      <div className="flex flex-col gap-4">
        <p className="m-0 text-muted">{v.hint}</p>
        <form className="flex gap-3" onSubmit={(e) => { e.preventDefault(); act(0, async () => { await api.SavePackVersion(pack.id, label.trim()); setLabel(''); await load() }) }}>
          <Input value={label} maxLength={60} placeholder={v.name} aria-label={v.name} onChange={(e) => setLabel(e.target.value)} />
          <Button type="submit" variant="secondary" loading={busy === 0}>{v.save}</Button>
        </form>
        {error && <ErrorMessage message={error} />}
        <SkeletonRows active={!list && !error} n={3} />
        {list?.length === 0 && <p className="m-0 py-4 text-center text-muted">{v.empty}</p>}
        <ul className="m-0 p-1 list-none flex flex-col gap-3 max-h-[46vh] overflow-y-auto">
          {list?.map((x) => (
            <li key={x.id} className="row gap-3! py-2.5!">
              <div className="min-w-0 flex-1 flex flex-col gap-0.5">
                <span className="font-semibold truncate">{x.label || v.kinds[x.kind]}</span>
                <span className="text-xs text-muted truncate">{ago(x.createdAt, language)} · {fmt(v.n, { n: x.textures })}</span>
              </div>
              {x.changed.length ? <span className="flex gap-1.5">
                {x.changed.slice(0, 4).map((p) => <img key={p} src={textureURL(pack.id, p, x.id, x.id)} alt="" onError={(e) => { e.currentTarget.style.visibility = 'hidden' /* a texture this version took out */ }} title={p.split('/textures/')[1]} className="w-8 h-8 object-cover object-top bg-well [image-rendering:pixelated]" />)}
                {x.changed.length > 4 && <span className="self-center text-xs text-muted tabular-nums">+{x.changed.length - 4}</span>}
              </span> : <span className="text-xs text-muted">{v.none}</span>}
              {x.current ? <span className="tag bg-tag-gray">{v.current}</span>
                : <Button variant="idle" size="sm" loading={busy === x.id} disabled={busy !== null} onClick={() => act(x.id, async () => { await api.RestorePackVersion(pack.id, x.id); onRestored() })}>{v.restore}</Button>}
            </li>
          ))}
        </ul>
      </div>
    </Dialog>
  )
}
