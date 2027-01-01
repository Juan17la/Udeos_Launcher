import { boxesOf, cellsOf, isSlot, maskOf, type Box, type GuiTemplate, type Zone, type ZoneName } from './guiTemplates.ts'
import { blank, bounds, floatBox, fromHex, isUntouched, seeThrough, settle, words, type Doc, type Layer, type Mask } from './pixels.ts'

/* How the slots of a screen look. They are drawn on a layer of their own that
 * stays over the pictures filling the screen: a photo over an inventory would
 * otherwise bury its slots. */

/** edge: Minecraft's raised frame in shades of the color, a plain line, or nothing. hole: no slot at all, the game shows through the picture. */
export type SlotLook = { fill: string; opacity: number; edge: 'raised' | 'line' | 'none'; line: string; hole?: boolean }
export const LOOKS = {
  classic: { fill: '#8b8b8b', opacity: 1, edge: 'raised', line: '#ffffff' },
  dark: { fill: '#1d1d21', opacity: 0.85, edge: 'line', line: '#474f52' },
  glass: { fill: '#ffffff', opacity: 0.25, edge: 'line', line: '#ffffff' },
  outline: { fill: '#ffffff', opacity: 0, edge: 'line', line: '#ffffff' },
  hidden: { fill: '#8b8b8b', opacity: 0, edge: 'none', line: '#ffffff' },
  hole: { fill: '#8b8b8b', opacity: 0, edge: 'none', line: '#ffffff', hole: true },
} satisfies Record<string, SlotLook>

/** The looks of a whole screen: one for every slot, and those of the groups that have their own. */
export type SlotStyle = Partial<Record<ZoneName | 'all', SlotLook>>

/** The style after giving these slots a look. Slots picked one by one are of that screen only. */
export function restyle(style: SlotStyle, t: GuiTemplate, boxes: Box[], look: SlotLook): SlotStyle {
  const has = new Set(boxes.map(String)), zones = t.zones.filter(isSlot), whole = (z: Zone) => boxesOf(z, true).every((b) => has.has(String(b)))
  if (zones.every(whole)) return { all: look }
  const names = zones.map((z) => z.name).filter((n) => zones.every((z) => z.name !== n || whole(z)))
  return { ...style, ...Object.fromEntries(names.map((n) => [n, look])) }
}

/** Which slots of this screen a style dresses, by look. */
export function styled(t: GuiTemplate, style: SlotStyle): [SlotLook, Box[]][] {
  const by = new Map<SlotLook, Box[]>()
  for (const z of t.zones.filter(isSlot)) { const look = style[z.name] ?? style.all; if (look) by.set(look, [...(by.get(look) ?? []), ...boxesOf(z, true)]) }
  return [...by]
}

const GREY = [139, 139, 139]
/** The two shades of the raised frame, as far from the color as Minecraft's are from its grey. */
export const shades = (fill: string): number[][] => [0.4, 1.84].map((k) => (fromHex(fill) ?? GREY).map((n) => Math.min(255, Math.floor(n * k))))

/** The slots with their middle in the selection, frames included, in the game's pixels; every slot without one. */
export function slotBoxes(t: GuiTemplate, sel: Mask, w: number): Box[] {
  const unit = w / 256, at = (n: number) => Math.floor((n + 8) * unit)
  return t.zones.filter(isSlot).flatMap((z) => { const boxes = boxesOf(z, true); return cellsOf(z).flatMap(([x, y], i) => (!sel || sel[at(y) * w + at(x)] ? [boxes[i]] : [])) })
}

/** Does this layer cover more than a slot's worth of the screen, like a photo or the texture itself. */
function isWide(d: Doc, l: Layer): boolean {
  const least = (40 * d.w) / 256, big = (b: readonly number[] | null) => !!b && Math.min(b[2], b[3]) >= least
  return l.visible && ((!!l.float && big(floatBox(l.float))) || (!isUntouched(l.px) && big(bounds(l.px, d.w, d.h, null))))
}
/** Puts the slots just over the highest picture that fills the screen; an icon placed in a slot stays over them. */
export function raiseSlots(d: Doc): Doc {
  const slots = d.layers.find((l) => l.slots)
  if (!slots) return d
  const rest = d.layers.filter((l) => l !== slots), at = rest.reduce((top, l, i) => (isWide(d, l) ? i : top), -1) + 1
  return { ...d, layers: [...rest.slice(0, at), slots, ...rest.slice(at)] }
}

/** Gives slots (slotBoxes) a look. Their pixels are replaced, so doing it again never adds up. */
export function dressSlots(d: Doc, boxes: Box[], look: SlotLook, name: string): Doc {
  const { w, h } = d, unit = w / 256
  if (look.hole) return seeThrough(d, maskOf(boxes, w, h, unit), 1)
  const old = d.layers.find((l) => l.slots)
  if (old) d = settle(d, old.id)
  const at = (n: number, max: number) => Math.max(0, Math.min(max, Math.round(n * unit)))
  const fillBox = (p: Uint32Array, [x, y, bw, bh]: Box, c: number) => { for (let j = at(y, h); j < at(y + bh, h); j++) p.fill(c, j * w + at(x, w), j * w + at(x + bw, w)) }
  const ink = new Uint8ClampedArray(4), word = words(ink)
  const color = ([r, g, b]: number[], a = 1) => { ink.set([r, g, b, a * 255]); return word[0] }

  // Minecraft's own slot goes from the texture below, or it would show through and around the new one.
  const ground = d.layers[0], under = ground.slots ? null : ground.px.slice()
  if (under) for (const box of boxes) { const c = plain(words(ground.px), w, h, unit, box); if (c !== null) fillBox(words(under), box, c) }

  const px = old ? d.layers.find((l) => l.id === old.id)!.px.slice() : blank(w, h), p = words(px)
  const base = fromHex(look.fill) ?? GREY, line = color(fromHex(look.line) ?? [255, 255, 255]), fill = look.opacity ? color(base, look.opacity) : 0
  const [dark, light] = shades(look.fill).map((c) => color(c))
  for (const box of boxes) {
    const [x, y, bw, bh] = box
    fillBox(p, box, look.edge === 'line' ? line : 0)
    if (look.edge === 'raised') {
      fillBox(p, box, color(base)) // the two corners where the shades meet
      fillBox(p, [x, y, bw - 1, 1], dark); fillBox(p, [x, y, 1, bh - 1], dark)
      fillBox(p, [x + 1, y + bh - 1, bw - 1, 1], light); fillBox(p, [x + bw - 1, y + 1, 1, bh - 1], light)
    }
    fillBox(p, [x + 1, y + 1, bw - 2, bh - 2], fill)
  }
  const id = old?.id ?? Math.max(...d.layers.map((l) => l.id)) + 1
  const slots: Layer = { id, name: old?.name ?? name, visible: true, opacity: old?.opacity || 1, px, slots: true }
  // Active, so painting a slot afterwards paints what is seen.
  return raiseSlots({ ...d, active: id, layers: [...d.layers.filter((l) => l.id !== id).map((l) => (under && l.id === ground.id ? { ...l, px: under } : l)), slots] })
}

/** The color around a slot that is still flat like Minecraft's, or null when something was painted or placed there. */
function plain(p: Uint32Array, w: number, h: number, unit: number, [x, y, bw, bh]: Box): number | null {
  const edge = (n: number) => Math.round(n * unit), at = (n: number) => Math.floor((n + 0.5) * unit), inside = new Map<number, number>()
  let size = 0
  for (let j = edge(y); j < Math.min(h, edge(y + bh)); j++) for (let i = edge(x); i < Math.min(w, edge(x + bw)); i++) {
    const c = p[j * w + i]
    size++; inside.set(c, (inside.get(c) ?? 0) + 1)
    if (inside.size > 8) return null
  }
  // A stray pixel of the panel in the frame (brewing stand) does not make its color one of the slot's.
  const seen = new Set([...inside].filter(([, n]) => n > size / 50).map(([c]) => c))
  // shortcut: a slot painted in one flat color counts as no slot and stays under a see-through look; compare it with the panel if packs like that turn up.
  if (seen.size < 2) return null
  // Outwards from every side, past the slots beside it (they share its colors): most of what is met is the panel, some another part.
  const count = new Map<number, number>()
  const look = (i: number, j: number, dx: number, dy: number) => {
    for (; ; i += dx, j += dy) {
      const a = at(i), b = at(j)
      if (a < 0 || b < 0 || a >= w || b >= h) return
      const c = p[b * w + a]
      if (!seen.has(c)) { count.set(c, (count.get(c) ?? 0) + 1); return }
    }
  }
  for (let k = 0; k < bh; k++) { look(x - 1, y + k, -1, 0); look(x + bw, y + k, 1, 0) }
  for (let k = 0; k < bw; k++) { look(x + k, y - 1, 0, -1); look(x + k, y + bh, 0, 1) }
  return count.size ? [...count].reduce((a, b) => (b[1] > a[1] ? b : a))[0] : null
}
