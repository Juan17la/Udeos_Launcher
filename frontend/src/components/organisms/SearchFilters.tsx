import type { ReactNode } from 'react'
import InstanceIcon from '../atoms/InstanceIcon'
import { Select } from '../atoms/Field'
import { InstanceTags } from '../molecules/Tags'
import { useApp } from '../../state'
import { allowedTypes } from '../../utils/search'
import { loaderName } from '../../utils/format'
import type { Instance, ProjectType, SearchCategory, SearchGameVersion, Side } from '../../api/types'

const LOADERS = ['fabric', 'forge', 'neoforge', 'quilt']
const SIDES: Side[] = ['client', 'server']
/** Groups where a project has one value (a pack is 16x or 32x): picking another swaps it. */
const ONE_OF = new Set(['resolutions', 'performance impact'])

export type Filters = { gameVersion: string; loader: string; side: Side; categories: string[] }

type Props = {
  type: ProjectType
  filters: Filters
  onChange: (f: Partial<Filters>) => void
  /** The instance the results are limited to, if any, and how to pick another ('' = any). */
  inst?: Instance
  onInstance: (id: string) => void
  versions: SearchGameVersion[]
  topics: SearchCategory[]
}

/** Every filter of the Addons page in one column beside the results, always open: one click each,
 *  no panel to unfold. First the question a player actually has ("for which instance?"), which
 *  answers version and loader at once; those two only show while no instance is picked. */
export default function SearchFilters({ type, filters, onChange, inst, onInstance, versions, topics }: Props) {
  const { t, instances } = useApp()
  const s = t.search
  const { gameVersion, loader, side, categories } = filters
  // Only the ones this kind of content can go into; a server shows when the page was opened for it.
  const targets = [...instances.filter((i) => allowedTypes(i).includes(type)), ...(inst?.server ? [inst] : [])]
    .sort((a, b) => (b.lastPlayed ?? '').localeCompare(a.lastPlayed ?? ''))
  const active = (inst ? 0 : +!!gameVersion + +!!loader) + +!!side + categories.length
  const toggle = (c: SearchCategory, groupNames: string[]) => {
    const on = categories.includes(c.name)
    const rest = categories.filter((x) => x !== c.name && !(ONE_OF.has(c.group) && groupNames.includes(x)))
    onChange({ categories: on ? rest : [...rest, c.name] })
  }
  const topicName = (c: string) => { const n = s.topicNames[c] ?? c.replace(/-/g, ' '); return n[0].toUpperCase() + n.slice(1) }
  const groups = [...new Set(topics.map((c) => c.group))]

  return (
    <aside aria-label={s.filters} className="panel sticky top-0 max-h-[calc(100vh-var(--nav-h)-3.5rem)] overflow-y-auto flex flex-col gap-5 p-4">
      <div className="flex items-center justify-between gap-3 h-5">
        <span className="font-bold">{s.filters}</span>
        {active > 0 && <button type="button" className="link text-xs text-muted hover:text-text" onClick={() => onChange({ gameVersion: '', loader: '', side: '', categories: [] })}>{s.clearFilters}</button>}
      </div>

      {targets.length > 0 && (
        <Group label={s.addTo}>
          <div className="w-full flex flex-col gap-2 max-h-44 overflow-y-auto -m-0.5 p-0.5">
            <Target on={!inst} onClick={() => onInstance('')}>{s.anyInstance}</Target>
            {targets.map((i) => (
              <Target key={i.id} on={inst?.id === i.id} title={`${i.name}, ${i.version} ${i.loaderLabel}`} onClick={() => onInstance(i.id)}>
                <InstanceIcon inst={i} size={16} /><span className="truncate">{i.name}</span>
              </Target>
            ))}
          </div>
          {inst && <div className="w-full flex flex-col gap-2 text-xs text-muted">{s.onlyFits}<InstanceTags inst={inst} short className="flex-wrap" /></div>}
        </Group>
      )}

      {!inst && (
        <Group label={s.version}>
          <Select className="w-full" aria-label={s.version} value={gameVersion} onChange={(e) => onChange({ gameVersion: e.target.value })}>
            <option value="">{s.anyVersion}</option>
            {versions.map((v) => <option key={v.version} value={v.version}>{v.version}</option>)}
          </Select>
        </Group>
      )}
      {!inst && (type === 'mod' || type === 'modpack') && (
        <Group label={s.loader}>
          {LOADERS.map((l) => <Chip key={l} on={loader === l} onClick={() => onChange({ loader: loader === l ? '' : l })}>{loaderName(l)}</Chip>)}
        </Group>
      )}
      {type === 'mod' && (
        <Group label={s.needs}>
          {SIDES.map((k) => k && <Chip key={k} on={side === k} title={s.sideHints[k]} onClick={() => onChange({ side: side === k ? '' : k })}>{s.sides[k]}</Chip>)}
        </Group>
      )}
      {groups.map((g) => {
        const own = topics.filter((c) => c.group === g)
        return (
          <Group key={g} label={s.groups[g] ?? s.topics}>
            {own.map((c) => <Chip key={c.name} on={categories.includes(c.name)} onClick={() => toggle(c, own.map((x) => x.name))}>{topicName(c.name)}</Chip>)}
          </Group>
        )
      })}
    </aside>
  )
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="flex flex-col gap-2.5">
      <span className="text-[13px] font-semibold text-muted">{label}</span>
      <div className="flex flex-wrap gap-2 px-0.5">{children}</div>
    </div>
  )
}

const option = (on: boolean) => `h-8 cursor-pointer text-[13px] font-semibold transition-colors ${on ? 'selected' : 'bg-panel-2 text-text edged hover:bg-idle-hover'}`

function Chip({ on, title, onClick, children }: { on: boolean; title?: string; onClick: () => void; children: ReactNode }) {
  return <button type="button" aria-pressed={on} title={title} onClick={onClick} className={`px-2.5 ${option(on)}`}>{children}</button>
}

/** One instance in "Add to": full width, its icon and name. */
function Target({ on, title, onClick, children }: { on: boolean; title?: string; onClick: () => void; children: ReactNode }) {
  return <button type="button" aria-pressed={on} title={title} onClick={onClick} className={`flex flex-none items-center gap-2 w-full min-w-0 px-2.5 text-left ${option(on)}`}>{children}</button>
}
