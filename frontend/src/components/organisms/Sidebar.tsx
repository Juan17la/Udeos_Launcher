import type { ReactNode } from 'react'
import { iconURL } from '../../assets'
import { Brush, Cube, Package, Plus, ServerIcon, Shirt } from '../atoms/icons'
import Button from '../atoms/Button'
import { useApp } from '../../state'
import AccountMenu from './AccountMenu'
import Activity from './Activity'

type Page = 'dashboard' | 'servers' | 'skins' | 'search' | 'development'

/** The shell's left column: the page's "new" action, the five pages, then the Activity tray
 *  and the profile pinned to the bottom. It folds to an icon rail (labels hidden, every item
 *  keeps its tooltip) below 1000px, or with the toggle in the title bar. */
export default function Sidebar() {
  const { t, screen, go } = useApp()
  // Which item is lit: Addons also covers a project's Details page and the advisor, Servers a server's page, Skins and Development their editors; create lights the list it adds to, an instance page lights none.
  const current = screen.name === 'detail' || screen.name === 'ai' ? 'search' : screen.name === 'server' ? 'servers' : screen.name === 'skinEditor' ? 'skins' : screen.name === 'packEditor' ? 'development'
    : screen.name === 'create' ? (screen.server ? 'servers' : 'dashboard')
    : screen.name === 'dashboard' || screen.name === 'search' || screen.name === 'servers' || screen.name === 'skins' || screen.name === 'development' ? screen.name : ''
  const creating = screen.name === 'create' || screen.name === 'skinEditor'
  const make = current === 'servers' ? { label: t.servers.new, go: () => go({ name: 'create', server: true }) }
    : current === 'skins' ? { label: t.skins.new, go: () => go({ name: 'skinEditor' }) }
    : current === 'development' ? { label: t.dev.new, go: () => go({ name: 'development', create: Date.now() }) }
    : { label: t.nav.newInstance, go: () => go({ name: 'create' }) }
  const items: { page: Page; label: string; icon: ReactNode }[] = [
    { page: 'dashboard', label: t.nav.dashboard, icon: <Cube /> },
    { page: 'servers', label: t.nav.servers, icon: <ServerIcon /> },
    { page: 'skins', label: t.nav.skins, icon: <Shirt /> },
    { page: 'search', label: t.nav.search, icon: <Package /> },
    { page: 'development', label: t.nav.development, icon: <Brush size={18} /> },
  ]
  return (
    <aside className="sidebar relative flex flex-col gap-5 min-h-0 pt-5 pb-9 px-3 bg-bg/55 shadow-[inset_-2px_0_0_var(--color-line)]">
      {/* On a create page the button would only point at the page you are on: it steps aside (keeping its room, so nothing jumps). */}
      <Button variant="primary" block disabled={creating} aria-hidden={creating} tabIndex={creating ? -1 : undefined} onClick={make.go} title={make.label} className={`rail:px-0 ${creating ? 'invisible' : ''}`}>
        <span className="flex"><Plus size={15} /></span><span className="rail:hidden">{make.label}</span>
      </Button>

      <nav aria-label={t.app.name} className="flex flex-col gap-2">
        {items.map((it) => {
          const on = current === it.page
          return (
            <button key={it.page} type="button" aria-current={on ? 'page' : undefined} title={it.label} onClick={() => go({ name: it.page })}
              className={`flex items-center gap-3 h-10 px-3 cursor-pointer text-sm font-semibold text-left transition-colors rail:justify-center rail:px-0 ${on ? 'selected' : 'bg-transparent text-muted hover:bg-panel-2 hover:text-text'}`}>
              <span className={`flex ${on ? 'text-primary-hover' : ''}`}>{it.icon}</span>
              <span className="truncate rail:hidden">{it.label}</span>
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
