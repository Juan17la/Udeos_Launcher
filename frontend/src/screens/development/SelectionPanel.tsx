import { useEffect, useRef, useState } from 'react'
import Button from '../../components/atoms/Button'
import { Bucket, Checker } from '../../components/atoms/icons'
import { useApp } from '../../state'
import { invert, lowRes, resizeMask, seeThrough, type Doc } from '../../utils/pixels'
import { Slider } from './ToolPanel'
import type { Painter } from './usePainter'
import type { OpenTexture } from './useTexture'

/** What can be done with the selected area. Always over the inspector's tabs, so it is there however the area was selected. */
export default function SelectionPanel({ painter, tex }: { painter: Painter; tex: OpenTexture }) {
  const { t } = useApp()
  const e = t.dev.editor, s = e.selected, { sel, setSel } = painter
  const [amount, setAmount] = useState(0)
  // The slider always starts from the picture as it was, so it can be turned back down.
  const from = useRef<{ doc: Doc; made: Doc | null } | null>(null)
  const quick = useRef<Doc | null>(null)
  useEffect(() => { from.current = null; quick.current = null; setAmount(0) }, [sel])
  const start = () => {
    const base = tex.base()!
    if (!from.current || from.current.made !== base) { from.current = { doc: base, made: base }; quick.current = null }
    return from.current
  }
  const slide = (n: number) => {
    const { doc } = start()
    quick.current ??= lowRes(doc, 1024)
    setAmount(n); tex.live(seeThrough(quick.current, resizeMask(sel, doc, quick.current), n / 100))
  }
  const apply = (n: number) => { const f = start(); f.made = seeThrough(f.doc, sel, n / 100); setAmount(n); tex.commit(f.made) }
  return (
    <section className="flex-none flex flex-col gap-2.5 p-3 bg-panel-2 edged" aria-label={s.title}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-bold">{s.title}</span>
        <Button variant="ghost" size="sm" className="h-6! px-1.5! text-xs! text-muted" title={`${e.deselect} (Ctrl+D)`} onClick={() => setSel(null)}>{e.deselect}</Button>
      </div>
      <Button size="sm" variant="secondary" block onClick={() => apply(100)}><Checker size={14} />{s.clear}</Button>
      <Slider label={s.amount} value={amount} min={0} max={100} unit="%" onChange={slide} onDone={() => { if (quick.current) apply(amount) }} />
      <div className="grid grid-cols-2 gap-2.5">
        <Button size="sm" variant="idle" className="px-1.5!" title={s.fill} onClick={painter.fillSelection}><Bucket size={13} />{e.families.fill}</Button>
        <Button size="sm" variant="idle" className="px-2!" onClick={() => setSel(invert(sel, tex.doc!.w * tex.doc!.h))}>{e.invert}</Button>
      </div>
    </section>
  )
}
