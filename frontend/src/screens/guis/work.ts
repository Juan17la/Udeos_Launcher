import { useEffect, useMemo, useState } from 'react'
import { api, gameTextureURL } from '../../api/bridge'
import { barPart, cellsOf, render, type Gui, type Piece } from '../../utils/gui'
import { canvasOf, loadImg, readPicture, toPNG } from '../../utils/picture'
import { compose, type Doc, type Image, type Layer } from '../../utils/pixels'
import type { GameItem, GuiWork, MadeGui } from '../../api/types'
import { letters, widthOf, write, type Letters } from '../development/gameArt'
import type { TextureHome } from '../development/useTexture'
import { pictureOf } from '../models/work'
import type { ModArt } from '../mods/parts'

/** The pictures of image pieces, read once each. */
const read = new Map<string, Promise<Image | null>>()
async function imagesOf(g: Gui): Promise<Map<string, Image>> {
  const all = await Promise.all(g.pieces.filter((p) => p.kind === 'image' && p.image).map(async (p) => {
    if (!read.has(p.image!)) read.set(p.image!, readPicture(p.image!).catch(() => null))
    return [p.name, await read.get(p.image!)!] as const
  }))
  return new Map(all.filter((x): x is [string, Image] => !!x[1]))
}
export function useImages(g: Gui | undefined): Map<string, Image> {
  const [images, setImages] = useState<Map<string, Image>>(new Map())
  const key = g?.pieces.filter((p) => p.kind === 'image').map((p) => `${p.name}:${p.image?.length}:${p.image?.slice(-40)}`).join('|') ?? ''
  useEffect(() => { let off = false; if (g) imagesOf(g).then((m) => { if (!off) setImages(m) }); return () => { off = true } }, [key]) // eslint-disable-line react-hooks/exhaustive-deps -- the key is what matters of g
  return images
}

/** What is saved of a GUI: its pieces, what is painted on it, and the pictures the game draws. */
export async function workOf(d: Doc, png: string, layers: string): Promise<GuiWork> {
  const g = d.gui!, { background, filled } = render(g, { w: d.w, h: d.h, px: compose(d) }, await imagesOf(g))
  return { ...g, png, layers, background: toPNG(background), filled: toPNG(filled) }
}
export const designOf = ({ w, h, slots, pieces, look }: MadeGui): Gui => ({ w, h, slots, pieces, look })
/** The texture editor's reading and saving, for a GUI: its pieces come and go with what is painted on it. */
export const GUI: TextureHome = {
  read: async (id) => { const m = await api.GetGui(id); return { png: m.png, layers: m.layers, edited: true, extra: { gui: designOf(m) } } },
  save: async (id, _path, doc, png, layers) => api.SaveGui(id, await workOf(doc, png, layers)),
}

/** The GUI's still pictures as canvases, drawn again only when something in them changes. */
export function usePictures(d: Doc | null, images: Map<string, Image>) {
  const layers: Layer[] | undefined = d?.layers, gui = d?.gui
  const paint = useMemo(() => (d ? { w: d.w, h: d.h, px: compose(d) } : null), [layers]) // eslint-disable-line react-hooks/exhaustive-deps
  return useMemo(() => { if (!gui || !paint) return null; const r = render(gui, paint, images); return { background: canvasOf(r.background), filled: canvasOf(r.filled) } }, [gui, paint, images])
}
/** What is behind the paint and over it, for painting between them. */
export function useSurroundings(g: Gui | undefined, images: Map<string, Image>) {
  return useMemo(() => {
    if (!g) return null
    const none = { w: 1, h: 1, px: new Uint8ClampedArray(4) }
    return { under: canvasOf(render({ ...g, pieces: [] }, none, images).background), over: canvasOf(render({ ...g, look: { ...g.look, panel: 'none' } }, none, images).background) }
  }, [g, images])
}
export type Pictures = NonNullable<ReturnType<typeof usePictures>>

/** What the game adds by itself: its font, buttons, and items to fill the slots with. Each may be missing. */
export type GameLook = { font: (color: string) => Letters | null; sprites: Record<'button' | 'button_highlighted' | 'text_field', HTMLImageElement | null>; items: HTMLImageElement[]; coal: HTMLImageElement | null }
let look: Promise<GameLook> | null = null
const SAMPLES = ['diamond', 'iron_ingot', 'apple', 'coal', 'redstone', 'emerald', 'bread', 'gold_ingot', 'stick']
async function loadLook(): Promise<GameLook> {
  await api.GameItems([]).catch(() => []) // the pictures are in the game's jar, which this makes sure of
  const image = (path: string) => { const src = gameTextureURL(`assets/minecraft/textures/${path}.png`); return src ? loadImg(src).catch(() => null) : Promise.resolve(null) }
  const [ascii, button, button_highlighted, text_field, ...items] = await Promise.all([gameTextureURL('assets/minecraft/textures/font/ascii.png') ? readPicture(gameTextureURL('assets/minecraft/textures/font/ascii.png')).catch(() => null) : null, ...['button', 'button_highlighted', 'text_field'].map((n) => image(`gui/sprites/widget/${n}`)), ...SAMPLES.map((n) => image(`item/${n}`))])
  const fonts = new Map<string, Letters>()
  return {
    font: (color) => { if (!ascii) return null; if (!fonts.has(color)) fonts.set(color, letters(ascii, [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)) as [number, number, number])); return fonts.get(color)! },
    sprites: { button, button_highlighted, text_field }, items: items.filter((i): i is HTMLImageElement => !!i), coal: items[SAMPLES.indexOf('coal')],
  }
}
export function useGameLook(): GameLook | null {
  const [got, setGot] = useState<GameLook | null>(null)
  useEffect(() => { let off = false; (look ??= loadLook()).then((l) => { if (!off) setGot(l) }); return () => { off = true } }, [])
  return got
}

type Picture = HTMLImageElement | HTMLCanvasElement
/** Pictures of the only items some slots take, the game's and those of the mods it is in. One without a picture is missing. */
export function useAccepted(g: Gui | undefined, items: GameItem[] | null, mods: ModArt[]): Map<string, Picture> {
  const [got, setGot] = useState<Map<string, Picture>>(new Map()), ids = [...new Set(g?.pieces.flatMap((p) => p.accepts ?? []))].join('\n')
  useEffect(() => {
    let off = false
    const one = async (id: string): Promise<Picture> => {
      const art = mods.find((x) => id.startsWith(`${x.art.modId}:`))?.art, e = art?.elements.find((x) => id === `${art.modId}:${x.id}`), made = e?.shape ? art!.elements.find((x) => x.id === e.of) : e, model = made?.model && art!.models.get(made.model)
      if (model) { const c = document.createElement('canvas'); c.width = c.height = 64; c.getContext('2d')!.putImageData(await pictureOf(model, 64, 64, e!.shape), 0, 0); return c }
      const path = e ? e.picture : items?.find((x) => x.id === id)?.texture
      const src = e?.picture === 'own' ? art!.pictures.get(e.id) : path && gameTextureURL(path)
      if (!src) throw new Error('no picture')
      return loadImg(src)
    }
    Promise.all(ids.split('\n').filter(Boolean).map((id) => one(id).then((p): [string, Picture][] => [[id, p]], () => []))).then((l) => { if (!off) setGot(new Map(l.flat())) })
    return () => { off = true }
  }, [ids, items, mods])
  return got
}

/** A picture stretched the way the game does it: its edges keep their size. */
function framed(g: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number, k: number, edge = 3) {
  const cut = (size: number, whole: number): [number, number, number, number][] => [[0, 0, edge, edge], [edge, edge, whole - edge * 2, size - edge * 2], [whole - edge, size - edge, edge, edge]]
  for (const [sx, dx, sw, dw] of cut(w, img.width)) for (const [sy, dy, sh, dh] of cut(h, img.height)) if (dw > 0 && dh > 0) g.drawImage(img, sx, sy, sw, sh, x + dx * k, y + dy * k, dw * k, dh * k)
}

export type State = { /** Stored numbers, by name. */ values: Record<string, number>; hover?: string | null; /** Items in the slots. */ items: boolean; /** Pictures of the ones some slots take (useAccepted). */ accepted?: Map<string, Picture> }
const words = (g: CanvasRenderingContext2D, art: GameLook | null, text: string, color: string, x: number, y: number, k: number, align: Piece['align'] = 'left') => {
  const font = art?.font(color)
  if (font) { write(g, font, text, x - (align === 'center' ? widthOf(font, text) / 2 : align === 'right' ? widthOf(font, text) : 0) * k, y, k); return }
  g.font = `${8 * k}px "Pixelify Sans", sans-serif`; g.fillStyle = color; g.textAlign = align; g.textBaseline = 'top'; g.fillText(text, x, y)
}

/** The GUI as the game shows it, its corner at x, y and k canvas pixels per game pixel. */
export function drawGui(c: CanvasRenderingContext2D, g: Gui, pictures: Pictures, art: GameLook | null, x: number, y: number, k: number, state: State) {
  c.imageSmoothingEnabled = false
  c.drawImage(pictures.background, x, y, g.w * k, g.h * k)
  let item = 0
  for (const p of g.pieces) {
    const [px, py] = [x + p.x * k, y + p.y * k]
    if (p.kind === 'bar') {
      const [bx, by, bw, bh] = barPart(p, state.values[p.name] ?? 0)
      if (bw && bh) c.drawImage(pictures.filled, bx, by, bw, bh, x + bx * k, y + by * k, bw * k, bh * k)
    } else if (p.kind === 'label') words(c, art, (p.text ?? '').replace(/\{([a-z][a-z0-9_]*)\}/g, (_, n) => String(state.values[n] ?? 0)), p.color ?? '#404040', px + (p.align === 'center' ? p.w / 2 : p.align === 'right' ? p.w : 0) * k, py, k, p.align)
    else if (p.kind === 'button' || p.kind === 'switch') {
      const sprite = art?.sprites[state.hover === p.name ? 'button_highlighted' : 'button']
      if (sprite) framed(c, sprite, px, py, p.w, p.h, k)
      else { c.fillStyle = '#000'; c.fillRect(px, py, p.w * k, p.h * k); c.fillStyle = state.hover === p.name ? '#8b93c7' : '#6f6f6f'; c.fillRect(px + k, py + k, (p.w - 2) * k, (p.h - 2) * k) }
      words(c, art, p.kind === 'button' ? p.text ?? '' : state.values[p.name] ? 'ON' : 'OFF', '#ffffff', px + (p.w / 2) * k, py + Math.floor((p.h - 8) / 2) * k, k, 'center')
    } else if (p.kind === 'textbox') {
      if (art?.sprites.text_field) framed(c, art.sprites.text_field, px, py, p.w, p.h, k, 1)
      else { c.fillStyle = '#a0a0a0'; c.fillRect(px, py, p.w * k, p.h * k); c.fillStyle = '#000'; c.fillRect(px + k, py + k, (p.w - 2) * k, (p.h - 2) * k) }
    } else if (state.items && art?.items.length && (p.kind === 'slots' || p.kind === 'inventory')) {
      // Only what the slot would take. One whose picture is not here stays empty.
      const only = p.role === 'fuel' ? [art.coal] : p.role !== 'output' && p.accepts?.length ? p.accepts.map((a) => state.accepted?.get(a)) : null
      cellsOf(p).forEach(([sx, sy], i) => {
        if (p.kind === 'inventory' ? ![1, 4, 6, 12, 27, 30].includes(i) : i % 4) return
        const img = only ? only[(i / 4) % only.length] : art.items[item++ % art.items.length]
        if (img) c.drawImage(img, 0, 0, img.width, Math.min(img.width, img.height), x + (sx + 1) * k, y + (sy + 1) * k, 16 * k, 16 * k)
      })
    }
  }
}
