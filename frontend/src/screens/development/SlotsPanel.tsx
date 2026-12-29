import { useRef, type CSSProperties } from 'react'
import Button from '../../components/atoms/Button'
import { Checkbox } from '../../components/atoms/Field'
import { Repeat } from '../../components/atoms/icons'
import SegmentedControl from '../../components/molecules/SegmentedControl'
import { useApp } from '../../state'
import { fmt } from '../../i18n/format'
import { isSlot, maskOfZone, type Box, type GuiTemplate, type ZoneName } from '../../utils/guiTemplates'
import { lowRes, toHex, type Doc, type Mask } from '../../utils/pixels'
import { dressSlots, LOOKS, shades, slotBoxes, type SlotLook } from '../../utils/slots'
import Fold from './Fold'
import { Slider } from './ToolPanel'
import type { Painter } from './usePainter'
import type { OpenTexture } from './useTexture'

type Part = ZoneName | 'background'

/** The parts of a screen by name, and how its slots look: of all of them, or of the selected ones. */
export default function SlotsPanel({ template, painter, tex, look, onLook, onWorn, same: again, frame, onFrame, onEdit }: {
  template: GuiTemplate; painter: Painter; tex: OpenTexture; look: SlotLook; onLook: (l: SlotLook) => void
  /** These slots got this look for good. */ onWorn: (boxes: Box[], l: SlotLook) => void; /** Gives this screen the slots of the others, once there are some. */ same?: () => void
  frame: boolean; onFrame: (on: boolean) => void; /** Shows the picture being edited instead of the game's view. */ onEdit: () => void
}) {
  const { t } = useApp()
  const e = t.dev.editor, s = e.slots, { sel, setSel } = painter, doc = tex.doc!
  const picked = useRef<{ name: Part; sel: Mask } | null>(null)
  const names = (slot: boolean) => [...new Set(template.zones.filter((z) => isSlot(z) === slot).map((z) => z.name))]
  const parts: Part[] = [...(template.w < 256 ? ['background' as const] : []), ...names(false)]
  const boxes = slotBoxes(template, sel, doc.w), total = slotBoxes(template, null, doc.w).length

  // Looks are tried one after another: each starts from the picture as it was before the first.
  const from = useRef<{ sel: Mask; doc: Doc; made: Doc; quick?: Doc } | null>(null)
  const ours = (d: Doc) => (from.current?.sel === sel && from.current.made === d ? from.current : null), worn = !!ours(doc) && doc !== from.current?.doc
  const start = () => { const base = tex.base()!; return ours(base) ?? (from.current = { sel, doc: base, made: base }) }
  const wear = (l: SlotLook) => { const f = start(); onLook(l); f.made = dressSlots(f.doc, boxes, l, s.layer); tex.commit(f.made); onWorn(boxes, l) }
  const slide = (l: SlotLook) => { const f = start(); onLook(l); f.quick ??= lowRes(f.doc, 1024); tex.live(dressSlots(f.quick, boxes, l, s.layer)) }

  const pick = (name: Part) => { const m = maskOfZone(template, name, doc.w, doc.h, doc.w / 256, frame); picked.current = { name, sel: m }; onEdit(); setSel(m) }
  const chip = (label: string, on: boolean, run: () => void) => (
    <button key={label} type="button" aria-pressed={on} onClick={run} className={`h-7 px-2.5 text-xs font-semibold edged cursor-pointer ${on ? 'selected' : 'bg-panel-2 hover:[--edge:var(--color-primary)]'}`}>{label}</button>
  )
  const chips = (list: Part[]) => list.map((n) => chip(t.dev.zones[n], !!sel && picked.current?.name === n && picked.current.sel === sel, () => pick(n)))
  const color = (label: string, value: string, run: (c: string) => void) => (
    <label className="flex items-center justify-between gap-2 text-[13px] cursor-pointer">{label}
      <span className="flex items-center gap-2.5"><span className="font-mono text-xs text-muted">{value}</span><input type="color" value={value} onChange={(ev) => run(ev.target.value)} className="w-9 h-7 p-0.5 bg-idle edged cursor-pointer" /></span>
    </label>
  )
  const same = (l: SlotLook) => worn && (['fill', 'opacity', 'edge', 'line'] as const).every((k) => l[k] === look[k]) && !l.hole === !look.hole
  const others = <div className="flex flex-col gap-2.5"><p className="m-0 text-xs text-muted">{e.partsHint}</p><div className="flex flex-wrap gap-2 p-0.5">{chips(parts)}</div></div>
  return (
    <div className="flex flex-col gap-4">
      {total > 0 && <>
        <div className="flex flex-col gap-2.5">
          <div><h4 className="mb-1 text-[15px]!">{s.edit}</h4><p className="m-0 text-xs text-muted">{s.hint}</p></div>
          {again && <Button size="sm" variant="secondary" block className="px-1!" title={s.againHint} onClick={again}><Repeat size={14} />{s.again}</Button>}
          <div className="flex flex-wrap gap-2 p-0.5">{chip(s.all, !sel, () => { onEdit(); setSel(null) })}{chips(names(true))}</div>
        </div>
        {boxes.length > 0 && (
          <div className="flex flex-col gap-3">
            <h4 className="m-0 text-[13px]!">{boxes.length === total ? s.lookAll : boxes.length === 1 ? s.lookOne : fmt(s.lookSome, { n: boxes.length })}</h4>
            <div className="grid grid-cols-3 gap-2.5 p-0.5">
              {(Object.keys(LOOKS) as (keyof typeof LOOKS)[]).map((k) => (
                <button key={k} type="button" title={s.looksHint[k]} aria-pressed={same(LOOKS[k])} onClick={() => wear(LOOKS[k])}
                  className={`flex flex-col items-center gap-1.5 px-1 pt-2 pb-1.5 text-[11px] font-semibold edged cursor-pointer ${same(LOOKS[k]) ? 'selected' : 'bg-panel-2 hover:[--edge:var(--color-primary)]'}`}>
                  <Sample look={LOOKS[k]} /><span className="max-w-full truncate">{s.looks[k]}</span>
                </button>
              ))}
            </div>
            {!(worn && look.hole) && <Fold name="slotLook" title={s.adjust}><div className="flex flex-col gap-3">
              {color(e.color, look.fill, (fill) => wear({ ...look, fill, opacity: look.opacity || 1, hole: false }))}
              <Slider label={e.opacity} value={Math.round(look.opacity * 100)} min={0} max={100} unit="%" onChange={(n) => slide({ ...look, opacity: n / 100, hole: false })} onDone={() => { if (from.current?.quick) wear(look) }} />
              <div className="flex flex-col gap-1.5">
                <span className="text-[13px]">{s.edge}</span>
                <SegmentedControl className="[&>button]:flex-1 [&>button]:px-1!" aria-label={s.edge} value={look.edge} onChange={(edge) => wear({ ...look, edge, hole: false })} options={(['raised', 'line', 'none'] as const).map((v) => ({ value: v, label: s.edges[v] }))} />
              </div>
              {look.edge === 'line' && color(s.line, look.line, (line) => wear({ ...look, line }))}
            </div></Fold>}
            <p className="m-0 text-xs text-muted">{s.fixed}</p>
          </div>
        )}
      </>}
      {total === 0 ? others : <Fold name="parts" closed title={s.others}>
        {parts.length > 0 && others}
        <Checkbox className="mt-3 text-[13px]! gap-2!" label={e.frame} checked={frame} onChange={(ev) => onFrame(ev.target.checked)} />
      </Fold>}
    </div>
  )
}

/** A look on a slot in small, over something that shows how see-through it is. */
export function Sample({ look }: { look: SlotLook }) {
  const [dark, light] = shades(look.fill).map(toHex), line = look.edge === 'line' ? look.line : 'transparent'
  const style: CSSProperties = look.edge === 'raised' ? { borderColor: `${dark} ${light} ${light} ${dark}` } : { borderColor: line }
  return (
    <span aria-hidden className={`flex p-1.5 ${look.hole ? 'bg-[linear-gradient(#5b86c9_55%,#5f9a45_55%)]' : 'bg-[#c6c6c6] bg-[linear-gradient(135deg,#c6c6c6_50%,#7a86b8_50%)]'}`}>
      <span className="w-6 h-6 border-2" style={{ ...style, background: `color-mix(in srgb, ${look.fill} ${look.opacity * 100}%, transparent)`, backgroundClip: 'padding-box' }} />
    </span>
  )
}
