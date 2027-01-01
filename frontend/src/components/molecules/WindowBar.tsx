import { useEffect, useState } from 'react'
import type { CSSProperties, MouseEvent, ReactNode } from 'react'
import { appWindow } from '../../api/bridge'
import { useApp } from '../../state'

export const MAC = /Mac/.test(navigator.platform)
/** Wails reads this property on mousedown to move the window; it inherits, so buttons opt out. */
const drag = (v: 'drag' | 'no-drag') => ({ ['--wails-draggable' as string]: v }) as CSSProperties
/** For what moves the window; a double click on it maximizes. */
export const grip = { style: drag('drag'), onDoubleClick: (e: MouseEvent) => { if (!(e.target as Element).closest('button')) appWindow.toggleMaximise() } }

/** Window glyphs on a 10×10 grid with 2px strokes, the pixel every edge in the launcher is drawn with. */
const Glyph = ({ d }: { d: string }) => <svg aria-hidden width="10" height="10" viewBox="0 0 10 10" shapeRendering="crispEdges" fill="currentColor"><path fillRule="evenodd" d={d} /></svg>
const MINIMIZE = 'M0 8h10v2H0z'
const MAXIMIZE = 'M0 0h10v10H0zM2 2v6h6V2z'
const RESTORE = 'M0 3h7v7H0zM2 5v3h3V5zM3 0h7v7H8V2H3z'
const CLOSE = 'M0 0h2v2h2v2h2V2h2V0h2v2H8v2H6v2h2v2h2v2H8V8H6V6H4v2H2v2H0V8h2V6h2V4H2V2H0z'

/** A button of the title bar. over: on the dimmed bar behind a dialog, so it is light in every theme, and only for the mouse. */
export function BarButton({ label, run, hover = 'hover:bg-idle hover:text-text', over, children }: { label: string; run: () => void; hover?: string; over?: boolean; children: ReactNode }) {
  return (
    <button type="button" title={label} aria-label={label} tabIndex={over ? -1 : undefined} onClick={run} style={drag('no-drag')}
      className={`flex items-center justify-center w-12 h-full ${over ? 'text-white/85' : 'text-muted'} cursor-pointer transition-colors focus-visible:-outline-offset-2 ${hover}`}>{children}</button>
  )
}

/** Whether the window is maximized. */
export function useMaximised() {
  const [max, setMax] = useState(false)
  useEffect(() => {
    const read = () => { appWindow.isMaximised().then(setMax) }
    read()
    window.addEventListener('resize', read)
    return () => window.removeEventListener('resize', read)
  }, [])
  return max
}

/** Minimize, maximize and close, at the right end of the bar. macOS has its own traffic lights. */
export function WindowButtons({ over }: { over?: boolean }) {
  const { t } = useApp()
  const max = useMaximised()
  if (MAC) return null
  return (
    <span className="ml-auto flex h-full">
      <BarButton over={over} label={t.nav.minimize} run={appWindow.minimise}><Glyph d={MINIMIZE} /></BarButton>
      <BarButton over={over} label={max ? t.nav.restore : t.nav.maximize} run={appWindow.toggleMaximise}><Glyph d={max ? RESTORE : MAXIMIZE} /></BarButton>
      <BarButton over={over} label={t.common.close} run={appWindow.close} hover="hover:bg-error hover:text-white"><Glyph d={CLOSE} /></BarButton>
    </span>
  )
}

/** The title bar over an open dialog, which the browser makes the only thing that can be pressed:
 *  it lies exactly on the real one, moves the window and has its buttons. */
export const WindowBar = () => <div {...grip} className="fixed inset-x-0 top-0 h-(--nav-h) pb-0.5 flex"><WindowButtons over /></div>
