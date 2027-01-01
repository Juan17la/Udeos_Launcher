import { useState } from 'react'
import InstanceIcon from '../components/atoms/InstanceIcon'
import SegmentedControl from '../components/molecules/SegmentedControl'
import NewTile from '../components/molecules/NewTile'
import Empty from '../components/molecules/Empty'
import PlayButton from '../components/organisms/PlayButton'
import PixelIcon from '../components/atoms/PixelIcon'
import CardLink from '../components/atoms/CardLink'
import { InstanceTags } from '../components/molecules/Tags'
import Button from '../components/atoms/Button'
import { Folder, List, Plus, Tiles } from '../components/atoms/icons'
import { useApp, useContent } from '../state'
import type { ContentJob } from '../state'
import ProjectIcon from '../components/atoms/ProjectIcon'
import { ProgressBar } from '../components/atoms/Loader'
import { api } from '../api/bridge'
import { ago, hours } from '../utils/format'
import type { Instance } from '../api/types'

type View = 'cards' | 'list'
const readView = (): View => { try { return localStorage.getItem('udeos.dashView') === 'list' ? 'list' : 'cards' } catch { return 'cards' } }

export default function Dashboard() {
  const { t, instances, go } = useApp()
  // Instances still being made from a modpack (or join file): shown grayed out until they exist.
  const pending = useContent().jobs.filter((j) => j.create && !j.create.server && (j.status === 'queued' || j.status === 'installing'))
  const [view, setViewState] = useState<View>(readView)
  const setView = (v: View) => { setViewState(v); try { localStorage.setItem('udeos.dashView', v) } catch { /* the choice just is not remembered */ } }
  // Most recently played first (never played after, newest first). The first one is also the panel's:
  // it stays in the grid too, so a player with a single instance still finds it where instances live.
  const sorted = [...instances].sort((a, b) => (b.lastPlayed ?? '').localeCompare(a.lastPlayed ?? '') || b.createdAt.localeCompare(a.createdAt))
  const none = !sorted.length && !pending.length
  return (
    <main className={`p-7 grid items-start gap-x-8 ${sorted.length ? 'grid-cols-[minmax(0,1fr)_clamp(240px,24vw,300px)]' : 'grid-cols-1'}`}>
      <section className="@container min-w-0 flex flex-col gap-6" aria-label={t.dashboard.title}>
        <div className="flex items-center justify-between gap-4">
          <h2 className="m-0 flex items-center gap-3"><PixelIcon name="grass_block_side" size={32} />{t.dashboard.title} <span className="font-mono text-base font-normal text-muted tabular-nums">{instances.length}</span></h2>
          {!none && <SegmentedControl aria-label={t.dashboard.title} value={view} onChange={setView}
            options={[{ value: 'cards', label: <Tiles size={15} />, title: t.dashboard.grid }, { value: 'list', label: <List size={15} />, title: t.dashboard.list }]} />}
        </div>
        {none ? (
          <div className="panel"><Empty icon="grass_block_side" action={<Button variant="primary" onClick={() => go({ name: 'create' })}><Plus />{t.dashboard.createFirst}</Button>}>{t.dashboard.empty}</Empty></div>
        ) : view === 'cards' ? (
          // Columns follow the room the grid has (beside the panel), not the window: 3 when there is space, 2 down to a tight width, 1 only when two would crush the cards.
          <div className="grid gap-6 grid-cols-1 @min-[360px]:grid-cols-2 @min-[720px]:grid-cols-3">
            {pending.map((j) => <PendingCard key={j.id} job={j} />)}
            {sorted.map((inst) => <InstanceCard key={inst.id} inst={inst} />)}
            <NewTile label={t.nav.newInstance} icon="grass_block_side" onClick={() => go({ name: 'create' })} />
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {pending.map((j) => <PendingCard key={j.id} job={j} row />)}
            {sorted.map((inst) => <InstanceRow key={inst.id} inst={inst} />)}
            <button type="button" onClick={() => go({ name: 'create' })}
              className="flex items-center gap-3 h-14 px-4 cursor-pointer border-2 border-dashed border-edge bg-transparent text-muted font-[inherit] text-sm font-semibold transition-colors hover:border-primary hover:text-text">
              <PixelIcon name="grass_block_side" size={32} /> {t.nav.newInstance}
            </button>
          </div>
        )}
      </section>
      {sorted.length > 0 && <LastPlayed inst={sorted[0]} />}
    </main>
  )
}

const counts = (inst: Instance, t: ReturnType<typeof useApp>['t']) => {
  const d = t.dashboard
  const n = (count: number, one: string, many: string) => count > 0 && `${count} ${count === 1 ? one : many}`
  return [n(inst.counts.mods, d.mod, d.mods), n(inst.counts.resourcePacks, d.pack, d.packs), n(inst.counts.worlds, d.world, d.worlds)].filter(Boolean) as string[]
}

/** The shortcut beside the grid: the instance played last (the newest one until something has been played),
 *  large in its slot, with what is in it, Play and the two ways into it. It is a copy, not a move: the same
 *  instance keeps its card in the grid. As tall as its content, so Play sits right under the numbers. */
function LastPlayed({ inst }: { inst: Instance }) {
  const { t, language, go } = useApp()
  const stats: [string, string | number, string][] = [
    [t.instance.playTime, `${hours(inst.playTimeSec)} h`, 'campfire'],
    inst.loader === 'Vanilla' ? [t.instance.tabs.screenshots, inst.counts.screenshots, 'spyglass'] : [t.instance.tabs.mods, inst.counts.mods, 'enchanted_book'],
    [t.instance.tabs.resourcepacks, inst.counts.resourcePacks, 'amethyst_shard'],
    [t.instance.tabs.worlds, inst.counts.worlds, 'grass_block_side'],
  ]
  return (
    <aside aria-label={t.dashboard.lastPlayed}
      className="panel [--fill:color-mix(in_srgb,var(--color-primary)_14%,var(--color-panel))] [--edge:color-mix(in_srgb,var(--color-primary)_55%,var(--color-panel))] sticky top-0 max-h-[calc(100vh-var(--nav-h)-3.5rem)] flex flex-col gap-4 p-4">
      <div className="min-h-0 overflow-y-auto flex flex-col gap-4 -m-1 p-1">
        <div className="text-[13px] font-semibold text-muted">{inst.lastPlayed ? `${t.dashboard.lastPlayed} ${ago(inst.lastPlayed, language)}` : t.dashboard.neverPlayed}</div>
        <div className="well flex justify-center py-5 [@media(max-height:680px)]:hidden"><InstanceIcon inst={inst} size={96} /></div>
        <div className="flex flex-col gap-2">
          <div className="text-xl font-extrabold leading-[1.2] tracking-tight line-clamp-2 break-words" title={inst.name}>{inst.name}</div>
          <InstanceTags inst={inst} className="flex-wrap" />
        </div>
        <dl className="m-0 flex flex-col gap-2">
          {stats.map(([label, value, icon]) => (
            <div key={label} className="flex items-center gap-2.5 text-sm">
              <PixelIcon name={icon} size={16} />
              <dt className="flex-1 min-w-0 truncate">{label}</dt>
              <dd className="m-0 font-mono font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="flex flex-col gap-3">
        <PlayButton inst={inst} size="lg" />
        <div className="flex flex-wrap gap-3">
          <Button variant="secondary" size="sm" className="flex-1 basis-[90px] px-2!" onClick={() => go({ name: 'instance', id: inst.id })}>{t.dashboard.manage}</Button>
          <Button variant="secondary" size="sm" className="flex-1 basis-[90px] px-2!" title={t.instance.folder} onClick={() => api.OpenInstanceFolder(inst.id, '')}><Folder /><span>{t.instance.folder}</span></Button>
        </div>
      </div>
    </aside>
  )
}

/** One instance in the grid: icon, name, version/loader
 *  tags, content counts and a quiet Play; the card itself opens the instance.
 *  While it launches, Play gives way to the progress strip. */
function InstanceCard({ inst }: { inst: Instance }) {
  const { t, language, go } = useApp()
  const open = () => go({ name: 'instance', id: inst.id })
  const meta = counts(inst, t)
  return (
    <div className="reveal panel panel-hover relative flex flex-col gap-4 p-5">
      <CardLink label={`${inst.name}, ${inst.version} ${inst.loaderLabel}`} title={t.dashboard.openInstance} onClick={open} />
      <div className="relative flex items-center gap-3.5 pointer-events-none">
        <InstanceIcon inst={inst} size={48} />
        <div className="flex-1 min-w-0 flex flex-col gap-1.5">
          <div className="font-bold text-base leading-[1.2] truncate" title={inst.name}>{inst.name}</div>
          {/* Wraps under the name when the card is narrow, instead of cutting the loader off. */}
          <InstanceTags inst={inst} short className="flex-wrap" />
        </div>
      </div>
      {/* One line of the same height, so cards with and without counts match. */}
      <div className="relative h-4 truncate text-xs text-muted pointer-events-none">{inst.lastPlayed ? meta.join(' · ') || ago(inst.lastPlayed, language) : t.dashboard.neverPlayed}</div>
      <div className="relative flex mt-auto">
        <PlayButton inst={inst} compact />
      </div>
    </div>
  )
}

/** The dense form for players with many instances: one row each, the row opens it. What is beside the
 *  name follows the room the list has (beside the panel), not the window, so the name is never cut for it. */
function InstanceRow({ inst }: { inst: Instance }) {
  const { t, language, go } = useApp()
  const open = () => go({ name: 'instance', id: inst.id })
  const meta = counts(inst, t)
  return (
    <div className="reveal panel panel-hover relative flex items-center gap-4 px-4 py-2.5 min-h-16">
      <CardLink label={`${inst.name}, ${inst.version} ${inst.loaderLabel}`} title={t.dashboard.openInstance} onClick={open} />
      <span className="relative flex pointer-events-none"><InstanceIcon inst={inst} size={32} /></span>
      <div className="relative flex-1 min-w-0 font-bold text-base truncate pointer-events-none">{inst.name}</div>
      <div className="relative hidden @min-[620px]:block flex-none pointer-events-none"><InstanceTags inst={inst} short /></div>
      <div className="relative hidden @min-[860px]:block flex-none w-44 truncate text-xs text-muted pointer-events-none">{inst.lastPlayed ? meta.join(' · ') || ago(inst.lastPlayed, language) : t.dashboard.neverPlayed}</div>
      <div className="relative flex-none flex w-40">
        <PlayButton inst={inst} compact />
      </div>
    </div>
  )
}

/** An instance that is still installing: the same card, grayed out and inert, with the install's progress
 *  where Play will be. It turns into the real card once the instance exists. */
function PendingCard({ job, row }: { job: ContentJob; row?: boolean }) {
  const { t } = useApp()
  const name = job.create!.name || job.result.title
  const p = job.progress
  const pct = job.status === 'installing' && p && p.total > 0 ? Math.round((p.done / p.total) * 100) : undefined
  const icon = job.create!.file ? <PixelIcon name={job.create!.icon} size={row ? 32 : 48} /> : <ProjectIcon url={job.result.iconUrl} size={row ? 32 : 48} />
  const status = job.status === 'installing' ? `${t.content.installing}${pct !== undefined ? ` ${pct}%` : ''}` : t.content.queued
  if (row) return (
    <div aria-busy="true" aria-label={`${name}, ${status}`} className="panel relative flex items-center gap-4 px-4 py-2.5 min-h-16 grayscale cursor-progress [&_img]:opacity-60">
      <span className="flex">{icon}</span>
      <div className="flex-1 min-w-0 font-bold text-base truncate">{name}</div>
      <div className="flex-none w-40 flex flex-col gap-1.5 text-xs text-muted"><span className="tabular-nums">{status}</span><ProgressBar value={pct} /></div>
    </div>
  )
  return (
    <div aria-busy="true" aria-label={`${name}, ${status}`} className="panel relative flex flex-col gap-4 p-5 grayscale cursor-progress [&_img]:opacity-60">
      <div className="flex items-center gap-3.5">
        <span className="flex-none flex">{icon}</span>
        <div className="flex-1 min-w-0 font-bold text-base leading-[1.2] truncate" title={name}>{name}</div>
      </div>
      <div className="h-4 truncate text-xs text-muted tabular-nums">{status}</div>
      <div className="mt-auto"><ProgressBar value={pct} /></div>
    </div>
  )
}
