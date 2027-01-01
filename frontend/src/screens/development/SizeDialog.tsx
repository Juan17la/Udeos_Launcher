import { useEffect, useState } from 'react'
import { api } from '../../api/bridge'
import Button from '../../components/atoms/Button'
import { Input, Label } from '../../components/atoms/Field'
import Dialog from '../../components/molecules/Dialog'
import { useApp } from '../../state'
import { fmt } from '../../i18n/format'
import { readPicture } from '../../utils/picture'

const MAX = 4096

/** A texture's size: Minecraft's own times 1 to 32, or any width. The proportions stay, as the game needs them. */
export default function SizeDialog({ pack, path, w, h, onPick, onClose }: { pack: string; path: string; w: number; h: number; onPick: (w: number, h: number) => void; onClose: () => void }) {
  const { t } = useApp()
  const e = t.dev.editor
  const [own, setOwn] = useState<{ w: number; h: number } | null>(null)
  const [width, setWidth] = useState(String(w))
  useEffect(() => { api.GetTexture(pack, path, true).then((f) => readPicture(f.png)).then(setOwn).catch(() => {}) }, [pack, path])
  const base = own ?? { w, h }, n = Number(width), ok = Number.isInteger(n) && n >= 1 && n <= MAX && (n * base.h) / base.w <= MAX * 4
  const height = Math.max(1, Math.round((n * base.h) / base.w))
  return (
    <Dialog title={e.sizeTitle} width={480} onClose={onClose} actions={<>
      <Button variant="idle" onClick={onClose}>{t.common.cancel}</Button>
      <Button variant="primary" disabled={!ok} onClick={() => onPick(n, height)}>{e.apply}</Button>
    </>}>
      <div className="flex flex-col gap-4">
        <p className="m-0 text-muted">{e.sizeBody}</p>
        <div className="grid grid-cols-3 gap-3">
          {[1, 2, 4, 8, 16, 32].filter((k) => base.w * k <= MAX).map((k) => (
            <button key={k} type="button" aria-pressed={n === base.w * k} onClick={() => setWidth(String(base.w * k))}
              className={`flex flex-col items-center gap-0.5 py-2 edged cursor-pointer ${n === base.w * k ? 'selected' : 'bg-panel-2 hover:[--edge:var(--color-primary)]'}`}>
              <span className="font-mono font-semibold">{base.w * k}×{base.h * k}</span>
              <span className="text-[11px] text-muted">{k === 1 ? e.sizeOriginal : `${k}×`}</span>
            </button>
          ))}
        </div>
        <div>
          <Label htmlFor="tex-width">{e.width}</Label>
          <div className="flex items-center gap-3">
            <Input id="tex-width" className="w-32!" inputMode="numeric" value={width} onChange={(ev) => setWidth(ev.target.value.replace(/\D/g, ''))} />
            <span className="font-mono text-muted">{ok ? `${n}×${height}` : fmt(e.sizeRange, { min: 1, max: MAX })}</span>
          </div>
        </div>
      </div>
    </Dialog>
  )
}
