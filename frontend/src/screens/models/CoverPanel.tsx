import Button from '../../components/atoms/Button'
import { Label } from '../../components/atoms/Field'
import SegmentedControl from '../../components/molecules/SegmentedControl'
import { useApp } from '../../state'
import { fmt } from '../../i18n/format'
import { membersOf, SIDES, type Model, type Picked, type Side } from '../../utils/model'
import { Tree } from './BuildPanel'

/** The texture in hand while painting: how it goes on a side, and all sides at once. */
export default function CoverPanel({ texture, stretched, onStretched, onAll, onOther, onDone }: { texture: { name: string; url: string }; stretched: boolean; onStretched: (on: boolean) => void; onAll: () => void; onOther: () => void; onDone: () => void }) {
  const { t } = useApp()
  const e = t.models.editor.texture
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <img src={texture.url} alt="" className="flex-none w-14 h-14 object-cover object-top edged [image-rendering:pixelated]" />
        <div className="min-w-0"><h4 className="m-0 truncate text-[15px]!" title={texture.name}>{texture.name}</h4><p className="m-0 mt-1 text-xs text-muted">{e.how}</p></div>
      </div>
      <Size stretched={stretched} onStretched={onStretched} />
      <Button variant="secondary" block onClick={onAll}>{e.all}</Button>
      <div className="grid grid-cols-2 gap-2.5"><Button size="sm" variant="idle" onClick={onOther}>{t.models.editor.change}</Button><Button size="sm" variant="idle" onClick={onDone}>{e.done}</Button></div>
    </div>
  )
}

/** Cubes picked while painting, and a texture for them: on every side, or only on some. */
export function CubesPanel({ model, picked, onPick, onChange, sides, onSides, texture, stretched, onStretched, onFill, onFind }: { model: Model; picked: Picked; onPick: (p: Picked) => void; onChange: (m: Model) => boolean; /** None: every side that shows. */ sides: Side[]; onSides: (s: Side[]) => void; /** The last one used. */ texture: { name: string; url: string } | null; stretched: boolean; onStretched: (on: boolean) => void; onFill: () => void; onFind: () => void }) {
  const { t } = useApp()
  const e = t.models.editor, c = e.fillCubes, n = membersOf(model, picked).length
  const side = (key: string, label: string, on: boolean, run: () => void) => <Button key={key} size="sm" variant="idle" className={`px-1! text-xs! min-w-0! ${on ? 'selected' : ''}`} aria-pressed={on} onClick={run}>{label}</Button>
  return (
    <div className="flex flex-col gap-4">
      <div><h4 className="mb-1 text-[15px]!">{n === 0 ? c.title : n === 1 ? c.one : fmt(e.several, { n })}</h4><p className="m-0 text-xs text-muted">{c.how}</p></div>
      <Tree model={model} picked={picked} onPick={onPick} onChange={onChange} />
      <div>
        <Label>{e.sides}</Label>
        <div className="grid grid-cols-4 gap-2" role="group" aria-label={e.sides}>
          {side('all', e.allSides, !sides.length, () => onSides([]))}
          {SIDES.map((s) => side(s, e.side[s], sides.includes(s), () => onSides(sides.includes(s) ? sides.filter((x) => x !== s) : [...sides, s])))}
        </div>
      </div>
      <Size stretched={stretched} onStretched={onStretched} />
      <Button variant="primary" block disabled={!n} onClick={onFind}>{c.fill}</Button>
      {texture && <Button variant="secondary" block disabled={!n} title={texture.name} onClick={onFill}><img src={texture.url} alt="" className="flex-none w-5 h-5 object-cover object-top [image-rendering:pixelated]" /><span className="truncate">{fmt(c.again, { name: texture.name })}</span></Button>}
    </div>
  )
}

function Size({ stretched, onStretched }: { stretched: boolean; onStretched: (on: boolean) => void }) {
  const { t } = useApp()
  const e = t.models.editor.texture
  return (
    <div>
      <Label>{e.size}</Label>
      <SegmentedControl aria-label={e.size} value={stretched ? 'stretch' : 'real'} onChange={(v) => onStretched(v === 'stretch')} options={[{ value: 'real', label: e.real }, { value: 'stretch', label: e.stretch }]} />
      <p className="m-0 mt-1.5 text-xs text-muted">{stretched ? e.stretchHint : e.realHint}</p>
    </div>
  )
}
