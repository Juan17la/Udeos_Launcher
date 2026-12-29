import { useEffect, useState } from 'react'
import { api, textureURL } from '../../api/bridge'
import { ICONS } from '../../assets'
import { canvasOf, loadImg, readPicture } from '../../utils/picture'
import type { Image } from '../../utils/pixels'
import type { GuiTemplate } from '../../utils/guiTemplates'
import type { PackTexture } from '../../api/types'

/** What the game lays over a screen: items in its slots and words in its font. */
export type GameArt = { draw: (g: CanvasRenderingContext2D, tpl: GuiTemplate, x: number, y: number, k: number) => void }

/** The game's font, tinted: a sheet of 16×16 letters, each as wide as its pixels. */
function letters(img: Image, color: [number, number, number]) {
  const cell = img.w / 16, unit = cell / 8, widths: number[] = []
  for (let c = 0; c < 256; c++) {
    let x = cell - 1
    const solid = (cx: number) => { for (let y = 0; y < cell; y++) if (img.px[(((c >> 4) * cell + y) * img.w + (c % 16) * cell + cx) * 4 + 3]) return true; return false }
    while (x >= 0 && !solid(x)) x--
    widths.push(c === 32 ? 4 : (x + 1) / unit + 1)
  }
  const px = img.px.slice()
  for (let i = 0; i < px.length; i += 4) for (let c = 0; c < 3; c++) px[i + c] = (px[i + c] * color[c]) / 255
  return { sheet: canvasOf({ ...img, px }), cell, widths }
}

/** Loads what `template` needs from the pack itself, so its own items and font show too. null until then. */
export function useGameArt(pack: string, textures: PackTexture[] | null, template: GuiTemplate | null, wanted: boolean, stamp: string | number): GameArt | null {
  const [art, setArt] = useState<GameArt | null>(null)
  useEffect(() => {
    if (!wanted || !template || !textures) return
    let off = false
    const names = [...new Set(template.zones.flatMap((z) => z.items ?? []).filter(Boolean))]
    const load = async () => {
      const items = new Map<string, HTMLImageElement>()
      await Promise.all(names.map(async (n) => {
        const path = textures.find((x) => x.path.endsWith(`/textures/item/${n}.png`) || x.path.endsWith(`/textures/items/${n}.png`))?.path
        // Items renamed over the years fall back to the launcher's own icon, or an empty slot.
        const src = path ? textureURL(pack, path, stamp) : ICONS[n]
        const img = src && await loadImg(src).catch(() => null)
        if (img) items.set(n, img)
      }))
      const font = textures.find((x) => x.path.endsWith('/textures/font/ascii.png'))?.path
      const text = font && await api.GetTexture(pack, font, false).then((f) => readPicture(f.png)).then((img) => letters(img, [64, 64, 64])).catch(() => null)
      if (off) return
      setArt({ draw: (g, tpl, x, y, k) => {
        for (const z of tpl.zones) z.items?.forEach((n, i) => {
          const img = items.get(n)
          if (img) g.drawImage(img, 0, 0, img.width, Math.min(img.width, img.height), x + (z.x + (i % z.cols) * z.step) * k, y + (z.y + Math.floor(i / z.cols) * z.step) * k, 16 * k, 16 * k)
        })
        if (text) for (const w of tpl.title ?? []) {
          const codes = [...w.text].map((c) => c.charCodeAt(0) & 255)
          let at = w.x - (w.center ? codes.reduce((n, c) => n + text.widths[c], 0) / 2 : 0)
          for (const c of codes) { g.drawImage(text.sheet, (c % 16) * text.cell, (c >> 4) * text.cell, text.cell, text.cell, x + at * k, y + w.y * k, 8 * k, 8 * k); at += text.widths[c] }
        }
      } })
    }
    load()
    return () => { off = true }
  }, [pack, textures, template, wanted, stamp])
  return art
}
