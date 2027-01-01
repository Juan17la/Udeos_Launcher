import { memo, useEffect, useMemo, useRef } from 'react'
import { textureURL } from '../../api/bridge'
import Button from '../../components/atoms/Button'
import { Checkbox, Input, Select } from '../../components/atoms/Field'
import { Search } from '../../components/atoms/icons'
import SegmentedControl from '../../components/molecules/SegmentedControl'
import { useApp } from '../../state'
import { pretty } from '../../utils/format'
import { guiTemplate } from '../../utils/guiTemplates'
import type { PackTexture, TexturePack } from '../../api/types'

export type Group = 'item' | 'block' | 'gui' | 'other'
export type Filter = { group: Group; text: string; changed: boolean }
const GROUPS: Group[] = ['item', 'block', 'gui', 'other']
export const groupOf = (path: string): Group => {
  const dir = path.split('/textures/')[1]?.split('/')[0]
  return dir === 'item' || dir === 'items' ? 'item' : dir === 'block' || dir === 'blocks' ? 'block' : dir === 'gui' ? 'gui' : 'other'
}

/** Every texture of the game as the pack has it. It fills whatever it is given: the whole page before a texture is open, a column beside the canvas after. */
export default memo(function TextureBrowser({ pack, textures, stamps, filter, onFilter, open, onOpen, column }: {
  pack: TexturePack; textures: PackTexture[]; stamps: Record<string, number>; filter: Filter; onFilter: (f: Filter) => void
  open: string | null; onOpen: (path: string) => void; column?: boolean
}) {
  const { t } = useApp()
  const d = t.dev
  // Whole screens before single buttons and icons: they are what a beginner looks for.
  const all = useMemo(() => textures.filter((x) => x.path !== 'pack.png').map((x) => ({ ...x, group: groupOf(x.path), name: pretty(x.path), screen: guiTemplate(x.path, pack.version) ? 0 : 1 })).sort((a, b) => a.screen - b.screen), [textures, pack.version])
  // Coming back to the list lands on the texture that was open.
  const list = useRef<HTMLUListElement>(null)
  useEffect(() => { list.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'center' }) }, [])
  const words = filter.text.trim().toLowerCase()
  // A search looks everywhere, not only in the open group.
  const shown = all.filter((x) => (words ? x.name.toLowerCase().includes(words) : x.group === filter.group) && (!filter.changed || x.edited))
  return (
    <section className={`min-h-0 flex flex-col gap-3 ${column ? 'panel p-3' : ''}`} aria-label={d.textures}>
      <div className={`flex gap-3 ${column ? 'flex-col' : 'flex-wrap items-center'}`}>
        {column ? <Select aria-label={d.textures} value={filter.group} onChange={(ev) => onFilter({ ...filter, group: ev.target.value as Group, text: '' })}>{GROUPS.map((g) => <option key={g} value={g}>{d.groups[g]}</option>)}</Select>
          : <SegmentedControl aria-label={d.textures} value={words ? '' as Group : filter.group} onChange={(group) => onFilter({ ...filter, group, text: '' })}
          options={GROUPS.map((g) => ({ value: g, label: d.groups[g] }))} />}
        <Input icon={<Search />} className={column ? 'w-full' : 'flex-1 min-w-48'} placeholder={d.search} aria-label={d.search} value={filter.text} onChange={(ev) => onFilter({ ...filter, text: ev.target.value })} />
        <Checkbox label={d.onlyChanged} checked={filter.changed} onChange={(ev) => onFilter({ ...filter, changed: ev.target.checked })} />
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto -mx-1 px-1.5 py-1">
        {shown.length === 0 && <div className="py-6 flex flex-col items-center gap-4"><p className="m-0 text-center text-sm text-muted">{words ? d.none : d.noneChanged}</p>{filter.changed && <Button size="sm" variant="secondary" onClick={() => onFilter({ ...filter, changed: false })}>{d.showAll}</Button>}</div>}
        <ul ref={list} className={`m-0 p-0 list-none grid gap-2.5 ${column ? 'grid-cols-[repeat(auto-fill,minmax(64px,1fr))]' : 'grid-cols-[repeat(auto-fill,minmax(96px,1fr))]'}`}>
          {shown.map((x) => (
            <li key={x.path} className="[content-visibility:auto] [contain-intrinsic-size:auto_96px] p-0.5">
              <button type="button" title={x.path.split('/textures/')[1] ?? x.path} aria-current={x.path === open || undefined} onClick={() => onOpen(x.path)}
                // content-visibility cuts off what is outside the cell, so the focus ring lies on the tile's own line.
                className={`relative flex flex-col items-center gap-1.5 w-full p-2 focus-visible:outline-offset-0! edged cursor-pointer transition-colors ${x.path === open ? 'selected' : 'bg-panel-2 hover:[--edge:var(--color-primary)]'}`}>
                <img src={textureURL(pack.id, x.path, stamps[x.path] ?? pack.updatedAt)} alt="" loading="lazy" decoding="async"
                  className={`${column ? 'w-10 h-10' : 'w-16 h-16'} [image-rendering:pixelated] ${x.animated ? 'object-cover object-top' : 'object-contain'}`} />
                <span className={`w-full truncate text-center text-[11px] ${x.path === open ? '' : 'text-muted'}`}>{x.name}</span>
                {x.edited && <span className="absolute top-1 right-1 w-2 h-2 bg-gold" title={d.onlyChanged} />}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
})
