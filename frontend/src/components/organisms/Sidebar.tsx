import type { ReactNode } from 'react'
import { iconURL } from '../../assets'
import { Brush, Cube, Package, Pencil, Play, Plus, ServerIcon, Shirt, Tiles } from '../atoms/icons'
import Button from '../atoms/Button'
import SegmentedControl from '../molecules/SegmentedControl'
import { useApp } from '../../state'
import { modeOf, pageOf, readPlace, type Mode, type Page } from '../../utils/modes'
import AccountMenu from './AccountMenu'
import Activity from './Activity'

/** The shell's left column: the Play | Develop switch, the page's "new" action, the mode's pages, then the Activity tray
 *  and the profile pinned to the bottom. It folds to an icon rail (labels hidden, every item
 *  keeps its tooltip) below 1000px, or with the toggle in the title bar. */
export default function Sidebar() {
  const { t, screen, go, nickname } = useApp()
  const current = pageOf(screen), mode = modeOf(screen)
  const creating = screen.name === 'create' || screen.name === 'skinEditor'
  const make = current === 'servers' ? { label: t.servers.new, go: () => go({ name: 'create', server: true }) }
    : current === 'skins' ? { label: t.skins.new, go: () => go({ name: 'skinEditor' }) }
    : current === 'development' ? { label: t.dev.new, go: () => go({ name: 'development', create: Date.now() }) }
    : current === 'models' ? { label: t.models.new, go: () => go({ name: 'models', create: Date.now() }) }
    : current === 'mods' ? { label: t.mods.new, go: () => go({ name: 'mods', create: Date.now() }) }
    : { label: t.nav.newInstance, go: () => go({ name: 'create' }) }
  // No page: planned (docs/developer-mode), shown so the player knows what is coming.
  const items: { page?: Page; label: string; icon: ReactNode }[] = mode === 'play' ? [
    { page: 'dashboard', label: t.nav.dashboard, icon: <Cube /> },
    { page: 'servers', label: t.nav.servers, icon: <ServerIcon /> },
    { page: 'skins', label: t.nav.skins, icon: <Shirt /> },
    { page: 'search', label: t.nav.search, icon: <Package /> },
  ] : [
    { page: 'development', label: t.dev.packs, icon: <Brush size={18} /> },
    { page: 'models', label: t.nav.models, icon: <Cube /> },
    { label: t.nav.guis, icon: <Tiles size={18} /> },
    { page: 'mods', label: t.nav.mods, icon: <Package /> },
  ]
  const side = (value: Mode, icon: ReactNode) => ({ value, title: t.nav[value], label: <><span className="flex">{icon}</span><span className="ml-2 truncate rail:hidden">{t.nav[value]}</span></> })
  return (
    <aside className="sidebar relative flex flex-col gap-5 min-h-0 pt-5 pb-9 px-3 bg-bg/55 shadow-[inset_-2px_0_0_var(--color-line)]">
      <SegmentedControl aria-label={t.nav.mode} className="flex! flex-none -mb-1 rail:flex-col [&>button]:flex-1" value={mode} options={[side('play', <Play size={13} />), side('develop', <Pencil size={14} />)]}
        onChange={(m) => { if (m !== mode) go({ name: readPlace(nickname)[m] }) }} />
      {/* On a create page the button would only point at the page you are on: it steps aside (keeping its room, so nothing jumps). */}
      <Button variant="primary" block disabled={creating} aria-hidden={creating} tabIndex={creating ? -1 : undefined} onClick={make.go} title={make.label} className={`rail:px-0 ${creating ? 'invisible' : ''}`}>
        <span className="flex"><Plus size={15} /></span><span className="rail:hidden">{make.label}</span>
      </Button>

      <nav aria-label={t.app.name} className="flex flex-col gap-2">
        {items.map((it) => {
          const on = current === it.page
          return (
            <button key={it.label} type="button" disabled={!it.page} aria-current={on ? 'page' : undefined} title={it.page ? it.label : `${it.label} · ${t.nav.soon}`} onClick={() => it.page && go({ name: it.page })}
              className={`flex items-center gap-3 h-10 px-3 text-sm font-semibold text-left transition-colors rail:justify-center rail:px-0 ${on ? 'selected' : it.page ? 'bg-transparent text-muted cursor-pointer hover:bg-panel-2 hover:text-text' : 'bg-transparent text-muted opacity-60'}`}>
              <span className={`flex ${on ? 'text-primary-hover' : ''}`}>{it.icon}</span>
              <span className="truncate rail:hidden">{it.label}</span>
              {!it.page && <span className="tag ml-auto rail:hidden">{t.nav.soon}</span>}
            </button>
          )
        })}
      </nav>

      <div className="mt-auto flex flex-col gap-1">
        <Activity />
        <AccountMenu />
      </div>
      <div aria-hidden className="absolute inset-x-0 bottom-0 h-6 opacity-80 [image-rendering:pixelated]"
        style={{ backgroundImage: `url(${iconURL('grass_block_side')})`, backgroundSize: '32px 32px', backgroundRepeat: 'repeat-x' }} />
    </aside>
  )
}
