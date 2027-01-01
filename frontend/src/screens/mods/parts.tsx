import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react'
import { found, gameLocales, search } from '../../utils/words'
import { api, gameTextureURL } from '../../api/bridge'
import Button from '../../components/atoms/Button'
import { Input } from '../../components/atoms/Field'
import { Cube, Package, Search, Tiles } from '../../components/atoms/icons'
import { Spinner } from '../../components/atoms/Loader'
import Dialog from '../../components/molecules/Dialog'
import ErrorMessage from '../../components/molecules/ErrorMessage'
import { useApp } from '../../state'
import { fmt } from '../../i18n/format'
import type { Dict } from '../../i18n/en'
import { messageOf } from '../../utils/errors'
import type { GameItem, MadeGui, MadeModel, ModElement, ModProject } from '../../api/types'
import GuiPreview from '../guis/GuiPreview'
import ModelPreview from '../models/ModelPreview'

/** What the editor knows about the open mod, for drawing its things. */
export type Art = { modId: string; elements: ModElement[]; models: Map<string, MadeModel>; /** Items' own pictures, as data URLs. */ pictures: Map<string, string>; /** By their id in the library. */ guis: Map<string, MadeGui>; items: GameItem[] | null; /** What any of a kind is called. */ groups?: Record<string, string> }

/** A mod and what it draws its things with. */
export type ModArt = { name: string; art: Art }
/** For choosing a mod's things where the mod is not open. */
export async function artOf(p: ModProject): Promise<ModArt> {
  const each = async <T,>(ids: string[], one: (id: string) => Promise<T>) => new Map((await Promise.all([...new Set(ids)].map((x) => one(x).then((v): [string, T][] => [[x, v]], () => [])))).flat())
  const [models, pictures] = await Promise.all([
    each(p.elements.map((e) => e.model).filter(Boolean), (x) => api.ModModel(p.id, x)),
    each(p.elements.filter((e) => e.kind === 'item' && e.picture === 'own').map((e) => e.id), async (x) => `data:image/png;base64,${(await api.GetModPicture(p.id, x)).png}`),
  ])
  return { name: p.name, art: { modId: p.modId, elements: p.elements, models, pictures, guis: new Map(), items: null } }
}

const all = new Map<string, Promise<GameItem[]>>()
/** The game's items, read once for each language of the launcher. */
export function gameItems(): Promise<GameItem[]> {
  const locales = gameLocales(), key = locales.join()
  if (!all.has(key)) all.set(key, api.GameItems(locales).catch((e) => { all.delete(key); throw e }))
  return all.get(key)!
}

export const nameOf = (e: ModElement) => e.names.en_us || e.id
/** The same in a list that has things of every kind: a recipe is often called like what it makes. */
export const nameIn = (e: ModElement, t: Dict) => (e.kind === 'recipe' ? fmt(t.mods.element.recipeOf, { name: nameOf(e) }) : nameOf(e))
/** What a mob's spawn egg is called in the game's files. It is an item like any other, without an element of its own. */
const EGG = '_spawn_egg'
const eggName = (e: ModElement, groups?: Record<string, string>) => fmt(groups?.spawn_egg ?? '{name}', { name: nameOf(e) })
const mobOfEgg = (item: string, art: Art) => art.elements.find((e) => e.kind === 'mob' && item === `${art.modId}:${e.id}${EGG}`)
const pixel = '[image-rendering:pixelated] object-cover object-top'

/** A block or item of the mod, small. */
export function ElementIcon({ element: e, art, size }: { element: ModElement; art: Art; size: number }) {
  const of = e.shape ? art.elements.find((o) => o.id === e.of) : e, model = of?.model && art.models.get(of.model), style = { width: size, height: size }
  if (e.kind === 'recipe') { const r = e.recipe.result; return r ? <ItemIcon item={r} art={art} size={size} /> : <span className="flex-none flex items-center justify-center text-muted" style={style}><Package size={size * 0.7} /></span> }
  const gui = e.gui && art.guis.get(e.gui)
  if (gui) return <span className="flex-none flex" style={style}><GuiPreview gui={gui} className="w-full h-full" /></span>
  if (model) return <span className="flex-none flex" style={style}><ModelPreview model={model} shape={e.shape} size={size * 2} className="w-full h-full" /></span>
  const src = e.kind === 'item' && !e.model && (e.picture === 'own' ? art.pictures.get(e.id) : e.picture && gameTextureURL(e.picture))
  if (src) return <img src={src} alt="" className={`flex-none ${pixel}`} style={style} />
  return <span className="flex-none flex items-center justify-center text-muted" style={style}><Cube size={size * 0.7} /></span>
}

/** Lists of the game's items a recipe can take any of, and the one that stands for each in a picture. internal/modmaker/check.go has the same. */
const GROUPS = { planks: 'oak_planks', logs: 'oak_log', wooden_slabs: 'oak_slab', stone_crafting_materials: 'cobblestone', coals: 'coal', wool: 'white_wool', sand: 'sand', small_flowers: 'poppy', leaves: 'oak_leaves', saplings: 'oak_sapling', dyes: 'red_dye', eggs: 'egg', fishes: 'cod' }
type GroupName = keyof typeof GROUPS
const groupOf = (item: string) => (item.startsWith('#minecraft:') ? item.slice(11) as GroupName : null)

/** Any item by its ID: the mod's or the game's. */
export function ItemIcon({ item, art, size }: { item: string; art: Art; size: number }) {
  const any = groupOf(item)
  if (any) return <span className="relative flex-none flex"><ItemIcon item={`minecraft:${GROUPS[any]}`} art={art} size={size} /><span aria-hidden className="absolute -right-1 -bottom-1 flex p-0.5 bg-panel-2 text-primary-hover"><Tiles size={Math.max(9, size / 3)} /></span></span>
  const own = item.startsWith(art.modId + ':') && (art.elements.find((e) => (e.kind === 'block' || e.kind === 'item') && e.id === item.slice(art.modId.length + 1)) ?? mobOfEgg(item, art))
  if (own) return <ElementIcon element={own} art={art} size={size} />
  const texture = art.items?.find((i) => i.id === item)?.texture
  return texture ? <img src={gameTextureURL(texture)} alt="" className={`flex-none ${pixel}`} style={{ width: size, height: size }} /> : <span className="flex-none flex items-center justify-center text-muted" style={{ width: size, height: size }}><Package size={size * 0.7} /></span>
}
export function itemName(item: string, art: Art): string {
  const any = groupOf(item)
  if (any) return art.groups?.[any] ?? item
  const own = art.elements.find((e) => item === `${art.modId}:${e.id}`), mob = mobOfEgg(item, art)
  return mob ? eggName(mob, art.groups) : own ? nameOf(own) : art.items?.find((i) => i.id === item)?.name ?? item
}

/** As many of the game's items as are shown at once. */
const MOST = 240

/** Chooses one of the mod's or the game's items by picture and name. */
export function ItemDialog({ art, mods, empty, blocks, groups, onPick, onClose }: { art: Art; /** Also any of a kind, for a recipe. */ groups?: boolean; /** In the place of the open mod: all that this is for. */ mods?: ModArt[]; /** Only blocks. */ blocks?: boolean; /** Offers to leave it empty. */ empty: boolean; onPick: (id: string) => void; onClose: () => void }) {
  const { t } = useApp()
  const m = t.mods.items
  const [items, setItems] = useState(art.items)
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { let done = false; gameItems().then(setItems).catch((e) => setError(messageOf(e))).finally(() => { done = true }); return () => { if (!done) api.CancelDownload('models') } }, [])
  const words = text.trim().toLowerCase()
  const mine = (mods ?? [{ name: m.mine, art }]).map((x) => ({ ...x, list: search(x.art.elements.filter((e) => e.kind === 'block' || ((e.kind === 'item' || e.kind === 'mob') && !blocks)).map((e) => (e.kind === 'mob' ? { e, id: e.id + EGG, name: eggName(e, m.groups) } : { e, id: e.id, name: nameOf(e) })), words, (y) => y.name) }))
  const theirs = useMemo(() => search((items ?? []).filter((i) => !blocks || i.block), words, (i) => `${i.name}\n${i.also ?? ''}`), [items, words, blocks])
  const any = groups ? (Object.keys(GROUPS) as GroupName[]).filter((g) => found(m.groups[g], words)) : []
  const cell = (id: string, name: string, icon: ReactNode) => (
    <li key={id}><button type="button" title={name} onClick={() => onPick(id)} className="flex flex-col items-center gap-1.5 w-full h-full p-2 bg-panel-2 edged cursor-pointer hover:[--edge:var(--color-primary)]">{icon}<span className="w-full line-clamp-2 break-words text-center text-[11px] leading-[1.3]">{name}</span></button></li>
  )
  const grid = 'm-0 p-1.5 list-none grid gap-2 grid-cols-[repeat(auto-fill,minmax(84px,1fr))]'
  return (
    <Dialog title={m.title} width={600} onClose={onClose} actions={<>{empty && <Button variant="idle" onClick={() => onPick('')}>{m.empty}</Button>}<Button variant="idle" onClick={onClose}>{t.common.cancel}</Button></>}>
      <div className="flex flex-col gap-3">
        <Input autoFocus role="searchbox" icon={<Search />} aria-label={m.search} placeholder={m.search} value={text} onChange={(e) => setText(e.target.value)} />
        {error && <ErrorMessage message={error} />}
        <div className="h-80 overflow-y-auto flex flex-col gap-2">
          {mine.map((x) => x.list.length > 0 && <Fragment key={x.art.modId}><h5 className="m-0 px-1">{x.name}</h5><ul className={grid}>{x.list.map((y) => cell(`${x.art.modId}:${y.id}`, y.name, <ElementIcon element={y.e} art={x.art} size={32} />))}</ul></Fragment>)}
          {any.length > 0 && <><h5 className="m-0 px-1">{m.any}</h5><ul className={grid}>{any.map((g) => cell(`#minecraft:${g}`, m.groups[g], <ItemIcon item={`#minecraft:${g}`} art={{ ...art, items }} size={32} />))}</ul></>}
          <h5 className="m-0 px-1">{m.game}</h5>
          {!items && !error ? <p className="m-0 px-1 flex items-center gap-2 text-muted"><Spinner />{m.loading}</p> : theirs.length ? <><ul className={grid}>{theirs.slice(0, MOST).map((i) => cell(i.id, i.name, i.texture ? <img loading="lazy" src={gameTextureURL(i.texture)} alt="" className={`w-8 h-8 ${pixel}`} /> : <Package size={28} />))}</ul>{theirs.length > MOST && <p className="m-0 px-1 pb-1 text-center text-muted">{m.more}</p>}</> : <p className="m-0 px-1 text-muted">{m.none}</p>}
        </div>
      </div>
    </Dialog>
  )
}

/** Under an ID: what it is for, or why the name gives none. */
export function IdHint({ lacks, hint }: { lacks: boolean; hint: string }) {
  const { t } = useApp()
  return <p aria-live="polite" className={`m-0 mt-2 text-xs ${lacks ? 'text-error-soft' : 'text-muted'}`}>{lacks ? t.mods.form.idNeeded : hint}</p>
}

/** A setting: its name, the control, and one sentence that says what it does. */
export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return <label className="flex flex-col gap-1.5 min-w-0"><span className="text-xs font-medium text-muted">{label}</span>{children}{hint && <span className="text-xs text-muted">{hint}</span>}</label>
}
