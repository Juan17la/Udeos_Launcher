import { useEffect } from 'react'
import Logo from '../atoms/Logo'
import { SidebarIcon } from '../atoms/icons'
import { BarButton, grip, MAC, useMaximised, WindowButtons } from '../molecules/WindowBar'
import { inWails } from '../../api/bridge'
import { useRemembered } from '../../hooks/useRemembered'
import { useApp } from '../../state'

/** The launcher's own title bar, in the theme's colours, in place of the system's: sidebar
 *  toggle, brand, and minimize / maximize / close (main.go opens the window without a frame). The whole bar
 *  moves the window and a double click maximizes it. macOS keeps its own traffic lights, so
 *  there the bar only leaves them room. */
export default function TitleBar() {
  const { t, screen, ready } = useApp()
  // Painting a texture needs the room: there the sidebar starts folded, and has a choice of its own.
  const pages = useRemembered('udeos.sideRail', false), painting = useRemembered('udeos.editor.sideRail', true)
  const [rail, setRail] = (screen.name === 'packEditor' && screen.texture) || screen.name === 'modelEditor' ? painting : pages
  const max = useMaximised()
  // On <html>, so the --side-w token and the `rail:` variant (tokens.css) follow it.
  useEffect(() => {
    document.documentElement.toggleAttribute('data-rail', rail)
  }, [rail])
  return (
    <header {...grip} className={`titlebar flex items-center bg-tag-gray shadow-[inset_0_-2px_0_var(--color-line)] pb-0.5 ${MAC ? 'pl-20' : ''}`}>
      {ready && screen.name !== 'login' && (
        // Below 1000px the rail is forced, so the toggle would do nothing: it hides.
        <span className="flex h-full w-17 justify-center max-[1000px]:hidden">
          <BarButton label={rail ? t.nav.expand : t.nav.collapse} run={() => setRail(!rail)}><SidebarIcon size={18} /></BarButton>
        </span>
      )}
      {/* The welcome page carries the logo itself, larger. */}
      {screen.name !== 'login' && (
        <span className="flex items-center gap-2 max-[1000px]:pl-4">
          <Logo size={24} />
          <span className="font-display text-[17px] leading-none whitespace-nowrap">{t.app.name}</span>
        </span>
      )}
      <WindowButtons />
      {/* Without a system frame nothing separates the window from what is behind it. */}
      {inWails && !MAC && !max && <span aria-hidden className="fixed inset-0 z-9999 pointer-events-none shadow-[inset_0_0_0_1px_var(--color-edge)]" />}
    </header>
  )
}
