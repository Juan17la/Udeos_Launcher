import { useEffect, useRef } from 'react'
import { loadImg } from '../../utils/picture'
import type { MadeGui } from '../../api/types'
import { designOf, drawGui, useGameLook } from './work'

/** A GUI drawn once, for its card. */
export default function GuiPreview({ gui, className = 'well w-full aspect-[4/3]' }: { gui: MadeGui; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null), art = useGameLook()
  useEffect(() => {
    let off = false
    Promise.all([gui.background, gui.filled].map((p) => loadImg('data:image/png;base64,' + p))).then(([background, filled]) => {
      const c = ref.current
      if (off || !c) return
      const g = c.getContext('2d')!, k = Math.min(3, Math.max(1, Math.floor(Math.min(c.width / gui.w, c.height / gui.h) * 2) / 2))
      const canvas = (img: HTMLImageElement) => { const o = document.createElement('canvas'); o.width = gui.w; o.height = gui.h; o.getContext('2d')!.drawImage(img, 0, 0); return o }
      g.clearRect(0, 0, c.width, c.height)
      drawGui(g, designOf(gui), { background: canvas(background), filled: canvas(filled) }, art, Math.round((c.width - gui.w * k) / 2), Math.round((c.height - gui.h * k) / 2), k, { values: { progress: 60 }, items: false })
    }).catch(() => {}) // a damaged one shows nothing: opening it says so
    return () => { off = true }
  }, [gui, art])
  return <canvas ref={ref} width={400} height={300} aria-hidden className={`object-contain ${className}`} />
}
