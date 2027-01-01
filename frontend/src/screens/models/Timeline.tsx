import { useRef, useState } from 'react'
import Button from '../../components/atoms/Button'
import { Play, Stop } from '../../components/atoms/icons'
import { useSignal, type Signal } from '../../hooks/useSignal'
import { useApp } from '../../state'
import { fmt } from '../../i18n/format'
import { landing, momentsOf, TICK } from '../../utils/mob'
import type { Animation, Model } from '../../utils/model'

/** The room at both ends of a row, so the first and last moments are not cut: half of the slider's knob. */
const EDGE = 8
const at = (t: number, a: Animation) => `calc(${EDGE}px + (100% - ${EDGE * 2}px) * ${Math.min(1, t / a.seconds)})`

/** An animation over time: a row for each group, with a mark at every moment it has a pose. */
export default function Timeline({ model, animation: a, group, time, playing, onPlay, onGroup, onMove, onRemove }: {
  model: Model; animation: Animation; group?: number; time: Signal<number>; playing: boolean; onPlay: (on: boolean) => void; onGroup: (id: number) => void
  onMove: (group: number, from: number, to: number) => void; onRemove: (group: number, t: number) => void
}) {
  const { t } = useApp()
  const m = t.models.editor.animate, groups = model.groups.filter((g) => model.cubes.some((c) => c.group === g.id))
  return (
    <section className="panel flex-none p-2.5" aria-label={m.timeline}><div className="max-h-44 overflow-y-auto overflow-x-hidden">
      <div className="sticky top-0 z-1 flex items-center gap-3 pb-1.5 bg-panel">
        <span className="flex-none w-32 flex items-center gap-2">
          <Button size="sm" square variant="primary" title={`${playing ? m.stop : m.play} (${m.space})`} aria-label={playing ? m.stop : m.play} onClick={() => onPlay(!playing)}>{playing ? <Stop size={12} /> : <Play size={12} />}</Button>
          <Clock time={time} />
        </span>
        <Scrub time={time} animation={a} onGrab={() => onPlay(false)} />
      </div>
      <ul className="m-0 p-0 list-none">
        {groups.map((g) => <li key={g.id} className={`flex items-center gap-3 h-7 ${group === g.id ? 'bg-idle' : ''}`}>
          <button type="button" aria-pressed={group === g.id} onClick={() => onGroup(g.id)} className="flex-none w-32 h-full px-2 text-left text-[12.5px] truncate bg-transparent cursor-pointer hover:text-primary-hover">{g.name}</button>
          <div className="relative flex-1 h-full shadow-[inset_0_-1px_0_var(--color-line)]">
            <Head time={time} animation={a} />
            {/* By its place among them, which moving does not change: the keyboard stays on it. */}
            {momentsOf(a, g.id).map((k, i) => <Mark key={i} t={k} animation={a} land={(to) => landing(a, g.id, k, to)} label={fmt(m.moment, { name: g.name, t: k })} onPick={() => { onPlay(false); onGroup(g.id); time.set(k) }} onMove={(to) => { onMove(g.id, k, to); time.set(to) }} onRemove={() => onRemove(g.id, k)} />)}
          </div>
        </li>)}
        {!groups.length && <li className="py-1 text-xs text-muted">{m.noGroups}</li>}
      </ul>
    </div></section>
  )
}

const Clock = ({ time }: { time: Signal<number> }) => <span className="font-mono text-xs text-muted">{useSignal(time).toFixed(2)} s</span>
const Head = ({ time, animation }: { time: Signal<number>; animation: Animation }) => { const now = useSignal(time); return <span aria-hidden className="absolute top-0 bottom-0 w-0.5 -ml-px bg-primary-hover pointer-events-none" style={{ left: at(now, animation) }} /> }
function Scrub({ time, animation: a, onGrab }: { time: Signal<number>; animation: Animation; onGrab: () => void }) {
  const { t } = useApp()
  return <input type="range" className="slider flex-1 m-0" aria-label={t.models.editor.animate.now} min={0} max={a.seconds} step={TICK} value={useSignal(time)} onPointerDown={onGrab} onChange={(e) => { onGrab(); time.set(Number(e.target.value)) }} />
}

/** One moment of a group: click to go there, drag or use the arrow keys to move it. */
function Mark({ t, animation: a, land, label, onPick, onMove, onRemove }: { t: number; animation: Animation; /** Where it can go, for a moment it is taken to. */ land: (to: number) => number; label: string; onPick: () => void; onMove: (to: number) => void; onRemove: () => void }) {
  const from = useRef<{ x: number; width: number } | null>(null), [to, setTo] = useState<number | null>(null)
  const near = (x: number) => land(t + ((x - from.current!.x) / from.current!.width) * a.seconds)
  return (
    <button type="button" title={label} aria-label={label} style={{ left: at(to ?? t, a) }} className="absolute top-1/2 w-3 h-3 -ml-1.5 -mt-1.5 rotate-45 bg-gold cursor-pointer touch-none hover:bg-text after:absolute after:-inset-1.5 after:content-['']"
      onPointerDown={(e) => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); from.current = { x: e.clientX, width: e.currentTarget.parentElement!.clientWidth - EDGE * 2 }; onPick() }}
      onPointerMove={(e) => { if (from.current) setTo(near(e.clientX)) }}
      onPointerUp={(e) => { if (!from.current) return; const next = near(e.clientX); from.current = null; setTo(null); if (Math.abs(next - t) > TICK / 2) onMove(next) }}
      onPointerCancel={() => { from.current = null; setTo(null) }}
      onKeyDown={(e) => {
        const by = e.key === 'ArrowLeft' ? -TICK : e.key === 'ArrowRight' ? TICK : 0
        if (by) { e.preventDefault(); e.stopPropagation(); const next = land(t + by); if (next !== t) onMove(next) }
        else if (e.key === 'Enter') { e.preventDefault(); onPick() }
        else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); e.stopPropagation(); onRemove() }
      }} />
  )
}
