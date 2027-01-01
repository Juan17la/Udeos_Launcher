import type { Saved } from './encode'
import { docOf, drawFloat, floatBox, freshPixels, isUntouched, replaceDoc, sourceFor, type Doc, type Float, type Image, type Pixels, type Rect } from './pixels'

/* Between pictures as files (PNG, data URLs), as pixels, and on a canvas. */

export function canvasOf({ w, h, px }: Image, into?: HTMLCanvasElement | null): HTMLCanvasElement {
  const c = into ?? document.createElement('canvas')
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h }
  c.getContext('2d')!.putImageData(new ImageData(px as Uint8ClampedArray<ArrayBuffer>, w, h), 0, 0)
  return c
}
export const toPNG = (img: Image) => canvasOf(img).toDataURL('image/png').split(',')[1]

// ── Drawing a texture on the screen ──

/* Every layer has a canvas of its own for as long as its pixels live. Filling
 * one takes time on a large picture, drawing it does not, so moving, zooming
 * and hiding never go through the pixels again. */
const canvases = new WeakMap<Pixels, HTMLCanvasElement>()
function canvasFor(img: Image): HTMLCanvasElement {
  let c = canvases.get(img.px)
  if (!c) canvases.set(img.px, c = canvasOf(img))
  return c
}
/** Gives the canvas of pixels that are done with to others of the same size. as: they are an exact copy, there is nothing to fill in. */
export function passCanvas(from: Pixels, to: Image, as?: 'copy') {
  const c = canvases.get(from)
  if (!c || canvases.has(to.px) || c.width !== to.w || c.height !== to.h) return
  canvases.delete(from); canvases.set(to.px, c)
  if (!as) canvasOf(to, c)
}
/** Lets go of the canvas of pixels that no longer show. They get a new one if they come back. */
export const dropCanvas = (px: Pixels) => { canvases.delete(px) }
/** Brings a part of the canvas up to date with pixels changed in place. */
export function repaint({ w, h, px }: Image, [x, y, rw, rh]: Rect) {
  canvases.get(px)?.getContext('2d')!.putImageData(new ImageData(px as Uint8ClampedArray<ArrayBuffer>, w, h), 0, 0, x, y, rw, rh)
}

/** Draws the layers onto g with the texture's corner at x, y and k pixels of g per pixel of the texture. view: the size of what shows of g. moving: a drag is under way, so an image may be a touch less exact until it ends. */
export function drawDoc(g: CanvasRenderingContext2D, d: Doc, x: number, y: number, k: number, view?: { w: number; h: number }, moving = false) {
  const alpha = g.globalAlpha
  for (const l of d.layers) {
    if (!l.visible || !l.opacity) continue
    g.globalAlpha = alpha * l.opacity
    g.imageSmoothingEnabled = k < 1
    if (!isUntouched(l.px)) g.drawImage(canvasFor({ w: d.w, h: d.h, px: l.px }), x, y, d.w * k, d.h * k)
    if (l.float) paintFloat(g, d, l.id, l.float, x, y, k, view, moving)
  }
  g.globalAlpha = alpha
}

/** An image in its place, turned and flipped, with the texture's corner at x, y. */
function place(g: CanvasRenderingContext2D, f: Float, src: Image, x: number, y: number, k: number, smooth: boolean) {
  g.translate(x + (f.x + f.w / 2) * k, y + (f.y + f.h / 2) * k); g.rotate((f.angle * Math.PI) / 180); g.scale(f.flipX ? -1 : 1, f.flipY ? -1 : 1)
  g.imageSmoothingEnabled = smooth
  g.drawImage(canvasFor(src), (-f.w * k) / 2, (-f.h * k) / 2, f.w * k, f.h * k)
}
let rough: HTMLCanvasElement | null = null
/** Each layer's image as it was last worked out, so the ones nobody touches cost nothing to draw again. */
const exact = new Map<number, { f: Float; key: string; c: HTMLCanvasElement }>()
function paintFloat(g: CanvasRenderingContext2D, d: Doc, id: number, f: Float, x: number, y: number, k: number, view: { w: number; h: number } | undefined, moving: boolean) {
  if (k <= 1) {
    // The texture's pixels are smaller than the screen's: the image itself looks the same.
    const src = sourceFor(f.src, f.w * k, f.h * k, true)
    g.save()
    g.beginPath(); g.rect(x, y, d.w * k, d.h * k); g.clip()
    place(g, f, src, x, y, k, f.smooth || f.w * k < f.src.w)
    g.restore()
    return
  }
  // Its pixels show, so it must look as it will once it is part of them. Only what is in view, which is never more than the screen has.
  const [bx, by, bw, bh] = floatBox(f)
  const x0 = Math.max(0, bx, view ? Math.floor(-x / k) : 0), y0 = Math.max(0, by, view ? Math.floor(-y / k) : 0)
  const w = Math.min(d.w, bx + bw, view ? Math.ceil((view.w - x) / k) : d.w) - x0, h = Math.min(d.h, by + bh, view ? Math.ceil((view.h - y) / k) : d.h) - y0
  if (w <= 0 || h <= 0) return
  if (moving) {
    // Onto the texture's own pixels by the graphics engine: sampling a turned photo here takes several frames.
    rough ??= document.createElement('canvas'); rough.width = w; rough.height = h // setting the size clears it
    place(rough.getContext('2d')!, f, sourceFor(f.src, f.w, f.h, f.smooth), -x0, -y0, 1, f.smooth)
    g.drawImage(rough, x + x0 * k, y + y0 * k, w * k, h * k)
    return
  }
  const key = [x0, y0, w, h].join()
  let last = exact.get(id)
  if (last?.f !== f || last.key !== key) {
    const px = new Uint8ClampedArray(w * h * 4)
    drawFloat(px, w, h, f, 1, x0, y0)
    if (exact.size > 16) exact.clear()
    exact.set(id, last = { f, key, c: canvasOf({ w, h, px }, last?.c) })
  }
  g.drawImage(last.c, x + x0 * k, y + y0 * k, w * k, h * k)
}

export const loadImg = (src: string) => new Promise<HTMLImageElement>((ok, fail) => {
  const img = new window.Image()
  // decode: a photo is unpacked away from the page, which would stand still for it. Where that fails, drawing it unpacks it.
  img.onload = () => { img.decode().catch(() => {}).then(() => ok(img)) }; img.onerror = () => fail(new Error('this image cannot be read'))
  img.src = src
})
/** Longest side an imported picture is kept at: more than the texture shows, so it can be made sharper later. */
const MAX_SIDE = 2048

/** A picture's pixels, from a data URL or a texture's base64 PNG. */
export async function readPicture(src: string): Promise<Image> {
  const isURL = src.startsWith('data:') || src.startsWith('/') || src.startsWith('http')
  const img = await loadImg(isURL ? src : 'data:image/png;base64,' + src)
  let [w, h] = [img.naturalWidth || 512, img.naturalHeight || 512]
  // A drawing has no pixels of its own: take plenty. A photo larger than any texture is brought down.
  const long = Math.max(w, h), k = src.startsWith('data:image/svg') ? 1024 / long : isURL && long > MAX_SIDE ? MAX_SIDE / long : 1
  w = Math.max(1, Math.round(w * k)); h = Math.max(1, Math.round(h * k))
  const c = document.createElement('canvas'); c.width = w; c.height = h
  const g = c.getContext('2d', { willReadFrequently: true })!
  g.drawImage(img, 0, 0, w, h)
  return { w, h, px: g.getImageData(0, 0, w, h).data as Pixels }
}

/** The layers saved beside a texture's PNG (encode.ts). */
export async function unpackLayers(json: string): Promise<Doc> {
  const s = JSON.parse(json) as Saved
  return { w: s.w, h: s.h, active: s.active, layers: await Promise.all(s.layers.map(async ({ png, float, ...l }) => {
    const px = png ? (await readPicture(png)).px : freshPixels(s.w, s.h)
    if (!float) return { ...l, px }
    const { png: src, ...rest } = float
    return { ...l, px, float: { ...rest, src: await readPicture(src) } }
  })) }
}
/** A picture in the place of one painted before (as it is saved), which stays under it on hidden layers. base: what its layer is called when it had only one. */
export const overPainted = async ({ png, layers }: { png: string; layers: string }, img: Image, name: string, base: string): Promise<Doc> => replaceDoc(layers ? await unpackLayers(layers) : docOf(await readPicture(png), base), img, name)
