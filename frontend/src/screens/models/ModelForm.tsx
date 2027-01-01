import { useEffect, useMemo, useState } from 'react'
import { api } from '../../api/bridge'
import Button from '../../components/atoms/Button'
import { Input, Label } from '../../components/atoms/Field'
import { Search } from '../../components/atoms/icons'
import { Spinner } from '../../components/atoms/Loader'
import Dialog from '../../components/molecules/Dialog'
import ErrorMessage from '../../components/molecules/ErrorMessage'
import SegmentedControl from '../../components/molecules/SegmentedControl'
import { useApp } from '../../state'
import { fmt } from '../../i18n/format'
import { encodeAway } from '../../utils/encodeAway'
import { isCanceled, messageOf } from '../../utils/errors'
import { pretty } from '../../utils/format'
import { BODY_NAMES, bodied, type Body } from '../../utils/mob'
import { imported, SHAPE_NAMES, shaped, type Model, type Shape } from '../../utils/model'
import { readPicture } from '../../utils/picture'
import type { MadeModel, ModelFile } from '../../api/types'
import { workOf } from './work'

/** The form of a new model (file: one to start from) or, with `model`, its name. */
export default function ModelForm({ model, file, called, only, onClose, onDone }: { model?: MadeModel; file?: ModelFile; /** The name it starts with: that of what it is for. */ called?: string; /** What the model is for. An item can use a block's too. */ only?: Model['kind']; onClose: () => void; onDone: (id: string) => void }) {
  const { t } = useApp()
  const f = t.models.form, e = t.models.editor
  const [name, setName] = useState(model?.name ?? called?.slice(0, 48) ?? (file ? pretty(file.name) : f.defaultName))
  const [kind, setKind] = useState<Model['kind']>(only ?? 'block')
  const [from, setFrom] = useState<'shape' | 'game'>('shape')
  const [shape, setShape] = useState<Shape>('cube'), [body, setBody] = useState<Body>('two')
  const [detail, setDetail] = useState('1')
  const [games, setGames] = useState<string[] | null>(null)
  const [text, setText] = useState(''), [chosen, setChosen] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (from !== 'game') return
    let done = false
    api.GameModels().then((l) => { done = true; setGames(l) }).catch((x) => { done = true; const m = messageOf(x); if (!isCanceled(m)) setError(m) })
    return () => { if (!done) api.CancelDownload('models') }
  }, [from])
  const list = useMemo(() => {
    const words = text.trim().toLowerCase()
    return (games ?? []).map((id) => ({ id, name: pretty(id), item: id.startsWith('item/') })).filter((m) => m.name.toLowerCase().includes(words) && !(m.item && only === 'block')).sort((a, b) => a.name.length - b.name.length || a.name.localeCompare(b.name)).slice(0, 60)
  }, [games, text, only])
  const ready = !!name.trim() && !busy && (!!model || !!file || kind === 'mob' || from !== 'game' || !!chosen)
  const submit = async () => {
    setBusy(true); setError(null)
    try {
      if (model) { await api.RenameModel(model.id, name); onDone(model.id); return }
      const own = new Map(await Promise.all(Object.entries(file?.pictures ?? {}).map(async ([p, png]) => [p, await readPicture(png)] as const)))
      const doc = file ? imported(file.model, kind, own, e.cube, e.layer) : kind === 'mob' ? bodied(body, Number(detail), e.parts, e.layer) : from === 'game' ? imported(await api.GameModel(chosen), kind, own, e.cube, e.layer) : shaped(shape, kind, Number(detail), e.cube, e.layer)
      const { png, layers } = await encodeAway(doc)
      onDone((await api.CreateModel(name, workOf(doc, png, layers))).id)
    } catch (x) { setError(messageOf(x)); setBusy(false) }
  }
  return (
    <Dialog title={model ? t.models.rename : t.models.new} width={500} onClose={onClose} actions={<>
      <Button variant="idle" disabled={busy} onClick={onClose}>{t.common.cancel}</Button>
      <Button variant="primary" loading={busy} disabled={!ready} onClick={submit}>{model ? t.common.save : f.create}</Button>
    </>}>
      <div className="flex flex-col gap-4">
        {file && <p className="m-0 text-muted">{fmt(f.file, { name: `${file.name}.json` })}</p>}
        <div><Label htmlFor="model-name">{f.name}</Label><Input id="model-name" autoFocus maxLength={48} value={name} onFocus={(x) => x.target.select()} onChange={(x) => setName(x.target.value)} onKeyDown={(x) => { if (x.key === 'Enter' && ready) submit() }} /></div>
        {!model && (!only || only === 'item') && <div><Label>{f.kind}</Label><SegmentedControl aria-label={f.kind} value={kind} onChange={setKind} options={(file || only ? (['block', 'item'] as const) : (['block', 'item', 'mob'] as const)).map((k) => ({ value: k, label: t.models.kinds[k] }))} /></div>}
        {!model && !file && <>
          {kind !== 'mob' && <div><Label>{f.from}</Label><SegmentedControl aria-label={f.from} value={from} onChange={setFrom} options={(['shape', 'game'] as const).map((k) => ({ value: k, label: f[k] }))} /></div>}
          {from === 'shape' || kind === 'mob' ? <>
            {kind === 'mob' ? <div><Label>{f.body}</Label><SegmentedControl aria-label={f.body} value={body} onChange={setBody} options={BODY_NAMES.map((s) => ({ value: s, label: f.bodies[s] }))} /><p className="m-0 mt-2 text-xs text-muted">{f.bodyHint}</p></div> : <SegmentedControl aria-label={f.shape} value={shape} onChange={setShape} options={SHAPE_NAMES.map((s) => ({ value: s, label: f.shapes[s] }))} />}
            <div>
              <Label>{f.detail}</Label>
              <SegmentedControl aria-label={f.detail} value={detail} onChange={setDetail} options={['1', '2', '4'].map((n) => ({ value: n, label: String(Number(n) * 16) }))} />
              <p className="m-0 mt-2 text-xs text-muted">{f.detailHint}</p>
            </div>
          </> : <div className="flex flex-col gap-2">
            <Input role="searchbox" icon={<Search />} aria-label={f.search} placeholder={f.search} value={text} onChange={(x) => setText(x.target.value)} />
            <ul className="m-0 p-1 h-44 overflow-y-auto list-none well flex flex-col" aria-label={f.game}>
              {!games ? !error && <li className="flex items-center gap-2 p-2 text-muted"><Spinner />{f.loading}</li> : list.length ? list.map((m) => (
                <li key={m.id}><button type="button" aria-pressed={chosen === m.id} onClick={() => { setChosen(m.id); setKind(m.item ? 'item' : 'block') }} className={`flex justify-between w-full px-2 py-1.5 text-left cursor-pointer ${chosen === m.id ? 'selected' : 'bg-transparent hover:bg-idle'}`}>{m.name}<span className="text-xs text-muted">{t.models.kinds[m.item ? 'item' : 'block']}</span></button></li>
              )) : <li className="p-2 text-muted">{f.none}</li>}
            </ul>
          </div>}
        </>}
        {error && <ErrorMessage message={error} />}
      </div>
    </Dialog>
  )
}
