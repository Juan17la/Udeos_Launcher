/* The pixel editor's engine: a picture made of layers and the operations on
 * it, as plain functions over RGBA bytes (no DOM, see tests/pixels.test.ts).
 * A Doc is never changed in place, so undo is a list of the ones before it. */

import type { Gui } from './gui.ts'
import type { Model } from './model.ts'

export type Pixels = Uint8ClampedArray
export type RGBA = [number, number, number, number]
export type Point = [number, number]
export type Image = { w: number; h: number; px: Pixels }
export type Rect = [x: number, y: number, w: number, h: number]

/** A picture lying on a layer that can still be moved, resized and turned: an
 *  imported image, a paste, a lifted selection. x, y, w, h are its box in the
 *  texture's pixels before turning; angle turns it (degrees) around its centre. */
export type Float = { src: Image; x: number; y: number; w: number; h: number; angle: number; flipX: boolean; flipY: boolean; /** Averages when shrinking (photos); off keeps hard pixels. */ smooth: boolean }
export type Layer = { id: number; name: string; visible: boolean; opacity: number; px: Pixels; float?: Float; /** The one the slots of a screen are drawn on (slots.ts). */ slots?: true }
/** layers[0] is the bottom one; active is a layer id. */
export type Doc = { w: number; h: number; layers: Layer[]; active: number; /** The model it is the texture of (model.ts): both change together, so they are one step in undo. */ model?: Model; /** The same for a GUI, whose background it is (gui.ts). */ gui?: Gui }
/** Selected pixels (1), or null: everything. */
export type Mask = Uint8Array | null

export const blank = (w: number, h: number): Pixels => new Uint8ClampedArray(w * h * 4)
/** The same bytes, a whole pixel at a time (its opacity is the top byte). */
export const words = (px: Pixels) => new Uint32Array(px.buffer, px.byteOffset, px.length / 4)
/** Layers nothing was painted on yet: a large one costs too much to go through for nothing. */
const untouched = new WeakSet<Pixels>()
export const isUntouched = (px: Pixels) => untouched.has(px)
export const freshPixels = (w: number, h: number): Pixels => { const px = blank(w, h); untouched.add(px); return px }
export const docOf = (img: Image, name: string): Doc => ({ w: img.w, h: img.h, layers: [{ id: 1, name, visible: true, opacity: 1, px: img.px }], active: 1 })
export const activeLayer = (d: Doc): Layer => d.layers.find((l) => l.id === d.active) ?? d.layers[0]
export const withLayer = (d: Doc, id: number, patch: Partial<Layer>): Doc => ({ ...d, layers: d.layers.map((l) => (l.id === id ? { ...l, ...patch } : l)) })
/** One plain layer: the picture alone says everything. */
export const isFlat = (d: Doc) => d.layers.length === 1 && d.layers[0].visible && d.layers[0].opacity === 1 && !d.layers[0].float

// ── Colour ──

export const toHex = ([r, g, b]: Iterable<number>) => '#' + [r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('')
export function fromHex(hex: string): [number, number, number] | null {
  const m = hex.trim().replace(/^#/, '')
  const full = /^[0-9a-f]{3}$/i.test(m) ? [...m].map((c) => c + c).join('') : m
  return /^[0-9a-f]{6}$/i.test(full) ? [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as [number, number, number] : null
}
/** h 0-360, s and v 0-1. */
export function toHsv(r: number, g: number, b: number): [number, number, number] {
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b)
  const h = !d ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h * 60, max ? d / max : 0, max / 255]
}
export function fromHsv(h: number, s: number, v: number): [number, number, number] {
  const f = (n: number) => { const k = (n + h / 60) % 6; return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1)))) }
  return [f(5), f(3), f(1)]
}

/** Source over destination at index i (both straight alpha); a is 0-255. */
function over(px: Pixels, i: number, r: number, g: number, b: number, a: number) {
  if (a <= 0) return
  const da = px[i + 3]
  if (a >= 255 || !da) { px[i] = r; px[i + 1] = g; px[i + 2] = b; px[i + 3] = a; return }
  const sa = a / 255, ba = (da / 255) * (1 - sa), oa = sa + ba
  px[i] = (r * sa + px[i] * ba) / oa
  px[i + 1] = (g * sa + px[i + 1] * ba) / oa
  px[i + 2] = (b * sa + px[i + 2] * ba) / oa
  px[i + 3] = oa * 255
}

/** The colours a picture uses most, for its palette. */
export function paletteOf(px: Pixels, max = 32): string[] {
  const n = new Map<number, number>()
  for (let i = 0; i < px.length; i += 4) if (px[i + 3]) { const k = (px[i] << 16) | (px[i + 1] << 8) | px[i + 2]; n.set(k, (n.get(k) ?? 0) + 1) }
  const lum = (k: number) => (k >> 16) * 0.3 + ((k >> 8) & 255) * 0.59 + (k & 255) * 0.11
  return [...n].sort((a, b) => b[1] - a[1]).slice(0, max).map(([k]) => k).sort((a, b) => lum(a) - lum(b)).map((k) => '#' + k.toString(16).padStart(6, '0'))
}

// ── Layers ──

const halves = new WeakMap<Image, Image>()
/** The picture halved, four pixels averaged into one. */
function half(img: Image): Image {
  const known = halves.get(img)
  if (known) return known
  const w = Math.max(1, img.w >> 1), h = Math.max(1, img.h >> 1), px = blank(w, h), src = img.px
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const x0 = Math.floor((x * img.w) / w), y0 = Math.floor((y * img.h) / h), x1 = Math.min(img.w - 1, x0 + 1), y1 = Math.min(img.h - 1, y0 + 1)
    const a = (y0 * img.w + x0) * 4, b = (y0 * img.w + x1) * 4, c = (y1 * img.w + x0) * 4, d = (y1 * img.w + x1) * 4, o = (y * w + x) * 4
    const aa = src[a + 3], ba = src[b + 3], ca = src[c + 3], da = src[d + 3], al = aa + ba + ca + da
    if (!al) continue
    for (let i = 0; i < 3; i++) px[o + i] = (src[a + i] * aa + src[b + i] * ba + src[c + i] * ca + src[d + i] * da) / al
    px[o + 3] = al / 4
  }
  const out = { w, h, px }
  halves.set(img, out)
  return out
}
/** What to take pixels from to show img at w×h: img, or a smaller copy of it for a smooth result (kept, so moving it is cheap). */
export function sourceFor(img: Image, w: number, h: number, smooth: boolean): Image {
  // One pixel cannot be halved: without that check an image shown smaller than a pixel never gets out of here.
  while (smooth && img.w * img.h > 1 && Math.min(img.w / w, img.h / h) >= 2) img = half(img)
  return img
}

/** The box a float covers once turned, in whole pixels. */
export function floatBox(f: Float): Rect {
  const a = (f.angle * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a), cx = f.x + f.w / 2, cy = f.y + f.h / 2
  const rx = (Math.abs(f.w * cos) + Math.abs(f.h * sin)) / 2, ry = (Math.abs(f.w * sin) + Math.abs(f.h * cos)) / 2
  const x = Math.floor(cx - rx), y = Math.floor(cy - ry)
  return [x, y, Math.ceil(cx + rx) - x, Math.ceil(cy + ry) - y]
}
/** Draws a float onto px, which is the w×h part of the texture that starts at ox, oy. */
export function drawFloat(px: Pixels, w: number, h: number, f: Float, opacity = 1, ox = 0, oy = 0) {
  if (f.w <= 0 || f.h <= 0) return
  const a = (f.angle * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a)
  const cx = f.x + f.w / 2, cy = f.y + f.h / 2
  const { w: sw, h: sh, px: src } = sourceFor(f.src, f.w, f.h, f.smooth)
  // One sample per pixel keeps hard edges; shrinking smoothly averages several.
  const n = f.smooth ? Math.max(1, Math.min(8, Math.ceil(Math.max(sw / f.w, sh / f.h)))) : 1
  const [bx, by, bw, bh] = floatBox(f)
  const x0 = Math.max(ox, bx), x1 = Math.min(ox + w, bx + bw), y0 = Math.max(oy, by), y1 = Math.min(oy + h, by + bh)
  // Where a point of the texture falls in the image grows evenly along x and y, so it is a sum and not a turn for every sample.
  // The epsilon settles samples that land exactly between two source pixels after a quarter turn.
  const ux = (cos / f.w) * sw, uy = (sin / f.w) * sw, vx = (-sin / f.h) * sh, vy = (cos / f.h) * sh, u0 = (0.5 + 1e-9) * sw, v0 = (0.5 + 1e-9) * sh
  const flipX = f.flipX, flipY = f.flipY, step = 1 / n, all = n * n
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      let r = 0, g = 0, b = 0, al = 0
      for (let j = 0; j < n; j++) {
        const dy = y + (j + 0.5) * step - cy, uRow = u0 + dy * uy, vRow = v0 + dy * vy
        for (let i = 0; i < n; i++) {
          const dx = x + (i + 0.5) * step - cx, u = uRow + dx * ux, v = vRow + dx * vx
          if (u < 0 || v < 0 || u >= sw || v >= sh) continue
          const c = flipX ? Math.min(sw - 1, (sw - u) | 0) : u | 0, q = flipY ? Math.min(sh - 1, (sh - v) | 0) : v | 0
          const k = (q * sw + c) * 4, sa = src[k + 3]
          r += src[k] * sa; g += src[k + 1] * sa; b += src[k + 2] * sa; al += sa
        }
      }
      if (al) over(px, ((y - oy) * w + x - ox) * 4, r / al, g / al, b / al, (al / all) * opacity)
    }
  }
}

/** Resizes a float by one of its handles (hx, hy: −1, 0 or 1 from its centre) dragged to p; the opposite side stays put. Corners keep the proportions unless `free`. */
export function resizeFloat(f: Float, hx: number, hy: number, [px, py]: Point, free: boolean): Float {
  const a = (f.angle * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a)
  const cx = f.x + f.w / 2, cy = f.y + f.h / 2
  const [lx, ly] = [(-hx * f.w) / 2, (-hy * f.h) / 2]
  const ax = cx + lx * cos - ly * sin, ay = cy + lx * sin + ly * cos // the side that stays
  const dx = px - ax, dy = py - ay
  let w = hx ? Math.max(1, Math.round((dx * cos + dy * sin) * hx)) : f.w, h = hy ? Math.max(1, Math.round((dy * cos - dx * sin) * hy)) : f.h
  if (hx && hy && !free) { const k = Math.max(w / f.w, h / f.h); w = Math.max(1, Math.round(f.w * k)); h = Math.max(1, Math.round(f.h * k)) }
  const [mx, my] = [(hx * w) / 2, (hy * h) / 2]
  return { ...f, w, h, x: ax + mx * cos - my * sin - w / 2, y: ay + mx * sin + my * cos - h / 2 }
}
/** Turns a float so its top points at p, in steps of 15° unless `free`. */
export function turnFloat(f: Float, [px, py]: Point, free: boolean): Float {
  const a = (Math.atan2(py - f.y - f.h / 2, px - f.x - f.w / 2) * 180) / Math.PI + 90, step = free ? 1 : 15
  return { ...f, angle: (Math.round(a / step) * step + 360) % 360 }
}
/** The largest size with the picture's proportions that fits in box (x, y, w, h), centred there. */
export function fitFloat(img: Image, [x, y, w, h]: [number, number, number, number]): Float {
  const k = Math.min(w / img.w, h / img.h), fw = Math.max(1, Math.round(img.w * k)), fh = Math.max(1, Math.round(img.h * k))
  return floatOf(img, x + Math.floor((w - fw) / 2), y + Math.floor((h - fh) / 2), fw, fh, k < 1)
}

/** The picture the layers add up to. */
export const compose = (d: Doc): Pixels => (isFlat(d) ? d.layers[0].px : composeAt(d, [0, 0, d.w, d.h]))
/** A part of it (which must lie inside the texture). */
export function composeAt(d: Doc, [x, y, w, h]: Rect): Pixels {
  const out = blank(w, h)
  let empty = true
  for (const l of d.layers) {
    if (!l.visible || !l.opacity) continue
    if (!untouched.has(l.px)) {
      for (let j = 0; j < h; j++) {
        let i = ((y + j) * d.w + x) * 4, o = j * w * 4
        if (empty && l.opacity === 1) { out.set(l.px.subarray(i, i + w * 4), o); continue }
        for (const end = o + w * 4; o < end; o += 4, i += 4) if (l.px[i + 3]) over(out, o, l.px[i], l.px[i + 1], l.px[i + 2], l.px[i + 3] * l.opacity)
      }
      empty = false
    }
    if (l.float) { drawFloat(out, w, h, l.float, l.opacity, x, y); empty = false }
  }
  return out
}

/** Stamps every float into its layer (all of them, or one layer's). */
export function settle(d: Doc, id?: number): Doc {
  if (!d.layers.some((l) => l.float && (id === undefined || l.id === id))) return d
  return { ...d, layers: d.layers.map((l) => {
    if (!l.float || (id !== undefined && l.id !== id)) return l
    const px = l.px.slice()
    drawFloat(px, d.w, d.h, l.float)
    return { ...l, px, float: undefined }
  }) }
}

export function addLayer(d: Doc, name: string, float?: Float): Doc {
  const id = Math.max(...d.layers.map((l) => l.id)) + 1
  const at = d.layers.findIndex((l) => l.id === d.active) + 1
  return { ...d, active: id, layers: [...d.layers.slice(0, at), { id, name, visible: true, opacity: 1, px: freshPixels(d.w, d.h), float }, ...d.layers.slice(at)] }
}
/** Another picture in the place of what is painted, which stays under it on hidden layers, as sharp as it was. */
export function replaceDoc(d: Doc, img: Image, name: string): Doc {
  const { w, h, px } = img, same = d.w === w && d.h === h, id = Math.max(...d.layers.map((l) => l.id)) + 1
  const under = (same ? d : settle(d)).layers.map((l): Layer => ({ ...l, visible: false, ...(same ? {} : { px: freshPixels(w, h), float: fitFloat({ w: d.w, h: d.h, px: l.px }, [0, 0, w, h]) }) }))
  return { w, h, active: id, layers: [...under, { id, name, visible: true, opacity: 1, px }] }
}
export function duplicateLayer(d: Doc, name: string): Doc {
  const l = activeLayer(d), next = addLayer(d, name)
  return withLayer(next, next.active, { px: l.px, float: l.float, opacity: l.opacity })
}
export function removeLayer(d: Doc, id: number): Doc {
  if (d.layers.length < 2) return d
  const at = d.layers.findIndex((l) => l.id === id), layers = d.layers.filter((l) => l.id !== id)
  return { ...d, layers, active: d.active === id ? layers[Math.max(0, at - 1)].id : d.active }
}
export function moveLayer(d: Doc, id: number, by: 1 | -1): Doc {
  const at = d.layers.findIndex((l) => l.id === id), to = at + by
  if (to < 0 || to >= d.layers.length) return d
  const layers = [...d.layers]; [layers[at], layers[to]] = [layers[to], layers[at]]
  return { ...d, layers }
}
/** Merges a layer into the one under it. */
export function mergeDown(d: Doc, id: number): Doc {
  const at = d.layers.findIndex((l) => l.id === id)
  if (at < 1) return d
  const [under, top] = [d.layers[at - 1], d.layers[at]]
  const px = compose({ ...d, layers: [under, top] })
  return { ...d, active: under.id, layers: [...d.layers.slice(0, at - 1), { id: under.id, name: under.name, visible: true, opacity: 1, px }, ...d.layers.slice(at + 1)] }
}

/** The whole texture at another resolution, hard-edged. */
export function resizeDoc(d: Doc, w: number, h: number): Doc {
  if (w === d.w && h === d.h) return d
  const kx = w / d.w, ky = h / d.h
  const layers = (kx === ky ? d : settleTurned(d)).layers.map((l) => {
    const px = untouched.has(l.px) ? freshPixels(w, h) : blank(w, h)
    if (!untouched.has(px)) sample(words(l.px), d.w, d.h, words(px), w, h)
    return { ...l, px, float: l.float && { ...l.float, x: l.float.x * kx, y: l.float.y * ky, w: l.float.w * kx, h: l.float.h * ky } }
  })
  return { ...d, w, h, layers }
}
// A turned float cannot be stretched unevenly by its box alone, so it is stamped first.
const settleTurned = (d: Doc) => d.layers.filter((l) => l.float && l.float.angle % 360).reduce((acc, l) => settle(acc, l.id), d)
function sample(src: Uint32Array | Uint8Array, sw: number, sh: number, dst: Uint32Array | Uint8Array, w: number, h: number) {
  const columns = Int32Array.from({ length: w }, (_, x) => Math.min(sw - 1, Math.floor(((x + 0.5) * sw) / w)))
  for (let y = 0; y < h; y++) { const row = Math.min(sh - 1, Math.floor(((y + 0.5) * sh) / h)) * sw; for (let x = 0; x < w; x++) dst[y * w + x] = src[row + columns[x]] }
}

/** The texture with its longest side at most max: what is worked on while the pointer moves, so a huge picture keeps up. The real one is done on release. */
export function lowRes(d: Doc, max: number): Doc {
  const k = max / Math.max(d.w, d.h)
  return k >= 1 ? d : resizeDoc(d, Math.max(1, Math.round(d.w * k)), Math.max(1, Math.round(d.h * k)))
}
export function resizeMask(m: Mask, from: Doc, to: Doc): Mask {
  if (!m || from.w === to.w) return m
  const out = new Uint8Array(to.w * to.h)
  sample(m, from.w, from.h, out, to.w, to.h)
  return out
}

// ── Selecting ──

export function selectRect(w: number, h: number, [x0, y0]: Point, [x1, y1]: Point): Mask {
  const m = new Uint8Array(w * h)
  for (let y = Math.max(0, Math.min(y0, y1)); y <= Math.min(h - 1, Math.max(y0, y1)); y++) m.fill(1, y * w + Math.max(0, Math.min(x0, x1)), y * w + Math.min(w, Math.max(x0, x1) + 1))
  return m
}
/** Inside a hand-drawn outline (even-odd), its own pixels included. */
export function selectLasso(w: number, h: number, path: Point[]): Mask {
  const m = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    // Where the outline crosses this row: inside is between the first and second, the third and fourth…
    const cuts: number[] = []
    for (let i = 0, j = path.length - 1; i < path.length; j = i++) {
      const [xi, yi] = path[i], [xj, yj] = path[j]
      if (yi > y !== yj > y) cuts.push(((xj - xi) * (y - yi)) / (yj - yi) + xi)
    }
    cuts.sort((a, b) => a - b)
    for (let i = 0; i + 1 < cuts.length; i += 2) { const [a, b] = [Math.max(0, Math.ceil(cuts[i])), Math.min(w, Math.ceil(cuts[i + 1]))]; if (b > a) m.fill(1, y * w + a, y * w + b) }
  }
  path.forEach((p, i) => { for (const [x, y] of line(p, path[(i + 1) % path.length])) if (x >= 0 && y >= 0 && x < w && y < h) m[y * w + x] = 1 })
  return m
}
export function combine(a: Mask, b: Mask, how: 'add' | 'subtract'): Mask {
  if (!a || !b) return b
  return a.map((v, i) => (how === 'add' ? v | b[i] : v & (b[i] ^ 1)))
}
export const invert = (m: Mask, size: number): Mask => (m ? m.map((v) => v ^ 1) : new Uint8Array(size))
export const isEmpty = (m: Mask) => !!m && !m.includes(1)

/** The box around the selected (or, without a selection, the painted) pixels: x, y, w, h. */
export function bounds(px: Pixels, w: number, h: number, m: Mask): Rect | null {
  let x0 = w, y0 = -1, x1 = -1, y1 = -1
  const p = m ?? words(px), on = m ? 1 : 0xff000000
  for (let y = 0; y < h; y++) {
    const row = y * w
    let a = 0, b = w - 1
    while (a < w && !(p[row + a] & on)) a++
    if (a === w) continue
    while (!(p[row + b] & on)) b--
    if (a < x0) x0 = a
    if (b > x1) x1 = b
    if (y0 < 0) y0 = y
    y1 = y
  }
  return x1 < 0 ? null : [x0, y0, x1 - x0 + 1, y1 - y0 + 1]
}
/** Cuts the selection (or all) of the active layer out as a picture; null when there is nothing in it. */
export function copyOut(d: Doc, m: Mask): { img: Image; x: number; y: number } | null {
  const { px } = activeLayer(settle(d, d.active)), box = bounds(px, d.w, d.h, m)
  if (!box) return null
  const [x, y, w, h] = box, out = blank(w, h), from = words(px), to = words(out)
  let any = false
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const at = (y + j) * d.w + x + i
    if ((!m || m[at]) && from[at] >>> 24) { to[j * w + i] = from[at]; any = true }
  }
  return any ? { img: { w, h, px: out }, x, y } : null
}
export const floatOf = (img: Image, x: number, y: number, w = img.w, h = img.h, smooth = false): Float => ({ src: img, x, y, w, h, angle: 0, flipX: false, flipY: false, smooth })
/** Lifts the selection (or everything) of the active layer so it can be moved. */
export function lift(d: Doc, m: Mask): Doc {
  if (activeLayer(d).float) return d
  const cut = copyOut(d, m)
  return cut ? withLayer(erase(d, m), d.active, { float: floatOf(cut.img, cut.x, cut.y) }) : d
}
/** Clears the selection (or everything) of the active layer. */
export function erase(d: Doc, m: Mask): Doc {
  if (!m) return withLayer(d, d.active, { px: blank(d.w, d.h), float: undefined })
  const px = activeLayer(d).px.slice(), p = words(px)
  for (let i = 0; i < p.length; i++) if (m[i]) p[i] = 0
  return withLayer(d, d.active, { px, float: undefined })
}
/** Makes the selection (or everything) see-through on all the layers that show, so whatever is behind the texture in the game shows. amount 1 leaves nothing, less leaves that much of a veil. */
export function seeThrough(d: Doc, m: Mask, amount: number): Doc {
  d = settle(d)
  const box: Rect | null = m ? bounds(d.layers[0].px, d.w, d.h, m) : [0, 0, d.w, d.h], shown = d.layers.filter((l) => l.visible && l.opacity)
  if (!box || !shown.length) return d
  // What is left is one picture, so it goes on the lowest layer: a veil on each would add up to more.
  const [x, y, w, h] = box, left = Math.round(255 * (1 - amount)), pic = composeAt(d, box), px = new Map(shown.map((l) => [l.id, l.px.slice()]))
  const all = [...px.values()].map(words), under = px.get(shown[0].id)!, { opacity } = shown[0]
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const at = (y + j) * d.w + x + i, o = (j * w + i) * 4
    if (m && !m[at]) continue
    for (const p of all) p[at] = 0
    const a = Math.min(left, pic[o + 3]) / opacity
    if (a) { under[at * 4] = pic[o]; under[at * 4 + 1] = pic[o + 1]; under[at * 4 + 2] = pic[o + 2]; under[at * 4 + 3] = a }
  }
  return { ...d, layers: d.layers.map((l) => (px.has(l.id) ? { ...l, px: px.get(l.id)! } : l)) }
}

// ── Drawing ──

/** Every pixel on the straight line from a to b (Bresenham), both ends included. */
export function line([x0, y0]: Point, [x1, y1]: Point): Point[] {
  const out: Point[] = []
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1
  let err = dx + dy
  for (;;) {
    out.push([x0, y0])
    if (x0 === x1 && y0 === y1) return out
    const e2 = 2 * err
    if (e2 >= dy) { err += dy; x0 += sx }
    if (e2 <= dx) { err += dx; y0 += sy }
  }
}

export type Tip = 'square' | 'round'
export type Mirror = { x: boolean; y: boolean }
export type Ink = 'color' | 'erase' | 'lighten' | 'darken'
/** How a stroke marks pixels. left: the opacity (0-255) the eraser leaves at most. */
export type Brush = { ink: Ink; color: RGBA; left?: number; size: number; tip: Tip; mirror: Mirror; /** The part of the picture a pixel is in, when it has parts: what is painted is mirrored inside its own. */ partAt?: (p: Point) => Rect | null; /** Every other pixel, like a chessboard. */ dither: boolean; mask: Mask }

/** The pixels a brush tip covers, relative to the pixel under the pointer. */
export function tipOf(size: number, tip: Tip): Point[] {
  const out: Point[] = [], c = (size - 1) / 2, off = Math.floor(size / 2)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (tip === 'square' || size < 3 || Math.hypot(x - c, y - c) <= size / 2 - 0.1) out.push([x - off, y - off])
  return out
}

const holds = ([x, y, w, h]: Rect, [px, py]: Point) => px >= x && py >= y && px < x + w && py < y + h
/** One press-to-release: `done` keeps every pixel to a single mark, so a see-through colour or the shading brush does not pile up. */
export class Stroke {
  readonly done: Uint8Array
  private tip: Point[]
  private rim: Point[]
  private at: Point | null = null
  private part: Rect | null = null
  private box: [x0: number, y0: number, x1: number, y1: number] | null = null
  private px: Pixels
  private w: number
  private h: number
  private b: Brush
  constructor(px: Pixels, w: number, h: number, b: Brush) {
    this.px = px; this.w = w; this.h = h; this.b = b
    this.done = new Uint8Array(w * h)
    this.tip = tipOf(b.size, b.tip)
    const has = new Set(this.tip.map(([x, y]) => y * 8192 + x))
    this.rim = b.size < 4 ? this.tip : this.tip.filter(([x, y]) => [-1, 0, 1].some((i) => [-1, 0, 1].some((j) => !has.has((y + j) * 8192 + x + i))))
  }
  draw(points: Iterable<Point>) {
    const { b } = this
    for (const p of points) {
      const [cx, cy] = p
      // One pixel on from the last mark, only the rim of the tip can reach anything new.
      const near = this.at && Math.abs(cx - this.at[0]) < 2 && Math.abs(cy - this.at[1]) < 2
      this.at = p
      const part = this.partOf(p)
      for (const [dx, dy] of near ? this.rim : this.tip) {
        const x = cx + dx, y = cy + dy
        this.mark(x, y)
        if (!part || !holds(part, [x, y])) continue
        const mx = part[0] * 2 + part[2] - 1 - x, my = part[1] * 2 + part[3] - 1 - y
        if (b.mirror.x) this.mark(mx, y)
        if (b.mirror.y) this.mark(x, my)
        if (b.mirror.x && b.mirror.y) this.mark(mx, my)
      }
    }
  }
  /** What is mirrored around a point: the whole picture, or the part it is in. */
  private partOf(p: Point): Rect | null {
    const { mirror, partAt } = this.b
    if (!mirror.x && !mirror.y) return null
    if (!partAt) return [0, 0, this.w, this.h]
    if (!this.part || !holds(this.part, p)) this.part = partAt(p)
    return this.part
  }
  /** The box marked since the last call, or null. */
  take(): Rect | null {
    const b = this.box
    this.box = null
    return b && [b[0], b[1], b[2] - b[0] + 1, b[3] - b[1] + 1]
  }
  private mark(x: number, y: number) {
    const { px, w, b } = this, i = y * w + x
    if (x < 0 || y < 0 || x >= w || y >= this.h || this.done[i] || (b.mask && !b.mask[i]) || (b.dither && (x + y) % 2)) return
    this.done[i] = 1
    const box = this.box
    if (!box) this.box = [x, y, x, y]
    else { if (x < box[0]) box[0] = x; if (y < box[1]) box[1] = y; if (x > box[2]) box[2] = x; if (y > box[3]) box[3] = y }
    const k = i * 4
    if (b.ink === 'erase') { if (b.left) px[k + 3] = Math.min(px[k + 3], b.left); else px.fill(0, k, k + 4) }
    else if (b.ink === 'color') over(px, k, ...b.color)
    else for (let c = k; c < k + 3; c++) px[c] = b.ink === 'lighten' ? px[c] + (255 - px[c]) * 0.14 : px[c] * 0.86
  }
}

export type Shape = 'line' | 'rect' | 'ellipse'
/** The pixels of a shape dragged from a to b. */
export function* shapePoints(shape: Shape, a: Point, b: Point, filled: boolean): Generator<Point> {
  if (shape === 'line') { yield* line(a, b); return }
  const [x0, x1] = [Math.min(a[0], b[0]), Math.max(a[0], b[0])], [y0, y1] = [Math.min(a[1], b[1]), Math.max(a[1], b[1])]
  const rx = (x1 - x0 + 1) / 2, ry = (y1 - y0 + 1) / 2, cx = x0 + rx, cy = y0 + ry
  const inside = (x: number, y: number) => x >= x0 && x <= x1 && y >= y0 && y <= y1 && (shape === 'rect' || ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1)
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if (inside(x, y) && (filled || !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1))) yield [x, y]
  }
}
/** The end of a drag held to a square, a circle or a line in 45° steps (Shift). */
export function constrain(shape: Shape, [x0, y0]: Point, [x, y]: Point): Point {
  const dx = x - x0, dy = y - y0, m = Math.max(Math.abs(dx), Math.abs(dy))
  if (shape === 'line' && Math.min(Math.abs(dx), Math.abs(dy)) * 2 < m) return Math.abs(dx) > Math.abs(dy) ? [x, y0] : [x0, y]
  return [x0 + (Math.sign(dx) || 1) * m, y0 + (Math.sign(dy) || 1) * m]
}

/** The area around a point with (about) its colour; everywhere: all of that colour in the picture. */
export function sameColor(px: Pixels, w: number, h: number, [x, y]: Point, tolerance = 0, everywhere = false): Mask {
  const m = new Uint8Array(w * h), p = words(px), start = y * w + x, from = p[start], [r, g, b, a] = px.subarray(start * 4, start * 4 + 4)
  // Fully see-through pixels are one colour, whatever is left in their red, green and blue.
  const same = (i: number) => {
    if (!a || !(p[i] >>> 24)) return a === p[i] >>> 24
    const k = i * 4
    return p[i] === from || (tolerance > 0 && Math.abs(px[k] - r) <= tolerance && Math.abs(px[k + 1] - g) <= tolerance && Math.abs(px[k + 2] - b) <= tolerance && Math.abs(px[k + 3] - a) <= tolerance)
  }
  if (everywhere) { for (let i = 0; i < m.length; i++) if (same(i)) m[i] = 1; return m }
  // A row's run at a time: to its ends, then on from every run that touches it above and below.
  const todo = [start]
  while (todo.length) {
    const i = todo.pop()!
    if (m[i]) continue
    const row = i - (i % w)
    let from = i, to = i
    while (from > row && !m[from - 1] && same(from - 1)) from--
    while (to < row + w - 1 && !m[to + 1] && same(to + 1)) to++
    m.fill(1, from, to + 1)
    for (const by of [-w, w]) {
      if (from + by < 0 || from + by >= m.length) continue
      for (let n = from + by, open = false; n <= to + by; n++) { const ok = !m[n] && same(n); if (ok && !open) todo.push(n); open = ok }
    }
  }
  return m
}
export function fillMask(px: Pixels, area: Mask, color: RGBA, sel: Mask) {
  for (let i = 0; i < px.length / 4; i++) if ((!area || area[i]) && (!sel || sel[i])) over(px, i * 4, ...color)
}

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]
/** From one colour at a to another at b; dithered: only those two, mixed as a pattern. */
export function gradient(px: Pixels, w: number, h: number, a: Point, b: Point, from: RGBA, to: RGBA, dither: boolean, sel: Mask) {
  // Colors come from a table: channels have 256 levels, so 1024 steps lose nothing and large pictures stay quick.
  const STEPS = 1023, table = new Uint8ClampedArray((STEPS + 1) * 4), all = words(px), ready = words(table), solid = from[3] === 255 && to[3] === 255
  for (let i = 0; i <= STEPS; i++) for (let c = 0; c < 4; c++) table[i * 4 + c] = from[c] + ((to[c] - from[c]) * i) / STEPS
  const dx = b[0] - a[0], dy = b[1] - a[1], len = dx * dx + dy * dy || 1
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const at = y * w + x
    if (sel && !sel[at]) continue
    let t = ((x - a[0]) * dx + (y - a[1]) * dy) / len
    if (dither) t = t > (BAYER[(y % 4) * 4 + (x % 4)] + 0.5) / 16 ? 1 : 0
    const i = t <= 0 ? 0 : t >= 1 ? STEPS : (t * STEPS + 0.5) | 0
    if (solid) all[at] = ready[i]
    else over(px, at * 4, table[i * 4], table[i * 4 + 1], table[i * 4 + 2], table[i * 4 + 3])
  }
}

/** Hue (degrees), saturation and brightness (−1 to 1) of the selection. */
export function adjust(px: Pixels, hue: number, sat: number, light: number, sel: Mask): Pixels {
  const out = px.slice()
  for (let i = 0; i < px.length; i += 4) {
    if (!px[i + 3] || (sel && !sel[i / 4])) continue
    const [h, s, v] = toHsv(px[i], px[i + 1], px[i + 2])
    const move = (n: number, by: number) => (by < 0 ? n * (1 + by) : n + (1 - n) * by)
    out.set(fromHsv((h + hue + 360) % 360, s && move(s, sat), move(v, light)), i)
  }
  return out
}
