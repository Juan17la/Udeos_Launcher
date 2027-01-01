import { ChevronLeft } from '../atoms/icons'
import Button from '../atoms/Button'
import { useApp } from '../../state'
import { fmt } from '../../i18n/format'
import { pretty } from '../../utils/format'

/** "Back to …" over the page: returns to the exact screen the player came from (see
 *  `previous`/`back` in state), the dashboard when there is none. A fixed row
 *  rendered by the Shell outside the page's scroller, so it never moves or
 *  scrolls with the content; the page's own padding starts under it. `inner` aligns the
 *  button (the create form lines it up with its centred column). */
export default function BackButton({ inner = '' }: { inner?: string }) {
  const { t, previous, back, instances, servers } = useApp()
  const name = (() => {
    switch (previous?.name) {
      case 'search': return t.nav.search
      case 'ai': return t.ai.ask
      case 'create': return previous.server ? t.servers.create.title : t.create.title
      case 'servers': return t.nav.servers
      case 'skins': return t.nav.skins
      case 'development': return t.dev.packs
      case 'models': return t.nav.models
      case 'mods': return t.nav.mods
      case 'guis': return t.nav.guis
      case 'modEditor': return t.mods.thisMod
      case 'packEditor': return !previous.texture ? t.dev.textures : previous.texture === 'pack.png' ? t.dev.icon : pretty(previous.texture)
      case 'server': return servers.find((s) => s.id === previous.id)?.name ?? t.nav.servers
      case 'instance': return instances.find((i) => i.id === previous.id)?.name ?? t.nav.dashboard
      case 'detail': return previous.result.title
      default: return t.nav.dashboard
    }
  })()
  return (
    <div className={`backrow shrink-0 h-14 px-8 flex items-center ${inner}`}>
      <Button variant="ghost" size="sm" className="-ml-2 text-muted hover:text-text" onClick={back}><ChevronLeft /> <span className="truncate max-w-80">{fmt(t.common.back, { name })}</span></Button>
    </div>
  )
}
