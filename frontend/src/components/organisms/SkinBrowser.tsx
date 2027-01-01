import { useEffect, useRef, useState } from 'react'
import Button from '../atoms/Button'
import { Input } from '../atoms/Field'
import { Spinner } from '../atoms/Loader'
import { Search, User } from '../atoms/icons'
import Empty from '../molecules/Empty'
import ErrorMessage from '../molecules/ErrorMessage'
import SegmentedControl from '../molecules/SegmentedControl'
import { useApp } from '../../state'
import { api, openExternal } from '../../api/bridge'
import { fmt } from '../../i18n/format'
import { compact } from '../../utils/format'
import { messageOf } from '../../utils/errors'
import type { GallerySkin } from '../../api/types'

/** Public skins from laby.net, by tag or by a player's nickname (their skins come first): what is
 *  spreading right now or what most players wear.
 *  A click hands the skin to `onPick` (which downloads it and opens the "Add skin" dialog); the
 *  card waits until that is done. Pages are added under the last one, up to what laby.net shows visitors. */
export default function SkinBrowser({ onPick }: { onPick: (skin: GallerySkin) => Promise<void> }) {
  const { t, language } = useApp()
  const s = t.skins.find
  const [text, setText] = useState('')
  const [query, setQuery] = useState('')
  const [order, setOrder] = useState<'trending' | 'used'>('trending')
  const [found, setFound] = useState<GallerySkin[] | null>(null)
  const [player, setPlayer] = useState<{ name: string; skins: GallerySkin[] } | null>(null)
  const [next, setNext] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [picking, setPicking] = useState('')
  const seq = useRef(0) // only the latest request may update the grid

  useEffect(() => { const id = setTimeout(() => setQuery(text.trim()), 500); return () => clearTimeout(id) }, [text])

  const load = async (offset: number) => {
    const mine = ++seq.current
    setLoading(true); setError(null)
    try {
      const page = await api.SearchSkins(query, order === 'trending', offset)
      if (mine !== seq.current) return
      // Trending moves while you page, so a skin can come back on the next page.
      setFound((old) => { const had = offset ? old ?? [] : []; return [...had, ...page.skins.filter((k) => !had.some((h) => h.hash === k.hash))] })
      if (!offset) setPlayer(page.player ? { name: page.player, skins: page.playerSkins } : null)
      setNext(page.next)
    } catch (e) { if (mine === seq.current) setError(messageOf(e)) } finally { if (mine === seq.current) setLoading(false) }
  }
  useEffect(() => { setFound(null); setPlayer(null); load(0); return () => { seq.current++ } }, [query, order]) // eslint-disable-line react-hooks/exhaustive-deps

  const pick = async (k: GallerySkin) => { setPicking(k.hash); try { await onPick(k) } finally { setPicking('') } }

  const card = (k: GallerySkin) => (
    <button key={k.hash} type="button" disabled={picking !== ''} aria-busy={picking === k.hash} title={s.pick} onClick={() => pick(k)}
      className="panel panel-hover flex flex-col gap-2 p-3 text-left cursor-pointer disabled:cursor-progress">
      <span className="well relative flex items-center justify-center h-32">
        <img src={k.image} alt="" loading="lazy" decoding="async" className="h-28 w-28 object-contain" />
        {picking === k.hash && <span className="absolute bottom-2 right-2"><Spinner /></span>}
      </span>
      <span className="w-full truncate text-sm font-bold" title={k.name}>{k.name || t.skins.models[k.model]}</span>
      <span className="flex items-center gap-1 text-xs text-muted" title={fmt(s.uses, { n: k.uses.toLocaleString(language) })}><User size={11} />{compact(k.uses, language)}</span>
    </button>
  )
  const grid = 'grid gap-5 grid-cols-[repeat(auto-fill,minmax(130px,1fr))]'

  return (
    <>
      <div className="flex items-center gap-4 flex-wrap">
        <Input className="flex-[1_1_180px]" icon={<Search />} type="search" placeholder={s.placeholder} aria-label={s.placeholder} value={text} onChange={(e) => setText(e.target.value)} />
        <SegmentedControl aria-label={t.search.sortBy} options={(['trending', 'used'] as const).map((v) => ({ value: v, label: s.orders[v] }))} value={order} onChange={setOrder} />
      </div>
      {error && <ErrorMessage message={error} action={<Button variant="secondary" size="sm" onClick={() => load(found ? next : 0)}>{s.retry}</Button>} />}
      {/* Padded so the cards' lines are not clipped by the scroll box. */}
      <div className="flex-1 min-h-0 overflow-y-auto -mx-3 px-3 py-2 flex flex-col gap-5" aria-busy={loading}>
        {player && (
          <section className="flex flex-col gap-3" aria-label={fmt(s.playerSkins, { name: player.name })}>
            <h6 className="m-0">{fmt(s.playerSkins, { name: player.name })}</h6>
            <div className={grid}>{player.skins.map(card)}</div>
          </section>
        )}
        {player && !!found?.length && <h6 className="m-0">{fmt(s.tagged, { text: query })}</h6>}
        {found?.length === 0 && !player && !loading && !next && <Empty icon="ender_eye">{s.empty}</Empty>}
        <div className={grid}>
          {found?.map(card)}
          {!found && !error && Array.from({ length: 12 }, (_, n) => <div key={n} aria-hidden className="skeleton h-48" />)}
        </div>
        {found && next > 0 && <Button variant="secondary" className="self-center" loading={loading} onClick={() => load(next)}>{s.more}</Button>}
      </div>
      <p className="m-0 text-xs text-muted">{s.source} <button type="button" className="link hover:text-text" onClick={() => openExternal('https://laby.net/skins')}>laby.net</button></p>
    </>
  )
}
