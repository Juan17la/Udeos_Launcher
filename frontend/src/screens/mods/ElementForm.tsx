import { useState } from 'react'
import Button from '../../components/atoms/Button'
import { Checkbox, Input } from '../../components/atoms/Field'
import { Brush, Code, Cube, ImageIcon, Lock, Pencil, Plus, Tiles, Trash } from '../../components/atoms/icons'
import Dialog from '../../components/molecules/Dialog'
import SegmentedControl from '../../components/molecules/SegmentedControl'
import { useApp } from '../../state'
import { fmt } from '../../i18n/format'
import type { Dict } from '../../i18n/en'
import { usersOfGui } from '../../utils/events'
import { putInGround } from '../../utils/ore'
import { SHAPE_KINDS, type ShapeKind } from '../../utils/shapes'
import type { MadeGui, MadeModel, ModElement, ModOre, ModProblem, ModSpot } from '../../api/types'
import Fold from '../development/Fold'
import GameTextureDialog from '../models/GameTextureDialog'
import ModelForm from '../models/ModelForm'
import ModelPreview from '../models/ModelPreview'
import GuiPreview from '../guis/GuiPreview'
import { fileName } from './Code'
import Events, { Links, type EventTools } from './Events'
import { Amount, Choice, FIELDS, Group, Slot } from './fields'
import GearFields from './GearFields'
import MobFields from './MobFields'
import { ElementIcon, Field, ItemDialog, nameIn, type Art, nameOf } from './parts'

/** What something new still has to be given: not a mistake until the player tries to build without it. */
export const FIRST: ModProblem['code'][] = ['model', 'picture', 'gui', 'ingredients', 'result']

/** Languages a name can be given in besides English, which the game falls back to. */
const LANGUAGES = [['es_es', 'Español (España)'], ['es_mx', 'Español (México)'], ['pt_br', 'Português (Brasil)'], ['fr_fr', 'Français'], ['de_de', 'Deutsch'], ['it_it', 'Italiano']]

type Props = { /** Makes these shapes from the block, and their recipes. */ onShapes: (kinds: ShapeKind[], recipes: boolean) => Promise<void>; /** Files the launcher no longer writes for it, because they were changed by hand. */ locked: ModSpot[]; onRestore: (at: ModSpot) => void; events: EventTools; guiLibrary: MadeGui[]; onNewGui: () => void; onEditGui: (id: string) => void; element: ModElement; art: Art; problems: ModProblem[]; library: MadeModel[]; onChange: (e: ModElement) => void; onDelete: () => void; /** Paint its picture, or how it looks when worn. */ onPaint: (worn?: boolean) => void; onImage: () => void; onEditModel: (id: string) => void }

/** Everything about one block, item or recipe. */
export default function ElementForm(p: Props) {
  const { t } = useApp()
  const m = t.mods, { element: e, onChange } = p
  const set = (patch: Partial<ModElement>) => onChange({ ...e, ...patch })
  return (
    <div className="flex flex-col gap-5">
      {p.locked.map((f) => <div key={f.file} role="status" className="flex items-center gap-3 px-4 py-3 bg-panel-2 edged [--edge:var(--color-gold)]"><Lock size={16} /><span className="flex-1 min-w-0 text-[13px]"><b>{m.code.lockedTag}.</b> {fmt(m.code.lockedText, { file: fileName(f.file) })}</span><Button size="sm" variant="idle" onClick={() => p.events.onOpenCode(f)}><Code size={14} />{m.code.open}</Button><Button size="sm" variant="danger" onClick={() => p.onRestore(f)}>{m.code.restore}</Button></div>)}
      <div className="flex items-end gap-4">
        <div className="w-80 min-w-32"><Field label={e.kind === 'recipe' ? m.element.recipeName : m.element.name}><Input disabled={p.locked.length > 0} maxLength={64} value={e.names.en_us ?? ''} onChange={(x) => set({ names: { ...e.names, en_us: x.target.value } })} /></Field></div>
        <span className="tag bg-tag-gray font-mono mb-2" title={m.element.id}>{p.art.modId}:{e.id}</span>
        <span className="flex-1" />
        <Button variant="danger" className="mb-0" onClick={p.onDelete}><Trash size={13} />{m.element.remove}</Button>
      </div>
      {p.problems.length > 0 && <ul role="status" className="m-0 px-4 py-3 list-none flex flex-col gap-1 edged [--edge:var(--color-error)] text-[13px] text-error-soft">{p.problems.map((x, i) => <li key={i}>{fmt(m.problems[x.code], { detail: x.detail })}</li>)}</ul>}
      <fieldset disabled={p.locked.length > 0} className="m-0 p-0 border-0 min-w-0 flex flex-col gap-5">{e.kind === 'recipe' ? <RecipeForm {...p} /> : e.kind === 'gui' ? <GuiFields {...p} /> : <>
        {e.shape ? <ShapeLook {...p} /> : <Look {...p} />}
        {e.kind === 'block' ? <BlockFields {...p} /> : e.kind === 'mob' ? <MobFields {...p} /> : <ItemFields {...p} />}
        <section className="flex flex-col gap-3 pt-4 shadow-[inset_0_2px_0_var(--color-line)]"><div><Checkbox label={<b>{m.events.interactable}</b>} checked={e.interactable} onChange={(x) => set({ interactable: x.target.checked })} /><p className="m-0 mt-1 pl-9 text-xs text-muted">{m.events.interactableHint[e.kind]}</p></div><Events off={!e.interactable} element={e} art={p.art} tools={p.events} onChange={(events) => set({ events })} /></section>
        <Fold name="modLanguages" closed title={m.element.languages}>
          <div className="grid gap-4 grid-cols-[repeat(auto-fill,minmax(200px,1fr))]">{LANGUAGES.map(([code, label]) => <Field key={code} label={label}><Input maxLength={64} value={e.names[code] ?? ''} onChange={(x) => set({ names: { ...e.names, [code]: x.target.value } })} /></Field>)}</div>
        </Fold>
      </>}</fieldset>
    </div>
  )
}

/** A GUI from the library: how it looks, what its bars show, and what its buttons and slots do. */
function GuiFields({ element: e, art, guiLibrary, events, onChange, onNewGui, onEditGui }: Props) {
  const { t } = useApp()
  const m = t.mods, gui = art.guis.get(e.gui), [choosing, setChoosing] = useState(false)
  return <>
    <section className="flex items-center gap-5" aria-label={m.look}>
      <span className="flex-none w-52">{gui ? <GuiPreview gui={gui} /> : <span className="well w-full aspect-[4/3] flex items-center justify-center text-muted"><Tiles size={32} /></span>}</span>
      <div className="flex flex-col items-start gap-3">
        <div className="flex flex-wrap gap-3"><Button size="sm" variant={e.gui ? 'secondary' : 'primary'} onClick={() => (guiLibrary.length ? setChoosing(true) : onNewGui())}><Tiles size={14} />{!guiLibrary.length ? t.guis.new : e.gui ? m.changeGui : m.chooseGui}</Button>{gui && guiLibrary.some((g) => g.id === e.gui) && <Button size="sm" variant="idle" onClick={() => onEditGui(e.gui)}><Pencil size={13} />{m.editGui}</Button>}</div>
        <span className="text-xs text-muted">{gui && <b className="text-text">{gui.name}. </b>}{e.gui ? m.guiHint : m.begin.gui}</span>
      </div>
    </section>
    {gui && <><Events element={e} art={art} tools={events} onChange={(list) => onChange({ ...e, events: list })} /><Links element={e} art={art} numbers={events.numbers} onChange={(links) => onChange({ ...e, links })} /></>}
    {choosing && <Dialog title={m.chooseGui} width={640} onClose={() => setChoosing(false)} actions={<><Button variant="idle" onClick={() => setChoosing(false)}>{t.common.cancel}</Button><Button variant="secondary" onClick={() => { setChoosing(false); onNewGui() }}><Plus />{t.guis.new}</Button></>}>
      <ul className="m-0 p-1.5 max-h-80 overflow-y-auto list-none grid gap-3 grid-cols-[repeat(auto-fill,minmax(160px,1fr))]">{guiLibrary.map((g) => <li key={g.id}><button type="button" aria-pressed={g.id === e.gui} onClick={() => { setChoosing(false); onChange({ ...e, gui: g.id }) }} className={`flex flex-col gap-2 w-full p-2 edged cursor-pointer text-left ${g.id === e.gui ? 'selected' : 'bg-panel-2 hover:[--edge:var(--color-primary)]'}`}><GuiPreview gui={g} /><span className="truncate text-[13px] font-semibold">{g.name}</span></button></li>)}</ul>
    </Dialog>}
  </>
}

/** Stairs and the like: their shape, and the block they are made of. */
function ShapeLook({ element: e, art, onChange }: Props) {
  const { t } = useApp()
  const m = t.mods, w = m.shapes, blocks = art.elements.filter((o) => o.kind === 'block' && !o.shape)
  return (
    <section className="flex items-center gap-5" aria-label={m.look}>
      <span className="flex-none well w-28 h-28 flex items-center justify-center"><ElementIcon element={e} art={art} size={100} /></span>
      <div className={`flex-1 ${FIELDS}`}>
        <Choice label={w.shape} hint={w.shapeHint} words={w.names} value={e.shape} onChange={(shape) => onChange({ ...e, shape })} />
        <Choice label={w.of} hint={w.ofHint} words={Object.fromEntries([...(blocks.some((o) => o.id === e.of) ? [] : [[e.of, '']]), ...blocks.map((o) => [o.id, nameOf(o)])])} value={e.of} onChange={(of) => onChange({ ...e, of })} />
      </div>
    </section>
  )
}

/** Makes stairs, slabs and the like from a block, those it does not have yet; or says why it cannot. */
function MakeShapes({ element: e, art, onShapes, large }: Props & { large: boolean }) {
  const { t } = useApp()
  const w = t.mods.shapes, has = new Set(art.elements.filter((o) => o.of === e.id).map((o) => o.shape))
  const [picked, setPicked] = useState<ShapeKind[]>([]), [recipes, setRecipes] = useState(true), [busy, setBusy] = useState(false)
  const make = async () => { setBusy(true); await onShapes(picked, recipes); setPicked([]); setBusy(false) }
  return <Fold name="modShapes" closed title={w.title} note={has.size ? fmt(w.count, { n: has.size }) : undefined}>
    {!e.model || large ? <p className="m-0 text-xs text-muted">{large ? w.large : w.noModel}</p> : <div className="flex flex-col gap-4">
      <p className="m-0 text-xs text-muted">{w.hint}</p>
      <ul className="m-0 p-0 list-none grid gap-3 grid-cols-[repeat(auto-fill,minmax(150px,1fr))]">{SHAPE_KINDS.map((k) => <li key={k} className="flex items-center gap-2.5">
        <ElementIcon element={{ ...e, shape: k, of: e.id }} art={art} size={32} />
        {has.has(k) ? <span className="text-[13px] text-muted">{w.names[k]}<span className="block text-xs">{w.made}</span></span> : <Checkbox className="text-[13px]!" label={w.names[k]} checked={picked.includes(k)} onChange={() => setPicked(picked.includes(k) ? picked.filter((x) => x !== k) : [...picked, k])} />}
      </li>)}</ul>
      {has.size < SHAPE_KINDS.length && <div className="flex flex-wrap items-center gap-5"><Button size="sm" variant="secondary" disabled={!picked.length} loading={busy} onClick={make}><Plus />{fmt(w.make, { n: picked.length || '' })}</Button><Checkbox label={w.recipes} checked={recipes} onChange={(x) => setRecipes(x.target.checked)} /></div>}
    </div>}
  </Fold>
}

/** The model, or an item's flat picture. */
function Look({ element: e, art, library, onChange, onPaint, onImage, onEditModel }: Props) {
  const { t } = useApp()
  const m = t.mods, model = art.models.get(e.model)
  const [choosing, setChoosing] = useState<'model' | 'new' | 'texture' | null>(null)
  const [flat, setFlat] = useState(e.kind === 'item' && !e.model)
  const mine = library.filter((x) => (e.kind === 'item' ? x.baked.kind !== 'mob' : x.baked.kind === e.kind))
  const bare = e.picture === 'own' ? !art.pictures.has(e.id) : !e.picture // opening the painter alone gives it no picture
  const take = (id: string) => { setChoosing(null); onChange({ ...e, model: id, picture: '' }) }
  return (
    <section className="flex flex-col gap-3" aria-label={m.look}>
      <div className="flex items-center gap-5">
        <span className="flex-none well w-28 h-28 flex items-center justify-center"><ElementIcon element={e} art={art} size={flat ? 64 : 100} /></span>
        <div className="flex flex-col items-start gap-3">
          {e.kind === 'item' && <SegmentedControl aria-label={m.look} value={flat ? 'flat' : 'model'} onChange={(v) => { setFlat(v === 'flat'); if (v === 'flat' && e.model) onChange({ ...e, model: '' }) }} options={(['flat', 'model'] as const).map((v) => ({ value: v, label: m.picture[v] }))} />}
          {flat ? <><div className="flex flex-wrap gap-3">
            <Button size="sm" variant={bare ? 'primary' : 'secondary'} onClick={() => onPaint()}><Brush size={14} />{m.picture.paint}</Button>
            <Button size="sm" variant="idle" onClick={onImage}><ImageIcon size={14} />{m.picture.image}</Button>
            <Button size="sm" variant="idle" onClick={() => setChoosing('texture')}><Tiles size={14} />{m.picture.game}</Button>
          </div>{bare && <span className="text-xs text-muted">{m.begin.picture}</span>}</> : <>
            <div className="flex flex-wrap gap-3">
              <Button size="sm" variant={e.model ? 'secondary' : 'primary'} onClick={() => setChoosing(mine.length ? 'model' : 'new')}><Cube size={14} />{!mine.length ? m.newModel : e.model ? m.changeModel : m.chooseModel}</Button>
              {model && library.some((x) => x.id === e.model) && <Button size="sm" variant="idle" onClick={() => onEditModel(e.model)}><Pencil size={13} />{m.editModel}</Button>}
            </div>
            <span className="text-xs text-muted">{model ? <b className="text-text">{model.name}. </b> : null}{e.model ? m.modelsHint : m.begin.model}</span>
          </>}
        </div>
      </div>
      {choosing === 'model' && <Dialog title={m.modelTitle} width={640} onClose={() => setChoosing(null)} actions={<><Button variant="idle" onClick={() => setChoosing(null)}>{t.common.cancel}</Button><Button variant="secondary" onClick={() => setChoosing('new')}><Plus />{m.newModel}</Button></>}>
        <ModelPicker models={mine} chosen={e.model} onPick={take} />
      </Dialog>}
      {choosing === 'new' && <ModelForm called={nameOf(e)} only={e.kind === 'mob' ? 'mob' : e.kind === 'block' ? 'block' : 'item'} onClose={() => setChoosing(null)} onDone={(id) => { take(id); onEditModel(id) }} />}
      {choosing === 'texture' && <GameTextureDialog onClose={() => setChoosing(null)} onPick={(picture) => { setChoosing(null); onChange({ ...e, picture, model: '' }) }} />}
    </section>
  )
}

function ModelPicker({ models, chosen, onPick }: { models: MadeModel[]; chosen: string; onPick: (id: string) => void }) {
  const { t } = useApp()
  const [text, setText] = useState(''), words = text.trim().toLowerCase(), shown = models.filter((x) => x.name.toLowerCase().includes(words))
  return (
    <div className="flex flex-col gap-3">
      <Input autoFocus aria-label={t.models.search} placeholder={t.models.search} value={text} onChange={(e) => setText(e.target.value)} />
      <ul className="m-0 p-1.5 h-80 overflow-y-auto list-none grid gap-3 content-start grid-cols-[repeat(auto-fill,minmax(140px,1fr))]">
        {shown.map((x) => <li key={x.id}><button type="button" aria-pressed={x.id === chosen} onClick={() => onPick(x.id)} className={`flex flex-col gap-2 w-full p-2 edged cursor-pointer text-left ${x.id === chosen ? 'selected' : 'bg-panel-2 hover:[--edge:var(--color-primary)]'}`}><ModelPreview model={x} size={240} /><span className="truncate text-[13px] font-semibold">{x.name}</span></button></li>)}
        {!shown.length && <li className="text-muted">{t.models.none}</li>}
      </ul>
    </div>
  )
}

/** Ways to point that a block larger than one space cannot have. */
const UPRIGHT = ['side', 'pillar', 'playerAll', 'awayAll']

function BlockFields(p: Props) {
  const { element: e, art, onChange } = p
  const { t } = useApp()
  const m = t.mods, f = m.fields, set = (patch: Partial<ModElement>) => onChange({ ...e, ...patch })
  const [picking, setPicking] = useState(false)
  const ore = e.ore ?? { where: '' }, dig = (patch: Partial<ModOre>) => set({ ore: { ...ore, ...patch } }), placed = m.ore.places[ore.where as keyof typeof m.ore.places]
  const large = (art.models.get(e.model)?.baked.parts?.length ?? 0) > 1
  return <>
    <div className={FIELDS}>
      {!e.shape && <Choice label={f.facing} hint={m.facingHints[e.facing as keyof typeof m.facingHints]} words={Object.fromEntries(Object.entries(m.facings).filter(([v]) => !large || v === e.facing || !UPRIGHT.includes(v)))} value={e.facing} onChange={(facing) => set({ facing })} />}
      {e.hardness >= 0 ? <Amount label={f.hardness} hint={f.hardnessHint} value={e.hardness} min={0} max={1000} onChange={(hardness) => set({ hardness })} /> : <Field label={f.hardness}><Checkbox label={f.unbreakable} checked onChange={() => set({ hardness: 1.5 })} /></Field>}
      <Choice label={f.sound} hint={f.soundHint} words={m.sounds} value={e.sound} onChange={(sound) => set({ sound })} />
      <Choice label={f.tool} hint={f.toolHint} words={m.tools} value={e.tool} onChange={(tool) => set({ tool })} />
      {e.tool && <Choice label={f.level} hint={f.levelHint} words={m.levels} value={e.level} onChange={(level) => set({ level, ...(level && !e.level && { needsTool: true }) })} />}
      {e.tool && <div className="flex items-center"><Checkbox label={f.needsTool} checked={e.needsTool} onChange={(x) => set({ needsTool: x.target.checked })} /></div>}
      <Choice label={f.drop} hint={f.dropHint} words={m.drops} value={e.drop.what} onChange={(what) => set({ drop: { ...e.drop, what: what as ModElement['drop']['what'] } })} />
      {e.drop.what === 'item' && <div className="flex items-end gap-2.5">
        <Slot item={e.drop.item} art={art} label={m.drops.item} onClick={() => setPicking(true)} />
        <Amount label={f.min} value={e.drop.min} min={0} max={64} whole onChange={(min) => set({ drop: { ...e.drop, min, max: Math.max(1, min, e.drop.max) } })} />
        <Amount label={f.max} value={e.drop.max} min={1} max={64} whole onChange={(max) => set({ drop: { ...e.drop, max, min: Math.min(max, e.drop.min) } })} />
      </div>}
      {e.drop.what === 'item' && <div className="flex flex-col justify-center items-start gap-2">
        <Checkbox label={f.fortune} checked={!!e.drop.fortune} onChange={(x) => set({ drop: { ...e.drop, fortune: x.target.checked } })} />
        <Checkbox label={f.silk} checked={!!e.drop.silk} onChange={(x) => set({ drop: { ...e.drop, silk: x.target.checked } })} />
      </div>}
      {e.drop.what !== 'self' && <Group label={f.dropXp} hint={f.dropXpHint}><span className="flex items-center gap-2.5 text-[13px] text-muted"><Amount bare label={f.min} value={e.drop.xpMin ?? 0} min={0} max={1000} whole onChange={(xpMin) => set({ drop: { ...e.drop, xpMin, xpMax: Math.max(xpMin, e.drop.xpMax ?? 0) } })} />{f.max}<Amount bare label={f.max} value={e.drop.xpMax ?? 0} min={0} max={1000} whole onChange={(xpMax) => set({ drop: { ...e.drop, xpMax, xpMin: Math.min(xpMax, e.drop.xpMin ?? 0) } })} /></span></Group>}
      <Choice label={f.tab} hint={f.tabHint} words={m.tabs} value={e.tab} onChange={(tab) => set({ tab })} />
    </div>
    {!e.shape && <MakeShapes {...p} large={large} />}
    {!e.shape && <Fold name="modOre" closed title={m.ore.title} note={placed}>
      <div className={FIELDS}>
        <Choice label={m.ore.where} hint={m.ore.whereHint} words={m.ore.places} value={ore.where} onChange={(where) => set(putInGround(e, where))} />
        {ore.where && <>
          <Amount label={m.ore.veins} hint={m.ore.veinsHint} value={ore.veins} min={1} max={100} whole onChange={(veins) => dig({ veins })} />
          <Amount label={m.ore.size} hint={m.ore.sizeHint} value={ore.size} min={3} max={64} whole onChange={(size) => dig({ size })} />
          <Group label={m.ore.heights} hint={m.ore.heightsHint}><span className="flex items-center gap-2.5 text-[13px] text-muted"><Amount bare label={f.min} value={ore.low} min={-64} max={320} whole onChange={(low) => dig({ low, high: Math.max(low, ore.high) })} />{f.max}<Amount bare label={f.max} value={ore.high} min={-64} max={320} whole onChange={(high) => dig({ high, low: Math.min(high, ore.low) })} /></span></Group>
        </>}
      </div>
    </Fold>}
    <Fold name="modMore" closed title={f.more}>
      <div className={FIELDS}>
        <Amount label={f.light} hint={f.lightHint} value={e.light} min={0} max={15} whole onChange={(light) => set({ light })} />
        <Amount label={f.blast} hint={f.blastHint} value={e.blast} min={0} max={3600000} onChange={(blast) => set({ blast })} />
        <div className="flex flex-col items-start gap-3">
          <Checkbox label={f.unbreakable} checked={e.hardness < 0} onChange={(x) => set({ hardness: x.target.checked ? -1 : 1.5 })} />
          {!e.shape && <Checkbox label={f.slippery} checked={!!e.slippery} onChange={(x) => set({ slippery: x.target.checked })} />}
          {!e.shape && (!large || e.falls) && <Checkbox label={f.falls} checked={!!e.falls} onChange={(x) => set({ falls: x.target.checked })} />}
        </div>
        {!e.shape && (!large || e.water) && <div><Checkbox label={f.water} checked={!!e.water} onChange={(x) => set({ water: x.target.checked })} /><p className="m-0 mt-1 pl-9 text-xs text-muted">{f.waterHint}</p></div>}
      </div>
    </Fold>
    {picking && <ItemDialog art={art} empty={false} onClose={() => setPicking(false)} onPick={(item) => { setPicking(false); set({ drop: { ...e.drop, item } }) }} />}
  </>
}

function ItemFields({ element: e, art, onChange, onPaint }: Props) {
  const { t } = useApp()
  const m = t.mods, f = m.fields, set = (patch: Partial<ModElement>) => onChange({ ...e, ...patch })
  return <>
    <GearFields element={e} art={art} onChange={onChange} onPaint={() => onPaint(true)} />
    <div className={FIELDS}>
      {e.gear.what ? <Amount label={f.durability} hint={m.gear.wearHint} value={e.durability} min={1} max={100000} whole onChange={(durability) => set({ durability })} /> : <Amount label={f.stack} hint={f.stackHint} value={e.stack} min={1} max={99} whole onChange={(stack) => set({ stack })} />}
      <Choice label={f.rarity} hint={f.rarityHint} words={m.rarities} value={e.rarity} onChange={(rarity) => set({ rarity })} />
      <Choice label={f.tab} hint={f.tabHint} words={m.tabs} value={e.tab} onChange={(tab) => set({ tab })} />
    </div>
    <Fold name="modMore" closed title={f.more}>
      <div className={FIELDS}>
        <Amount label={f.food} hint={f.foodHint} value={e.food} min={0} max={20} whole onChange={(food) => set({ food })} />
        {e.food > 0 && <Amount label={f.saturation} hint={f.saturationHint} value={e.saturation} min={0} max={10} onChange={(saturation) => set({ saturation })} />}
        {e.food > 0 && <div className="flex items-center"><Checkbox label={f.alwaysEat} checked={e.alwaysEat} onChange={(x) => set({ alwaysEat: x.target.checked })} /></div>}
        <Amount label={f.fuel} hint={f.fuelHint} value={e.fuel} min={0} max={100000} whole onChange={(fuel) => set({ fuel })} />
        {!e.gear.what && <Amount label={f.durability} hint={f.durabilityHint} value={e.durability} min={0} max={100000} whole onChange={(durability) => set({ durability, ...(durability > 0 ? { stack: 1 } : {}) })} />}
      </div>
    </Fold>
  </>
}

function RecipeForm({ element: e, art, onChange }: Props) {
  const { t } = useApp()
  const m = t.mods.recipe, r = e.recipe, set = (patch: Partial<ModElement['recipe']>) => onChange({ ...e, recipe: { ...r, ...patch } })
  const [picking, setPicking] = useState<number | 'result' | null>(null)
  const put = (at: number | 'result', item: string) => (at === 'result' ? set({ result: item }) : set({ grid: r.grid.map((g, i) => (i === at ? item : g)) }))
  const crafting = r.type === 'shaped' || r.type === 'shapeless'
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col items-start gap-2"><SegmentedControl aria-label={t.mods.kinds.recipe} value={r.type} onChange={(type) => set({ type })} options={(['shaped', 'shapeless', 'smelting', 'stonecutting'] as const).map((v) => ({ value: v, label: m.types[v] }))} /><span className="text-xs text-muted">{m.typesHint[r.type]}</span></div>
      <div className="flex flex-wrap items-center gap-8">
        <div className={`grid gap-2 ${crafting ? 'grid-cols-3' : ''}`}>{(crafting ? r.grid : r.grid.slice(0, 1)).map((g, i) => <Slot key={i} item={g} art={art} label={fmt(m.slot, { n: i + 1 })} onClick={() => setPicking(i)} onClear={() => put(i, '')} />)}</div>
        <span aria-hidden className="text-3xl text-muted">→</span>
        <div className="flex items-end gap-4">
          <div className="flex flex-col gap-1.5"><span className="text-xs font-medium text-muted">{m.makes}</span><Slot item={r.result} art={art} label={m.makes} onClick={() => setPicking('result')} onClear={() => put('result', '')} /></div>
          <span className="w-24"><Amount label={m.count} value={r.count} min={1} max={99} whole onChange={(count) => set({ count })} /></span>
          {r.type === 'smelting' && <><span className="w-24"><Amount label={m.seconds} value={r.seconds} min={1} max={3600} whole onChange={(seconds) => set({ seconds })} /></span><span className="w-24"><Amount label={m.xp} value={r.xp} min={0} max={1000} onChange={(xp) => set({ xp })} /></span></>}
        </div>
      </div>
      {r.type === 'smelting' && <Group label={m.also}><span className="flex flex-wrap gap-6">{Object.entries(m.cookers).map(([c, name]) => <Checkbox key={c} label={name} checked={!!r.also?.includes(c)} onChange={(x) => set({ also: x.target.checked ? [...r.also ?? [], c] : r.also!.filter((o) => o !== c) })} />)}</span></Group>}
      <p className="m-0 text-xs text-muted">{m.clear}</p>
      {picking !== null && <ItemDialog art={art} groups={picking !== 'result'} empty={picking !== 'result'} onClose={() => setPicking(null)} onPick={(item) => { put(picking, item); setPicking(null) }} />}
    </div>
  )
}

/** Everything that would be left without this element: recipes, drops and events. */
export const usersOf = (id: string, modId: string, all: ModElement[], t: Dict) => [...new Set([...usersOfGui(id, all), ...all.filter((o) => o.id !== id && (!!o.of && o.of === id || [...(o.kind === 'recipe' ? [...o.recipe.grid, o.recipe.result] : o.kind === 'mob' ? [o.mob.follow, ...(o.mob.drops ?? []).map((d) => d.item)] : [o.drop.what === 'item' ? o.drop.item : '', o.gear.repair]), ...(o.events ?? []).flatMap((v) => [...v.if, ...v.do].flatMap((s) => [s.item, s.block]))].includes(`${modId}:${id}`)))])].map((e) => nameIn(e, t))
