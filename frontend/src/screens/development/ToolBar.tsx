import { useEffect, useRef, type ReactNode } from 'react'
import { Bucket, ChevronLeft, ChevronRight, Cube, Eraser, ImageIcon, Move, Pencil, Pipette, SelectIcon, Square, Sun, Tiles } from '../../components/atoms/icons'
import { useRemembered } from '../../hooks/useRemembered'
import { useApp } from '../../state'
import type { Dict } from '../../i18n/en'
import type { Painter, Tool } from './usePainter'

/** The tools a beginner sees; the kinds inside one (a line, a box, a circle) are picked in the options. */
type Family = keyof Dict['dev']['editor']['families']
export const FAMILIES: { name: Family; icon: ReactNode; tools: Tool[] }[] = [
  { name: 'select', icon: <SelectIcon size={17} />, tools: ['select', 'lasso', 'wand'] }, { name: 'move', icon: <Move size={17} />, tools: ['move'] },
  { name: 'pencil', icon: <Pencil size={17} />, tools: ['pencil'] }, { name: 'eraser', icon: <Eraser size={17} />, tools: ['eraser'] },
  { name: 'fill', icon: <Bucket size={17} />, tools: ['fill', 'gradient'] }, { name: 'shapes', icon: <Square size={17} />, tools: ['line', 'rect', 'ellipse'] },
  { name: 'shade', icon: <Sun size={17} />, tools: ['lighten', 'darken'] }, { name: 'picker', icon: <Pipette size={17} />, tools: ['picker'] },
]
export const KEYS: Record<Tool, string> = { pencil: 'B', eraser: 'E', fill: 'G', picker: 'I', lighten: 'J', darken: 'K', line: 'L', gradient: 'D', rect: 'R', ellipse: 'O', select: 'M', lasso: 'Q', wand: 'W', move: 'V' }

/** What to work with: whole things first (an area, an image, the slots), then paint. What each one can do is in the options. The names fold away. */
export default function ToolBar({ painter, parts, cubes, of, onPick, onImage, onParts }: { painter: Painter; /** What is being painted. */ of?: string; /** Picking a model's cubes, instead of the tools while it is on. */ cubes?: { label: string; hint: string; on: boolean; run: () => void }; /** One more thing to do beside the tools, instead of them while it is on: the parts of a game screen, or a texture for a model's sides. */ parts: { label: string; hint: string; on: boolean } | null; onPick: () => void; onImage: () => void; onParts: () => void }) {
  const { t } = useApp()
  const e = t.dev.editor
  const [names, setNames] = useRemembered('udeos.editor.names', true)
  const nav = useRef<HTMLElement>(null)
  // What had the keyboard may be gone: the button or the picture in a list that opened this.
  useEffect(() => { const el = document.activeElement; if (!el || el === document.body || !el.getClientRects().length) nav.current!.querySelector<HTMLElement>('[aria-pressed=true]')?.focus() }, [of])
  const tile = (key: string, icon: ReactNode, label: string, title: string, run: () => void, on?: boolean) => (
    <button key={key} type="button" aria-pressed={on} aria-label={label} title={title} onClick={run}
      className={`flex-none flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors ${names ? 'w-19 h-12 [@media(max-height:680px)]:h-10 [@media(max-height:680px)]:gap-0.5' : 'w-10 h-10'} ${on ? 'selected' : 'bg-transparent hover:bg-idle'}`}>
      <span className="flex">{icon}</span>{names && <span className="max-w-full px-0.5 truncate text-[11px] leading-tight font-semibold">{label}</span>}
    </button>
  )
  const tools = (list: typeof FAMILIES) => list.map(({ name, icon, tools }) => {
    const on = !parts?.on && !cubes?.on && tools.includes(painter.tool)
    return tile(name, icon, e.families[name], `${e.what[tools[0]]} (${tools.map((x) => KEYS[x]).join(', ')})`, () => { if (!on) painter.setTool(tools[0]); onPick() }, on)
  })
  const title = (s: string) => names && <span className="[@media(max-height:680px)]:hidden pt-1 text-center text-[11px] text-muted">{s}</span>
  return (
    <nav ref={nav} className="panel p-1.5 flex flex-col overflow-y-auto [scrollbar-width:none]" aria-label={t.skins.editor.toolbar}>
      <div role="group" aria-label={e.arrange} className="flex flex-col gap-0.5">
        {title(e.arrange)}
        {tile('image', <ImageIcon size={17} />, e.image, `${e.import}. ${e.importHint}`, onImage)}
        {parts && tile('parts', <Tiles size={16} />, parts.label, parts.hint, onParts, parts.on)}
        {cubes && tile('cubes', <Cube size={17} />, cubes.label, cubes.hint, cubes.run, cubes.on)}
        {tools(FAMILIES.slice(0, 2))}
      </div>
      <hr className="w-full my-1.5 [@media(max-height:680px)]:my-0.5 h-0.5 flex-none border-0 bg-line" />
      <div role="group" aria-label={e.paint} className="flex flex-col gap-0.5">{title(e.paint)}{tools(FAMILIES.slice(2))}</div>
      <button type="button" title={names ? e.hideNames : e.showNames} aria-label={names ? e.hideNames : e.showNames} onClick={() => setNames(!names)} className="mt-auto flex-none flex items-center justify-center h-7 text-muted bg-transparent hover:bg-idle hover:text-text cursor-pointer">{names ? <ChevronLeft size={14} /> : <ChevronRight size={14} />}</button>
    </nav>
  )
}
