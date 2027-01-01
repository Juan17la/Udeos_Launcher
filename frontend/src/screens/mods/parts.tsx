import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { api, gameTextureURL } from '../../api/bridge'
import Button from '../../components/atoms/Button'
import { Input } from '../../components/atoms/Field'
import { Cube, Package, Search } from '../../components/atoms/icons'
import { Spinner } from '../../components/atoms/Loader'
import Dialog from '../../components/molecules/Dialog'
import ErrorMessage from '../../components/molecules/ErrorMessage'
import { useApp } from '../../state'
import { messageOf } from '../../utils/errors'
import type { GameItem, MadeGui, MadeModel, ModElement } from '../../api/types'
import GuiPreview from '../guis/GuiPreview'
import ModelPreview from '../models/ModelPreview'

/** What the editor knows about the open mod, for drawing its things. */
export type Art = { modId: string; elements: ModElement[]; models: Map<string, MadeModel>; /** Items' own pictures, as data URLs. */ pictures: Map<string, string>; /** By their id in the library. */ guis: Map<string, MadeGui>; items: GameItem[] | null }

let all: Promise<GameItem[]> | null = null
/** The game's items, read once. */
export const gameItems = () => (all ??= api.GameItems().catch((e) => { all = null; throw e }))

export const nameOf = (e: ModElement) => e.names.en_us || e.id
const pixel = '[image-rendering:pixelated] object-cover object-top'

/** A block or item of the mod, small. */
export function ElementIcon({ element: e, art, size }: { element: ModElement; art: Art; size: number }) {
  const model = e.model && art.models.get(e.model), style = { width: size, height: size }
  if (e.kind === 'recipe') { const r = e.recipe.result; return r ? <ItemIcon item={r} art={art} size={size} /> : <span className="flex-none flex items-center justify-center text-muted" style={style}><Package size={size * 0.7} /></span> }
  const gui = e.gui && art.guis.get(e.gui)
  if (gui) return <span className="flex-none flex" style={style}><GuiPreview gui={gui} className="w-full h-full" /></span>
  if (model) return <span className="flex-none flex" style={style}><ModelPreview model={model} size={size * 2} className="w-full h-full" /></span>
  const src = e.kind === 'item' && !e.model && (e.picture === 'own' ? art.pictures.get(e.id) : e.picture && gameTextureURL(e.picture))
  if (src) return <img src={src} alt="" className={`flex-none ${pixel}`} style={style} />
  return <span className="flex-none flex items-center justify-center text-muted" style={style}><Cube size={size * 0.7} /></span>
}

/** Any item by its ID: the mod's or the game's. */
export function ItemIcon({ item, art, size }: { item: string; art: Art; size: number }) {
  const own = item.startsWith(art.modId + ':') && art.elements.find((e) => (e.kind === 'block' || e.kind === 'item') && e.id === item.slice(art.modId.length + 1))
  if (own) return <ElementIcon element={own} art={art} size={size} />
  const texture = art.items?.find((i) => i.id === item)?.texture
  return texture ? <img src={gameTextureURL(texture)} alt="" className={`flex-none ${pixel}`} style={{ width: size, height: size }} /> : <span className="flex-none flex items-center justify-center text-muted" style={{ width: size, height: size }}><Package size={size * 0.7} /></span>
}
export function itemName(item: string, art: Art): string {
  const own = art.elements.find((e) => item === `${art.modId}:${e.id}`)
  return own ? nameOf(own) : art.items?.find((i) => i.id === item)?.name ?? item
}

/** Chooses one of the mod's or the game's items by picture and name. */
export function ItemDialog({ art, empty, blocks, onPick, onClose }: { art: Art; /** Only blocks. */ blocks?: boolean; /** Offers to leave it empty. */ empty: boolean; onPick: (id: string) => void; onClose: () => void }) {
  const { t } = useApp()
  const m = t.mods.items
  const [items, setItems] = useState(art.items)
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { let done = false; gameItems().then(setItems).catch((e) => setError(messageOf(e))).finally(() => { done = true }); return () => { if (!done) api.CancelDownload('models') } }, [])
  const words = text.trim().toLowerCase()
  const mine = art.elements.filter((e) => (e.kind === 'block' || (e.kind === 'item' && !blocks)) && nameOf(e).toLowerCase().includes(words))
  const theirs = useMemo(() => (items ?? []).filter((i) => (!blocks || i.block) && i.name.toLowerCase().includes(words)).slice(0, 240), [items, words, blocks])
  const cell = (id: string, name: string, icon: ReactNode) => (
    <li key={id}><button type="button" title={name} onClick={() => onPick(id)} className="flex flex-col items-center gap-1.5 w-full p-2 bg-panel-2 edged cursor-pointer hover:[--edge:var(--color-primary)]">{icon}<span className="w-full truncate text-center text-[11px]">{name}</span></button></li>
  )
  const grid = 'm-0 p-1 list-none grid gap-2 grid-cols-[repeat(auto-fill,minmax(84px,1fr))]'
  return (
    <Dialog title={m.title} width={600} onClose={onClose} actions={<>{empty && <Button variant="idle" onClick={() => onPick('')}>{m.empty}</Button>}<Button variant="idle" onClick={onClose}>{t.common.cancel}</Button></>}>
      <div className="flex flex-col gap-3">
        <Input autoFocus icon={<Search />} aria-label={m.search} placeholder={m.search} value={text} onChange={(e) => setText(e.target.value)} />
        {error && <ErrorMessage message={error} />}
        <div className="h-80 overflow-y-auto flex flex-col gap-2">
          {mine.length > 0 && <><h5 className="m-0 px-1">{m.mine}</h5><ul className={grid}>{mine.map((e) => cell(`${art.modId}:${e.id}`, nameOf(e), <ElementIcon element={e} art={art} size={32} />))}</ul></>}
          <h5 className="m-0 px-1">{m.game}</h5>
          {!items && !error ? <p className="m-0 px-1 flex items-center gap-2 text-muted"><Spinner />{m.loading}</p> : theirs.length ? <ul className={grid}>{theirs.map((i) => cell(i.id, i.name, i.texture ? <img loading="lazy" src={gameTextureURL(i.texture)} alt="" className={`w-8 h-8 ${pixel}`} /> : <Package size={28} />))}</ul> : <p className="m-0 px-1 text-muted">{m.none}</p>}
        </div>
      </div>
    </Dialog>
  )
}

/** A setting: its name, the control, and one sentence that says what it does. */
export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return <label className="flex flex-col gap-1.5 min-w-0"><span className="text-xs font-medium text-muted">{label}</span>{children}{hint && <span className="text-xs text-muted">{hint}</span>}</label>
}
