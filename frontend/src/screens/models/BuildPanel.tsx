import { useEffect, useState, type ReactNode } from 'react'
import Button from '../../components/atoms/Button'
import { Checkbox, Label, Select } from '../../components/atoms/Field'
import { Cube as CubeIcon, Eye, EyeOff, Folder, Lock, Unlock } from '../../components/atoms/icons'
import { useApp } from '../../state'
import { fmt } from '../../i18n/format'
import { pretty } from '../../utils/format'
import { isLocked, MAX_SPACES, membersOf, move, pickMore, setGroupPivot, setTurn, SIDES, stretch, withCube, withGroup, withPivot, type Cube, type Face, type Group, type Model, type Picked, type Side, type Vec } from '../../utils/model'
import Fold from '../development/Fold'

/** Everything about the model that is not done by dragging: the list of cubes, the picked one's numbers and sides, and the model's own size. */
export default function BuildPanel({ model, picked, onPick, onChange, onGame }: { model: Model; picked: Picked; onPick: (p: Picked) => void; onChange: (m: Model) => boolean; /** Asks for one of the game's textures for these sides. */ onGame: (id: number, sides: readonly Side[]) => void }) {
  const { t } = useApp()
  const e = t.models.editor
  const members = membersOf(model, picked), group = model.groups.find((g) => g.id === picked.group), cube = !group && members.length === 1 ? members[0] : null, locked = isLocked(model, picked)
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between"><h4 className="m-0 text-[15px]!">{e.cubes}</h4><span className="text-xs text-muted">{model.cubes.length}</span></div>
      <Tree model={model} picked={picked} onPick={onPick} onChange={onChange} />
      {locked ? <p className="m-0 text-xs text-muted">{e.locked}</p>
        : group ? <><Numbers rows={[
          [e.turn, group.turn, (v) => onChange(setTurn(model, picked, v))],
          [e.pivot, group.pivot, (v) => onChange(setGroupPivot(model, group.id, v)), e.pivotHint],
        ]} />{model.kind === 'mob' && <Checkbox className="text-[13px]!" label={e.look} title={e.lookHint} checked={!!group.look} onChange={(ev) => onChange(withGroup(model, group.id, { look: ev.target.checked || undefined }))} />}</>
        : cube ? <>
          <Numbers rows={[
            [e.position, cube.from, (v) => onChange(move(model, picked, v.map((n, i) => n - cube.from[i]) as Vec))],
            [e.size, cube.to.map((n, i) => n - cube.from[i]) as Vec, (v) => onChange(v.reduce((m, n, i) => { const c = m.cubes.find((x) => x.id === cube.id)!; return stretch(m, cube.id, i, 'to', Math.max(0, n) - (c.to[i] - c.from[i])) }, model))],
            [e.turn, cube.turn, (v) => onChange(setTurn(model, picked, v))],
            [e.pivot, cube.pivot, (v) => onChange(withCube(model, cube.id, (c) => withPivot(c, v))), e.pivotHint],
          ]} />
          <Sides key={cube.id} cube={cube} mob={model.kind === 'mob'} onChange={(f) => onChange(withCube(model, cube.id, f))} onGame={(s) => onGame(cube.id, s)} />
        </> : model.cubes.length > 0 && <p className="m-0 text-xs text-muted">{members.length ? fmt(e.several, { n: members.length }) : e.pick}</p>}
      {model.kind === 'block' && <Fold name="model" title={e.model}>
        <div className="flex flex-col gap-3">
          <div>
            <Label>{e.spaces}</Label>
            <div className="grid grid-cols-3 gap-2.5">{model.size.map((n, i) => <Num key={i} label={`${e.spaces} ${'XYZ'[i]}`} value={n} min={1} max={MAX_SPACES} whole onChange={(v) => onChange({ ...model, size: model.size.map((x, k) => (k === i ? v : x)) as Vec })} />)}</div>
            <p className="m-0 mt-1.5 text-xs text-muted">{e.spacesHint}</p>
          </div>
          <div><Label htmlFor="model-solid">{e.solid}</Label><Select id="model-solid" value={model.solid} onChange={(ev) => onChange({ ...model, solid: ev.target.value as Model['solid'] })}>{(['cubes', 'full', 'none'] as const).map((s) => <option key={s} value={s}>{e.solids[s]}</option>)}</Select></div>
        </div>
      </Fold>}
    </div>
  )
}

/** Groups with their cubes, then the loose ones. */
export function Tree({ model, picked, onPick, onChange }: { model: Model; picked: Picked; onPick: (p: Picked) => void; onChange: (m: Model) => boolean }) {
  const { t } = useApp()
  const e = t.models.editor
  const [renaming, setRenaming] = useState<number | null>(null)
  if (!model.cubes.length) return <p className="m-0 text-xs text-muted">{e.empty}</p>
  const row = (x: Cube | Group, icon: ReactNode, on: boolean, pick: (more: boolean) => void, patch: (p: Partial<Group>) => void, inside = false) => (
    <li key={x.id} className={`flex items-center gap-0.5 h-8 pr-0.5 ${inside ? 'pl-5' : 'pl-1'} ${on ? 'selected' : 'hover:bg-idle'}`}>
      <span className="flex-none w-5 flex justify-center text-muted">{icon}</span>
      {renaming === x.id
        ? <input autoFocus defaultValue={x.name} maxLength={32} aria-label={e.renameHint} className="flex-1 min-w-0 h-6 px-1.5 bg-well text-[13px] text-text" onFocus={(ev) => ev.target.select()}
            onBlur={(ev) => { setRenaming(null); const n = ev.target.value.trim(); if (n && n !== x.name) patch({ name: n }) }} onKeyDown={(ev) => { if (ev.key === 'Enter') ev.currentTarget.blur(); if (ev.key === 'Escape') setRenaming(null) }} />
        : <button type="button" title={e.renameHint} aria-pressed={on} onClick={(ev) => pick(ev.ctrlKey || ev.metaKey || ev.shiftKey)} onDoubleClick={() => setRenaming(x.id)} className={`flex-1 min-w-0 h-full px-1 truncate text-left text-[13px] bg-transparent cursor-pointer ${x.hidden ? 'text-muted' : ''}`}>{x.name}</button>}
      <Toggle on={!!x.locked} label={x.locked ? e.unlock : e.lock} onClick={() => patch({ locked: !x.locked })}>{x.locked ? <Lock size={13} /> : <Unlock size={13} />}</Toggle>
      <Toggle on={!!x.hidden} label={x.hidden ? e.show : e.hide} onClick={() => patch({ hidden: !x.hidden })}>{x.hidden ? <EyeOff size={13} /> : <Eye size={13} />}</Toggle>
    </li>
  )
  const cube = (c: Cube, inside = false) => {
    const on = picked.group === undefined && picked.cubes.includes(c.id)
    return row(c, <CubeIcon size={13} />, on, (more) => onPick(more ? pickMore(model, picked, [c.id]) : { cubes: [c.id] }), (p) => onChange(withCube(model, c.id, (x) => ({ ...x, ...p }))), inside)
  }
  return (
    <ul className="m-0 p-1 max-h-56 min-h-16 overflow-y-auto list-none well flex-none" aria-label={e.cubes}>
      {model.groups.map((g) => [row(g, <Folder size={13} />, picked.group === g.id, (more) => onPick(more ? pickMore(model, picked, membersOf(model, { cubes: [], group: g.id }).map((c) => c.id)) : { cubes: [], group: g.id }), (p) => onChange(withGroup(model, g.id, p))), ...model.cubes.filter((c) => c.group === g.id).map((c) => cube(c, true))])}
      {model.cubes.filter((c) => c.group === undefined).map((c) => cube(c))}
    </ul>
  )
}
const Toggle = ({ on, label, onClick, children }: { on: boolean; label: string; onClick: () => void; children: ReactNode }) => (
  <button type="button" title={label} aria-label={label} aria-pressed={on} onClick={onClick} className={`flex-none flex items-center justify-center w-6 h-6 bg-transparent cursor-pointer hover:text-text ${on ? 'text-text' : 'text-muted opacity-60'}`}>{children}</button>
)

export function Numbers({ rows }: { rows: [label: string, value: Vec, onChange: (v: Vec) => boolean, hint?: string][] }) {
  return (
    <div className="grid grid-cols-[auto_1fr_1fr_1fr] items-center gap-x-2 gap-y-2.5 text-xs text-muted">
      <span />{['X', 'Y', 'Z'].map((a) => <span key={a} aria-hidden className="pl-1 -mb-1.5">{a}</span>)}
      {rows.map(([label, value, onChange, hint]) => [<span key={label} title={hint} className="pr-1">{label}</span>, ...value.map((n, i) => <Num key={label + i} label={`${label} ${'XYZ'[i]}`} value={n} onChange={(v) => onChange(value.map((x, k) => (k === i ? v : x)) as Vec)} />)])}
    </div>
  )
}

/** A number that is taken when the field is left or Enter is pressed, so typing "-1.5" is not three changes. A refused one goes back. */
export function Num({ label, value, min = -9999, max = 9999, whole, onChange }: { label: string; value: number; min?: number; max?: number; whole?: boolean; onChange: (n: number) => boolean }) {
  const shown = String(Math.round(value * 1000) / 1000), [text, setText] = useState(shown)
  useEffect(() => setText(shown), [shown])
  const take = (from: string) => { const n = Number(from.replace(',', '.')), v = Math.max(min, Math.min(max, whole ? Math.round(n) : n)); if (from.trim() === '' || !Number.isFinite(n) || (v !== value && !onChange(v)) || v === value) setText(shown) }
  return <input aria-label={label} inputMode="decimal" value={text} onChange={(ev) => setText(ev.target.value)} onBlur={() => { if (text !== shown) take(text) }}
    onKeyDown={(ev) => { if (ev.key === 'Enter') take(text); if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') { ev.preventDefault(); take(String(value + (ev.key === 'ArrowUp' ? 1 : -1) * (ev.shiftKey && !whole ? 0.25 : 1))) } }}
    className="well w-full min-w-0 h-7 px-1.5 text-[12.5px] font-mono text-text disabled:opacity-60 disabled:cursor-not-allowed" />
}

/** What each side of a cube shows: the player's paint, one of the game's textures, or nothing. */
function Sides({ cube, mob, onChange, onGame }: { cube: Cube; /** It has only its own paint. */ mob: boolean; onChange: (f: (c: Cube) => Cube) => void; onGame: (sides: readonly Side[]) => void }) {
  const { t } = useApp()
  const e = t.models.editor
  const [side, setSide] = useState<Side | 'all'>('all')
  const sides: readonly Side[] = side === 'all' ? SIDES : [side], faces = sides.map((s) => cube.faces[s] ?? {}), first = faces[0]
  const what = (f: Face) => (f.off ? 'off' : f.tex ? 'game' : 'own'), same = faces.every((f) => what(f) === what(first) && f.tex === first.tex)
  const set = (f: Face) => onChange((c) => ({ ...c, faces: { ...c.faces, ...Object.fromEntries(sides.map((s) => [s, f])) } }))
  const pick = (v: string) => { if (v === 'game') onGame(sides); else set(v === 'off' ? { off: true } : {}) }
  return (
    <Fold name="sides" title={e.sides}>
      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-4 gap-2" role="group" aria-label={e.sides}>
          {(['all', ...SIDES] as const).map((s) => <Button key={s} size="sm" variant="idle" className={`px-1! text-xs! min-w-0! ${side === s ? 'selected' : ''}`} aria-pressed={side === s} onClick={() => setSide(s)}>{s === 'all' ? e.allSides : e.side[s]}</Button>)}
        </div>
        <Select aria-label={e.sideTexture} value={same ? what(first) : ''} onChange={(ev) => pick(ev.target.value)}>
          {!same && <option value="" disabled>…</option>}<option value="own">{e.own}</option>{!mob && <option value="game">{e.game}</option>}<option value="off">{e.off}</option>
        </Select>
        {same && first.tex && !first.off && <div className="flex items-center justify-between gap-2 text-[13px]"><span className="truncate">{pretty(first.tex)}</span><Button size="sm" variant="idle" onClick={() => onGame(sides)}>{e.change}</Button></div>}
        <p className="m-0 text-xs text-muted">{e.offHint}</p>
      </div>
    </Fold>
  )
}
