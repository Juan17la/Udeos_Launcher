import PixelIcon from '../components/atoms/PixelIcon'
import Empty from '../components/molecules/Empty'
import { memo, useCallback, useEffect, useRef, useState } from 'react'
import ErrorMessage from '../components/molecules/ErrorMessage'
import { useApp, useContent } from '../state'
import { api } from '../api/bridge'
import { scroller } from '../utils/scroll'
import { fmt } from '../i18n/format'
import Button from '../components/atoms/Button'
import { Input, Select } from '../components/atoms/Field'
import { Spinner } from '../components/atoms/Loader'
import { Plus, Search as SearchIcon, Sparkles } from '../components/atoms/icons'
import CardLink from '../components/atoms/CardLink'
import SegmentedControl from '../components/molecules/SegmentedControl'
import { messageOf } from '../utils/errors'
import { allowedTypes, loadSearchVersions, pageList } from '../utils/search'
import { useAddAction } from '../hooks/useAddAction'
import { useDelayed } from '../hooks/useDelayed'
import SearchFilters from '../components/organisms/SearchFilters'
import ProjectIcon from '../components/atoms/ProjectIcon'
import { Downloads, LoaderTags, VersionTag } from '../components/molecules/Tags'
import type { AIIntent, ProjectType, SearchCategory, SearchGameVersion, SearchPage, SearchResult, Side, SortBy } from '../api/types'

const SORTS: SortBy[] = ['relevance', 'downloads', 'follows', 'newest', 'updated']
const PAGE_SIZE = 30

type Props = { instanceId?: string; type?: ProjectType; /** Opens with this search (the AI page's "See all"). */ prefill?: AIIntent }

/** What the page looked like when the player last left it. Coming back with
 *  Back (from a project's Details) puts it all back: search text, filters,
 *  page and the results themselves, so the scroll lands on the same card. */
type Saved = {
  /** The instance the page was opened for, and the one picked in the filters since. */
  instanceId?: string; target?: string
  type: ProjectType; text: string; gameVersion: string; loader: string; side: Side; sortBy: SortBy; categories: string[]
  pageIndex: number; page: SearchPage | null; loadedKey: string | null
}
let saved: Saved | null = null

/** Two ways in. From the nav, browsing is unrestricted: version/loader
 *  narrow the catalog like any search, and Add asks which instance (only
 *  the compatible ones, one click). From an instance's "Add from Modrinth"
 *  button, or once an instance is picked under "Add to" in the filters, the results are locked to that instance's version (and loader,
 *  for mods), Add installs straight away and what is already in the
 *  instance shows as Added. Either way nothing is fetched per card: the
 *  compatibility check happens once, when Add is actually clicked. */
export default function Search({ instanceId, type: initialType, prefill }: Props) {
  const { t, language, go, instances, servers, cameBack } = useApp()
  const [init] = useState(() => (cameBack && saved?.instanceId === instanceId ? saved : null))
  // Where the filters start: what the player left (Back), else the AI page's search ("See all"), else nothing.
  const seed = init ?? (prefill ? { type: prefill.type, text: prefill.query, gameVersion: prefill.gameVersion, loader: prefill.loader, sortBy: prefill.sort, categories: prefill.categories } : null)
  const { jobs } = useContent()
  // A deleted instance (id no longer listed) falls back to unrestricted browsing.
  const [target, setTarget] = useState(init ? init.target : instanceId)
  const inst = target ? instances.find((i) => i.id === target) ?? servers.find((s) => s.id === target) : undefined
  const types = allowedTypes(inst)
  const [rawType, setType] = useState<ProjectType>(seed?.type ?? initialType ?? 'mod')
  const type = types.includes(rawType) ? rawType : types[0]
  const [text, setText] = useState(seed?.text ?? '')
  const [debouncedText, setDebouncedText] = useState(seed?.text ?? '')
  const [gameVersion, setGameVersion] = useState(seed?.gameVersion ?? '')
  const [loader, setLoader] = useState(seed?.loader ?? '')
  const [side, setSide] = useState<Side>(init?.side ?? '')
  const [sortBy, setSortBy] = useState<SortBy>(seed?.sortBy ?? 'relevance')
  // Modrinth categories (also set by the AI page's "See all"). They
  // belong to one project type, so picking another type clears them.
  const [categories, setCategories] = useState<string[]>(seed?.categories ?? [])
  const pickType = (k: ProjectType) => { setType(k); setCategories([]) }
  const [topics, setTopics] = useState<SearchCategory[]>([])
  // null until the instance's list is in, so the cards never show Add and then flip to Added.
  const [installed, setInstalled] = useState<Set<string> | null>(() => (target ? null : new Set()))
  const pickInstance = (id: string) => { if (id === (target ?? '')) return; setInstalled(id ? null : new Set()); setTarget(id || undefined) }
  const { add, dialog } = useAddAction(inst?.id, { gameVersion, loader })
  const [versions, setVersions] = useState<SearchGameVersion[] | null>(null)
  const [pageIndex, setPageIndex] = useState(init?.pageIndex ?? 0)
  const [page, setPage] = useState<SearchPage | null>(init?.page ?? null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Requests can resolve out of order (a slow query answered after a fast
  // one); only the latest one issued is allowed to update the page.
  const seq = useRef(0)
  // The query (minus paging) the shown results answer; a restored page skips its reload.
  const loadedKey = useRef<string | null>(init?.loadedKey ?? null)

  // The categories Modrinth has for this kind of content (mods, packs, shaders, modpacks each have their own).
  useEffect(() => {
    let live = true
    api.ListCategories(type).then((c) => { if (live) setTopics(c) }).catch(() => { if (live) setTopics([]) })
    return () => { live = false }
  }, [type])

  useEffect(() => { let live = true; loadSearchVersions().then((v) => { if (live) setVersions(v) }); return () => { live = false } }, [])

  useEffect(() => {
    const id = setTimeout(() => setDebouncedText(text), 350)
    return () => clearTimeout(id)
  }, [text])

  // Projects already in the instance, so their cards read "Added". Jobs
  // finishing in this session are folded in below without a refetch.
  // Re-read when one of this instance's installs finishes: the finished toast clears itself, and the card must keep reading "Added".
  const finished = inst ? jobs.filter((j) => j.instanceId === inst.id && j.status === 'done').length : 0
  useEffect(() => {
    if (!inst) { setInstalled(new Set()); return }
    let live = true
    api.ListInstalledProjects(inst.id).then((ids) => { if (live) setInstalled(new Set(ids)) }).catch(() => { if (live) setInstalled((s) => s ?? new Set()) })
    return () => { live = false }
  }, [inst?.id, finished]) // eslint-disable-line react-hooks/exhaustive-deps

  const showLoaderFilter = type === 'mod' || type === 'modpack'
  // The loader filter only ever applies to mods (and modpacks): a Fabric
  // choice made on the Mods tab must not narrow resource packs or shaders.
  // With an instance in context both filters are locked to it.
  const effectiveVersion = inst ? inst.version : gameVersion
  const effectiveSide = type === 'mod' ? side : ''
  const effectiveLoader = showLoaderFilter ? (inst ? inst.loader.toLowerCase() : loader) : ''

  // One page's worth of cards is ever mounted at a time: a new page REPLACES
  // the results instead of piling on top of the last one, so the DOM stays a
  // fixed size no matter how far the player pages through. Going back to a
  // page seen in the last few minutes is answered from Go's memory cache,
  // without a request.
  const key = JSON.stringify([type, debouncedText, effectiveVersion, effectiveLoader, sortBy, categories, effectiveSide])
  const load = useCallback((offset: number) => {
    const mine = ++seq.current
    setError(null); setLoading(true)
    api.SearchContent(type, debouncedText, effectiveVersion, effectiveLoader, sortBy, categories, effectiveSide, offset, PAGE_SIZE)
      .then((p) => { if (mine === seq.current) { setPage(p); loadedKey.current = key } })
      .catch((e) => { if (mine === seq.current) setError(messageOf(e)) })
      .finally(() => { if (mine === seq.current) setLoading(false) })
  }, [type, debouncedText, effectiveVersion, effectiveLoader, sortBy, categories, effectiveSide, key])

  useEffect(() => {
    if (loadedKey.current === key) return
    // The old results stay (dimmed if it takes a moment) until the new ones arrive: clearing them made the grid blink on every keystroke.
    setPageIndex(0); load(0)
  }, [load, key])
  useEffect(() => { saved = { instanceId, target, type, text, gameVersion, loader, side, sortBy, categories, pageIndex, page, loadedKey: loadedKey.current } })
  useEffect(() => () => { seq.current++ }, []) // unmount: drop whatever is still in flight

  // Paging replaces the grid, so land the player at the top of the new page.
  const pages = page ? Math.ceil(page.total / PAGE_SIZE) : 0
  const goToPage = (i: number) => {
    if (i < 0 || i >= pages || i === pageIndex) return
    setPageIndex(i); load(i * PAGE_SIZE); scroller()?.scrollTo({ top: 0 })
  }

  // Per-card state in instance mode: already there, or on its way.
  const stateOf = (r: SearchResult): 'added' | 'busy' | undefined => {
    if (!inst) return undefined
    if (installed?.has(r.id)) return 'added'
    const job = jobs.find((j) => j.instanceId === inst.id && j.result.id === r.id)
    if (job?.status === 'done') return 'added'
    if (job?.status === 'queued' || job?.status === 'installing') return 'busy'
    return undefined
  }

  // Skeleton cards from the first frame until the first answer (and, in an instance, its
  // installed list) is in, held at least 400ms once shown so a quick answer does not flash them.
  const waiting = !error && (!page || installed === null)
  const skeletons = useDelayed(waiting, 0, 400) || waiting
  // A later search keeps the old grid as it is (no dimming: an opacity change flickers in
  // WebKitGTK) and says "Searching" in the count line once the wait is one you would notice.
  const slow = useDelayed(loading, 250)
  return (
    <main className="p-7 grid grid-cols-[minmax(0,1fr)_248px] items-start gap-x-8">
      <div className="min-w-0 flex flex-col gap-5">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-4 flex-wrap">
          <h2 className="m-0 flex items-center gap-3"><PixelIcon name="enchanted_book" size={32} />{t.nav.search}</h2>
          {inst && <span className="font-bold text-lg">{fmt(t.search.forInstance, { name: inst.name })}</span>}
        </div>
        <Button variant="idle" onClick={() => go({ name: 'ai', instanceId: inst?.id })}><Sparkles /> {t.ai.ask}</Button>
      </div>

      <SegmentedControl className="self-start" options={types.map((k) => ({ value: k, label: t.search.types[k] }))} value={type} onChange={pickType} />
      <Input icon={<SearchIcon />} type="search" placeholder={t.search.searchPlaceholder} value={text} onChange={(e) => setText(e.target.value)} />

      {error && <ErrorMessage message={error} />}
      {/* First load: skeleton cards. A new search or page keeps the old grid until the answer arrives, with
          "Searching" in the count line (a loader block above the grid pushed it down and back up). The line always holds its row. */}
      <div className="flex items-center justify-between gap-4">
        <p className="m-0 flex items-center gap-2 text-[13px] text-muted" role="status" aria-live="polite">
          {skeletons ? null : slow ? <><Spinner />{t.search.searching}</> : page && page.total > 0 && fmt(t.search.showing, { from: (pageIndex * PAGE_SIZE + 1).toLocaleString(language), to: Math.min((pageIndex + 1) * PAGE_SIZE, page.total).toLocaleString(language), total: page.total.toLocaleString(language) })}
        </p>
        <Select className="w-48 flex-none" aria-label={t.search.sortBy} title={t.search.sortBy} value={sortBy} onChange={(e) => setSortBy(e.target.value as SortBy)}>
          {SORTS.map((k) => <option key={k} value={k}>{t.search.sort[k]}</option>)}
        </Select>
      </div>
      {!skeletons && page?.results.length === 0 && <Empty icon="ender_eye">{t.search.empty}</Empty>}

      <div className="grid gap-6" aria-busy={loading} style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))' }}>
        {!skeletons && page?.results.map((r) => (
          <ResultCard key={r.id} result={r} state={stateOf(r)} onAdd={() => add(r)}
            onDetails={() => go({ name: 'detail', result: r, instanceId: inst?.id })} />
        ))}
        {skeletons && Array.from({ length: 6 }, (_, n) => <SkeletonCard key={n} />)}
      </div>

      {!skeletons && pages > 1 && <Pager index={pageIndex} pages={pages} disabled={loading} onGo={goToPage} />}
      </div>

      <SearchFilters type={type} inst={inst} onInstance={pickInstance} versions={versions ?? []} topics={topics}
        filters={{ gameVersion, loader, side: effectiveSide, categories }}
        onChange={(f) => {
          if (f.gameVersion !== undefined) setGameVersion(f.gameVersion)
          if (f.loader !== undefined) setLoader(f.loader)
          if (f.side !== undefined) setSide(f.side)
          if (f.categories) setCategories(f.categories)
        }} />
      {dialog}
    </main>
  )
}

/** state is only set with an instance in context: 'added' = already in it, 'busy' = installing now. */
type CardProps = { result: SearchResult; state?: 'added' | 'busy'; onAdd: () => void; onDetails: () => void }

/** Previous / numbered pages with "…" gaps / Next, plus a box to jump to any page. */
function Pager({ index, pages, disabled, onGo }: { index: number; pages: number; disabled: boolean; onGo: (i: number) => void }) {
  const { t } = useApp()
  return (
    <nav className="flex items-center justify-center gap-2 flex-wrap" aria-label={t.search.pages}>
      <Button variant="idle" size="sm" disabled={disabled || index === 0} onClick={() => onGo(index - 1)}>{t.search.previous}</Button>
      {pageList(index, pages).map((i, n) => i === null
        ? <span key={`gap${n}`} className="px-1 text-muted">…</span>
        : <Button key={i} variant="idle" size="sm" square disabled={disabled} className={`font-mono ${i === index ? 'selected' : ''}`}
            aria-current={i === index ? 'page' : undefined} onClick={() => onGo(i)}>{i + 1}</Button>)}
      <Button variant="idle" size="sm" disabled={disabled || index + 1 >= pages} onClick={() => onGo(index + 1)}>{t.search.next}</Button>
      <Input className="w-24! ml-2" type="number" min={1} max={pages} placeholder={t.search.goTo} aria-label={t.search.goTo} disabled={disabled}
        onKeyDown={(e) => { if (e.key === 'Enter') { onGo(Number(e.currentTarget.value) - 1); e.currentTarget.value = '' } }} />
    </nav>
  )
}

/** A result card's shape while its search loads. */
function SkeletonCard() {
  return (
    <div className="panel flex flex-col gap-4 p-5" aria-hidden>
      <div className="flex items-center gap-4">
        <div className="skeleton w-12 h-12 shrink-0" />
        <div className="flex-1 flex flex-col gap-2"><div className="skeleton h-4 w-3/4" /><div className="skeleton h-3 w-1/2" /></div>
      </div>
      <div className="flex flex-col gap-2"><div className="skeleton h-3" /><div className="skeleton h-3 w-5/6" /></div>
      <div className="flex mt-2"><div className="skeleton h-10 flex-1" /></div>
    </div>
  )
}

const ResultCard = memo(function ResultCard({ result, state, onAdd, onDetails }: CardProps) {
  const { t } = useApp()
  return (
    // The whole card opens Details (CardLink); Add is the card's one quiet action, so the page has no wall of blue.
    <div className="reveal panel panel-hover relative flex flex-col gap-4 p-5">
      <CardLink label={`${result.title}, ${t.search.details}`} onClick={onDetails} />
      <div className="relative flex items-center gap-4 pointer-events-none">
        <ProjectIcon url={result.iconUrl} size={48} />
        <div className="flex-1 min-w-0 flex flex-col gap-1">
          <div className="font-bold text-base leading-[1.2] whitespace-nowrap overflow-hidden text-ellipsis">{result.title}</div>
          <span className="text-xs text-muted truncate">{result.author}</span>
          <Downloads n={result.downloads} />
        </div>
      </div>
      <p className="relative m-0 text-[13px] text-muted line-clamp-2 pointer-events-none">{result.description}</p>
      <div className="relative flex gap-2 flex-wrap pointer-events-none">
        <VersionTag versions={result.gameVersions ?? []} />
        <LoaderTags loaders={result.loaders} max={2} />
      </div>
      <div className="relative flex mt-auto">
        <Button variant={state === undefined ? 'secondary' : 'idle'} block loading={state === 'busy'} disabled={state === 'added'} onClick={onAdd}>
          {state === undefined && <span className="flex text-primary-hover"><Plus size={13} /></span>}
          {state === 'added' ? t.search.added : state === 'busy' ? t.search.adding : t.search.add}
        </Button>
      </div>
    </div>
  )
})
