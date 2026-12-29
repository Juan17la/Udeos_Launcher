import { useEffect, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import Logo from '../atoms/Logo'
import { SidebarIcon } from '../atoms/icons'
import { appWindow, inWails } from '../../api/bridge'
import { useRemembered } from '../../hooks/useRemembered'
import { useApp } from '../../state'

const MAC = /Mac/.test(navigator.platform)
/** Wails reads this property on mousedown to move the window; it inherits, so buttons opt out. */
const drag = (v: 'drag' | 'no-drag') => ({ ['--wails-draggable' as string]: v }) as CSSProperties

/** Window glyphs on a 10×10 grid with 2px strokes, the pixel every edge in the launcher is drawn with. */
const Glyph = ({ d }: { d: string }) => <svg aria-hidden width="10" height="10" viewBox="0 0 10 10" shapeRendering="crispEdges" fill="currentColor"><path fillRule="evenodd" d={d} /></svg>
const MINIMIZE = 'M0 8h10v2H0z'
const MAXIMIZE = 'M0 0h10v10H0zM2 2v6h6V2z'
const RESTORE = 'M0 3h7v7H0zM2 5v3h3V5zM3 0h7v7H8V2H3z'
const CLOSE = 'M0 0h2v2h2v2h2V2h2V0h2v2H8v2H6v2h2v2h2v2H8V8H6V6H4v2H2v2H0V8h2V6h2V4H2V2H0z'

/** The launcher's own title bar, in the theme's colours, in place of the system's: sidebar
 *  toggle, brand, and minimize / maximize / close (main.go opens the window without a frame). The whole bar
 *  moves the window and a double click maximizes it. macOS keeps its own traffic lights, so
 *  there the bar only leaves them room. */
export default function TitleBar() {
  const { t, screen, ready } = useApp()
  // Painting a texture needs the room: there the sidebar starts folded, and has a choice of its own.
  const pages = useRemembered('udeos.sideRail', false), painting = useRemembered('udeos.editor.sideRail', true)
  const [rail, setRail] = (screen.name === 'packEditor' && screen.texture) || screen.name === 'modelEditor' ? painting : pages
  const [max, setMax] = useState(false)
  // On <html>, so the --side-w token and the `rail:` variant (tokens.css) follow it.
  useEffect(() => {
    document.documentElement.toggleAttribute('data-rail', rail)
  }, [rail])
  useEffect(() => {
    const read = () => { appWindow.isMaximised().then(setMax) }
    read()
    window.addEventListener('resize', read)
    return () => window.removeEventListener('resize', read)
  }, [])
  const button = (label: string, glyph: ReactNode, run: () => void, hover = 'hover:bg-idle hover:text-text') => (
    <button type="button" title={label} aria-label={label} onClick={run} style={drag('no-drag')}
      className={`flex items-center justify-center w-12 h-full text-muted cursor-pointer transition-colors focus-visible:-outline-offset-2 ${hover}`}>{glyph}</button>
  )
  return (
    <header className={`titlebar flex items-center bg-tag-gray shadow-[inset_0_-2px_0_var(--color-line)] pb-0.5 ${MAC ? 'pl-20' : ''}`}
      style={drag('drag')} onDoubleClick={(e) => { if (!(e.target as Element).closest('button')) appWindow.toggleMaximise() }}>
      {ready && screen.name !== 'login' && (
        // Below 1000px the rail is forced, so the toggle would do nothing: it hides.
        <span className="flex h-full w-17 justify-center max-[1000px]:hidden">
          {button(rail ? t.nav.expand : t.nav.collapse, <SidebarIcon size={18} />, () => setRail(!rail))}
        </span>
      )}
      {/* The welcome page carries the logo itself, larger. */}
      {screen.name !== 'login' && (
        <span className="flex items-center gap-2 max-[1000px]:pl-4">
          <Logo size={24} />
          <span className="font-display text-[17px] leading-none whitespace-nowrap">{t.app.name}</span>
        </span>
      )}
      {!MAC && (
        <span className="ml-auto flex h-full">
          {button(t.nav.minimize, <Glyph d={MINIMIZE} />, appWindow.minimise)}
          {button(max ? t.nav.restore : t.nav.maximize, <Glyph d={max ? RESTORE : MAXIMIZE} />, appWindow.toggleMaximise)}
          {button(t.common.close, <Glyph d={CLOSE} />, appWindow.close, 'hover:bg-error hover:text-white')}
        </span>
      )}
      {/* Without a system frame nothing separates the window from what is behind it. */}
      {inWails && !MAC && !max && <span aria-hidden className="fixed inset-0 z-9999 pointer-events-none shadow-[inset_0_0_0_1px_var(--color-edge)]" />}
    </header>
  )
}
