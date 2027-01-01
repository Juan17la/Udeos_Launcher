import type { ModelElement, PackModel } from '../api/types'
import { activeLayer, blank, compose, drawFloat, floatOf, freshPixels, isUntouched, settle, withLayer, words, type Doc, type Image, type Pixels, type Point, type Rect } from './pixels.ts'

/* A model being made (Develop, Models): cubes, their groups, and where each
 * cube's sides are on the texture. Units are sixteenths of a block like the
 * game's; x is east, y up, z south. The texture is laid out here, never by the
 * player: every cube has an unfolded box on it, and `rebuild` moves the paint
 * along when the cubes change.
 *
 * What the game accepts (26.3): a box from -16 to 32 on each axis, turned by any
 * angles around one point. A larger model is one such file per space it fills.
 * A mob is not a file but Java: see utils/mob.ts. It stands on the middle of its
 * space and looks north. */

export type Vec = [number, number, number]
export const SIDES = ['up', 'down', 'north', 'south', 'west', 'east'] as const
export type Side = (typeof SIDES)[number]
/** tex: one of the game's textures, by path, with its uv (0-16), quarter turns and tint; without it the side shows the model's own. off: no side at all. */
export type Face = { tex?: string; uv?: number[]; turn?: number; tint?: number; off?: true }
type Part = { id: number; name: string; pivot: Vec; /** Degrees around x, then y, then z. */ turn: Vec; hidden?: boolean; locked?: boolean }
/** look: it turns to what the mob looks at. */
export type Group = Part & { look?: true }
export type Cube = Part & { group?: number; from: Vec; to: Vec; faces: Partial<Record<Side, Face>>; /** Its unfolded box on the texture: the corner, and its width, height and depth in pixels. */ at: [number, number]; box: Vec }
export type Kind = 'block' | 'item' | 'mob'
export type Model = { kind: Kind; /** In spaces. */ size: Vec; solid: 'cubes' | 'full' | 'none'; /** Texture pixels per sixteenth. */ detail: number; /** The texture's side in pixels. */ sheet: number; cubes: Cube[]; groups: Group[]; /** Of a mob. */ animations?: Animation[] }
/** A value at a moment, in seconds. */
export type Key = { t: number; v: Vec }
/** How groups move over time. keys: by group; move is added to its place, turn to its turn, and size multiplies it. */
export type Animation = { id: number; name: string; seconds: number; loop: boolean; smooth: boolean; keys: Record<string, Partial<Record<'move' | 'turn' | 'size', Key[]>>> }

/** What a side of the model's own texture is called where a path is expected. */
export const OWN = 'own'
export const MAX_SPACES = 8
const MAX_SHEET = 4096

// ── Turning ──

const map = (f: (i: number) => number): Vec => [f(0), f(1), f(2)]
const rad = (d: number) => (d * Math.PI) / 180
type Matrix = [Vec, Vec, Vec]
function matrix([a, b, c]: Vec): Matrix {
  const [ca, sa, cb, sb, cc, sc] = [Math.cos(rad(a)), Math.sin(rad(a)), Math.cos(rad(b)), Math.sin(rad(b)), Math.cos(rad(c)), Math.sin(rad(c))]
  return [[cc * cb, cc * sb * sa - sc * ca, cc * sb * ca + sc * sa], [sc * cb, sc * sb * sa + cc * ca, sc * sb * ca - cc * sa], [-sb, cb * sa, cb * ca]]
}
const apply = (m: Matrix, v: Vec): Vec => map((i) => m[i][0] * v[0] + m[i][1] * v[1] + m[i][2] * v[2])
const undo = (m: Matrix, v: Vec): Vec => map((i) => m[0][i] * v[0] + m[1][i] * v[1] + m[2][i] * v[2])
const times = (a: Matrix, b: Matrix): Matrix => [0, 1, 2].map((i) => map((j) => a[i][0] * b[0][j] + a[i][1] * b[1][j] + a[i][2] * b[2][j])) as Matrix
const tidy = (n: number, by = 1e4) => Math.round(n * by) / by + 0
/** The three angles of a turn. */
function angles(m: Matrix): Vec {
  const b = Math.asin(Math.max(-1, Math.min(1, -m[2][0])))
  // Looking straight along an axis two of the angles are the same turn: one of them takes it all.
  const v: Vec = Math.abs(m[2][0]) > 0.999999 ? [Math.atan2(-m[1][2], m[1][1]), b, 0] : [Math.atan2(m[2][1], m[2][2]), b, Math.atan2(m[1][0], m[0][0])]
  return map((i) => tidy((v[i] * 180) / Math.PI))
}
const around = (m: Matrix, pivot: Vec, v: Vec): Vec => { const r = apply(m, map((i) => v[i] - pivot[i])); return map((i) => r[i] + pivot[i]) }
export const isTurned = (t: Vec) => t.some((n) => n % 360)
export const centerOf = (c: { from: Vec; to: Vec }): Vec => map((i) => (c.from[i] + c.to[i]) / 2)
const groupOf = (m: Model, c: Cube) => m.groups.find((g) => g.id === c.group)
const FLAT: Matrix = matrix([0, 0, 0])

/** Where a cube really is, its group's turn included: a box around its centre, then one turn. axes: its own x, y and z. */
export function placed(m: Model, c: Cube): { center: Vec; half: Vec; turn: Matrix; axes: Vec[]; group: Matrix } {
  const g = groupOf(m, c), own = matrix(c.turn), group = g ? matrix(g.turn) : FLAT
  let center = around(own, c.pivot, centerOf(c))
  if (g) center = around(group, g.pivot, center)
  const turn = times(group, own)
  return { center, half: map((i) => (c.to[i] - c.from[i]) / 2), turn, group, axes: axesOf(turn) }
}
/** What each of the three angles of a turn turns around: adding to one is exactly a turn around its axis. */
export const gimbal = (t: Vec, group = FLAT): Vec[] => [axesOf(times(group, matrix([0, t[1], t[2]])))[0], axesOf(times(group, matrix([0, 0, t[2]])))[1], axesOf(group)[2]]
export const axesOf = (t: Matrix): Vec[] => [0, 1, 2].map((i) => map((j) => t[j][i]))
export function cornersOf(m: Model, c: Cube): Vec[] {
  const p = placed(m, c)
  return Array.from({ length: 8 }, (_, n) => { const v = apply(p.turn, map((i) => (n & (1 << i) ? p.half[i] : -p.half[i]))); return map((i) => p.center[i] + v[i]) })
}
/** Where a group or cube turns around, in the model. */
export const pivotOf = (m: Model, c: Cube): Vec => { const g = groupOf(m, c); return g ? around(matrix(g.turn), g.pivot, c.pivot) : c.pivot }

/** The cube with another pivot, staying where it is. */
export function withPivot(c: Cube, pivot: Vec): Cube {
  const m = matrix(c.turn), center = around(m, c.pivot, centerOf(c)), back = undo(m, map((i) => center[i] - pivot[i])), half = map((i) => (c.to[i] - c.from[i]) / 2)
  return { ...c, pivot, from: map((i) => tidy(back[i] + pivot[i] - half[i])), to: map((i) => tidy(back[i] + pivot[i] + half[i])) }
}
/** The cube out of its group, staying where it is. */
function loose(m: Model, c: Cube): Cube {
  const p = placed(m, c), pivot = map((i) => tidy(pivotOf(m, c)[i])), back = undo(p.turn, map((i) => p.center[i] - pivot[i]))
  return { ...c, group: undefined, pivot, turn: angles(p.turn), from: map((i) => tidy(back[i] + pivot[i] - p.half[i])), to: map((i) => tidy(back[i] + pivot[i] + p.half[i])) }
}

/** The cube in a group, staying where it is: `loose` the other way round. */
function joined(m: Model, c: Cube, g: Group): Cube {
  const out = c.group === undefined ? c : loose(m, c), t = matrix(g.turn)
  if (!isTurned(g.turn)) return { ...out, group: g.id }
  const into = (v: Vec): Vec => { const r = undo(t, map((i) => v[i] - g.pivot[i])); return map((i) => r[i] + g.pivot[i]) }
  const world = matrix(out.turn), turn = times(axesOf(t) as Matrix, world), pivot = map((i) => tidy(into(out.pivot)[i])), center = into(around(world, out.pivot, centerOf(out))), back = undo(turn, map((i) => center[i] - pivot[i]))
  return { ...out, group: g.id, pivot, turn: angles(turn), from: map((i) => tidy(back[i] + pivot[i] - (out.to[i] - out.from[i]) / 2)), to: map((i) => tidy(back[i] + pivot[i] + (out.to[i] - out.from[i]) / 2)) }
}

// ── The texture's layout ──

const boxOf = (c: Cube, detail: number): Vec => map((i) => Math.max(0, Math.ceil((c.to[i] - c.from[i]) * detail - 1e-6)))
/** A side's place on the texture: x, y, w, h. Around the middle row the sides follow each other, and the top sits on the south side.
 *  A mob's is the game's own layout, the same one seen from the north. */
export function regionOf({ at: [x, y], box: [w, h, d] }: Cube, side: Side, mob: boolean): [number, number, number, number] {
  switch (mob ? AROUND[side] : side) {
    case 'west': return [x, y + d, d, h]
    case 'south': return [x + d, y + d, w, h]
    case 'east': return [x + d + w, y + d, d, h]
    case 'north': return [x + d * 2 + w, y + d, w, h]
    case 'up': return [x + d, y, w, d]
    case 'down': return [x + d + w, y, w, d]
  }
}
const AROUND: Record<Side, Side> = { up: 'up', down: 'down', north: 'south', south: 'north', west: 'east', east: 'west' }
/** The cube and side a pixel of the texture is on. */
export function sideOn(m: Model, [px, py]: Point): { id: number; side: Side } | null {
  for (const c of m.cubes) for (const side of SIDES) { const [x, y, w, h] = regionOf(c, side, m.kind === 'mob'); if (px >= x && py >= y && px < x + w && py < y + h) return { id: c.id, side } }
  return null
}
/** The part of the texture a pixel is in: its side's. */
export const partOn = (m: Model, p: Point): Rect | null => { const on = sideOn(m, p); return on && regionOf(m.cubes.find((c) => c.id === on.id)!, on.side, m.kind === 'mob') }
/** A picture as paint on these sides, on the active layer: a block's width of it is 16 long and it repeats, like in the game, or it is stretched over each side. */
export function cover(doc: Doc, sides: { id: number; side: Side }[], img: Image, stretched: boolean): Doc {
  const d = settle(doc, doc.active), m = d.model!, mob = m.kind === 'mob', px = activeLayer(d).px.slice(), to = words(px)
  for (const { id, side } of sides) {
    const [x, y, w, h] = regionOf(m.cubes.find((c) => c.id === id)!, side, mob), one = blank(w, h), from = words(one)
    const tw = stretched ? w : 16 * m.detail, th = stretched ? h : Math.max(1, (tw * img.h) / img.w)
    for (let j = 0; j < h; j += th) for (let i = 0; i < w; i += tw) drawFloat(one, w, h, floatOf(img, i, j, tw, th, img.w > tw || img.h > th))
    // A mob's top and bottom lie on the texture the other way round.
    const back = mob && (side === 'up' || side === 'down'), upside = mob && side === 'up'
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) to[(y + j) * d.w + x + i] = from[(upside ? h - 1 - j : j) * w + (back ? w - 1 - i : i)]
  }
  const own = (c: Cube): Cube => { const mine = sides.filter((s) => s.id === c.id); return mine.length ? { ...c, faces: { ...c.faces, ...Object.fromEntries(mine.map((s) => [s.side, {}])) } } : c }
  return { ...withLayer(d, activeLayer(d).id, { px, visible: true }), model: { ...m, cubes: m.cubes.map(own) } }
}
/** Gives every cube its place, tallest first in rows. null: no texture is large enough. */
function layOut(cubes: Cube[], detail: number): { cubes: Cube[]; sheet: number } | null {
  const sized = cubes.map((c) => ({ c, box: boxOf(c, detail) })).map((s) => ({ ...s, w: 2 * (s.box[0] + s.box[2]), h: s.box[1] + s.box[2] }))
  const order = [...sized].sort((a, b) => b.h - a.h || b.w - a.w || a.c.id - b.c.id)
  for (let sheet = 16 * detail; sheet <= MAX_SHEET; sheet *= 2) {
    const at = new Map<number, [number, number]>()
    let x = 0, y = 0, row = 0
    for (const s of order) {
      if (x + s.w > sheet) { x = 0; y += row; row = 0 }
      if (s.w > sheet || y + s.h > sheet) break
      at.set(s.c.id, [x, y]); x += s.w; row = Math.max(row, s.h)
    }
    if (at.size === cubes.length) return { sheet, cubes: sized.map(({ c, box }) => ({ ...c, box, at: at.get(c.id)! })) }
  }
  return null
}

/** Colours new cubes start in, so they tell apart before anything is painted. */
const START = ['#a87b45', '#b3563e', '#6f8f4e', '#4f7f9b', '#c7a14a', '#80608f', '#8d8d93', '#c98a6b']
const packed = (hex: string) => { const n = parseInt(hex.slice(1), 16); return (0xff000000 | ((n & 255) << 16) | (n & 0xff00) | (n >> 16)) >>> 0 }
/** Where a cube's paint comes from when it is not the cube itself: a copy, or a mirrored one. */
export type Source = { doc: Doc; cube: Cube; flip?: boolean }
const OPPOSITE: Partial<Record<Side, Side>> = { west: 'east', east: 'west' }

/** The texture for a changed model: laid out again, every side keeping its paint. A side that grew goes on with its last
 *  pixels, a new cube starts in one colour. null: it no longer fits the largest texture. */
export function rebuild(doc: Doc, model: Model, from: Map<number, Source> = new Map(), colors: Map<number, string> = new Map()): Doc | null {
  const old = doc.model, laid = layOut(model.cubes, model.detail)
  if (!laid) return null
  const next: Model = { ...model, ...laid }, { sheet } = laid, mob = next.kind === 'mob'
  const before = new Map(old?.cubes.map((c) => [c.id, c]))
  if (old && !from.size && sheet === doc.w && next.cubes.length === old.cubes.length && next.cubes.every((c) => { const o = before.get(c.id); return o && [0, 1, 2].every((i) => o.box[i] === c.box[i]) && o.at[0] === c.at[0] && o.at[1] === c.at[1] })) return { ...doc, model: next }
  const base = settle(doc), others = new Map<Doc, Uint32Array>()
  const layers = base.layers.map((l, first) => {
    const px = freshPixels(sheet, sheet), to = words(px)
    let any = false
    for (const c of next.cubes) {
      const source = from.get(c.id), same = !source || source.doc === doc, cube = source?.cube ?? before.get(c.id)
      let src: Uint32Array | null = null, width = doc.w
      if (cube && same) src = isUntouched(l.px) ? null : words(l.px)
      else if (cube && source && !first) {
        // From another model: its layers as one picture, on the lowest layer here.
        if (!others.has(source.doc)) others.set(source.doc, words(compose(source.doc)))
        src = others.get(source.doc)!; width = source.doc.w
      }
      if (cube && !src) continue
      if (!cube && first) continue
      const color = packed(colors.get(c.id) ?? START[c.id % START.length])
      for (const side of SIDES) {
        const [x, y, w, h] = regionOf(c, side, mob), was = (source?.doc ?? doc).model?.kind === 'mob'
        const [ox, oy, ow, oh] = cube ? regionOf(cube, source?.flip ? OPPOSITE[side] ?? side : side, was) : [0, 0, 0, 0]
        // A mob's top and bottom lie on the texture the other way round.
        const over = mob !== was && (side === 'up' || side === 'down'), back = !!source?.flip !== over, upside = over && side === 'up'
        if (cube && (!ow || !oh) && first) continue
        any = true
        for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
          const u = Math.min(i, ow - 1), v = Math.min(j, oh - 1)
          to[(y + j) * sheet + x + i] = src && ow && oh ? src[(oy + (upside ? oh - 1 - v : v)) * width + ox + (back ? ow - 1 - u : u)] : color
        }
      }
    }
    // Pixels known to be empty stay marked as such.
    return { ...l, px: any ? new Uint8ClampedArray(px) as Pixels : px }
  })
  return { ...base, w: sheet, h: sheet, layers, model: next }
}

/** A model and its texture from cubes alone. */
export function start(model: Omit<Model, 'sheet'>, layer: string, colors?: Map<number, string>): Doc {
  const empty: Doc = { w: 16, h: 16, layers: [{ id: 1, name: layer, visible: true, opacity: 1, px: blank(16, 16) }], active: 1 }
  const d = rebuild(empty, { ...model, sheet: 16 }, undefined, colors)
  if (!d) throw new Error('this model needs a texture larger than 4096 pixels')
  return d
}

// ── To the game's own shape ──

/** The cubes as the game's elements, with the cube each is: what the 3D view draws. */
export function elementsOf(m: Model, all = false): { elements: ModelElement[]; ids: number[] } {
  const out = { elements: [] as ModelElement[], ids: [] as number[] }
  for (const c of m.cubes) {
    if (!all && (c.hidden || groupOf(m, c)?.hidden)) continue
    out.elements.push(elementOf(m, c)); out.ids.push(c.id)
  }
  return out
}
function elementOf(m: Model, c: Cube): ModelElement {
  const { center, half, turn } = placed(m, c), [x, y, z] = angles(turn), k = 16 / m.sheet
  const faces: ModelElement['faces'] = {}
  // While a cube is being resized its sides keep the paint they have, stretched.
  const live = boxOf(c, m.detail).some((n, i) => n !== c.box[i]), exact = live ? c.box : map((i) => (c.to[i] - c.from[i]) * m.detail)
  for (const side of SIDES) {
    const f = c.faces[side] ?? {}, [a, b] = AXES[side]
    if (f.off || !half[a] || !half[b]) continue
    if (f.tex) { faces[side] = { texture: f.tex, uv: f.uv, rotation: f.turn, tintindex: f.tint }; continue }
    const [u, v] = regionOf(c, side, m.kind === 'mob'), uv = [u * k, v * k, (u + exact[a]) * k, (v + exact[b]) * k]
    faces[side] = { texture: OWN, uv: m.kind !== 'mob' ? uv : side === 'up' ? [uv[2], uv[3], uv[0], uv[1]] : side === 'down' ? [uv[2], uv[1], uv[0], uv[3]] : uv }
  }
  return { from: map((i) => tidy(center[i] - half[i])), to: map((i) => tidy(center[i] + half[i])), ...(x || y || z ? { rotation: { origin: map((i) => tidy(center[i])), x, y, z } } : {}), faces }
}
/** Which axes run along a side's picture, across and down, and whether they run backwards. */
const AXES: Record<Side, [number, number, boolean, boolean]> = { up: [0, 2, false, false], down: [0, 2, false, true], north: [0, 1, true, true], south: [0, 1, false, true], west: [2, 1, false, true], east: [2, 1, true, true] }
const FACING: Record<Side, [axis: number, end: 0 | 1]> = { west: [0, 0], east: [0, 1], down: [1, 0], up: [1, 1], north: [2, 0], south: [2, 1] }

/** The point of a side's picture at a fraction across and down it. The picture may be turned. */
function uvAt([u1, v1, u2, v2]: number[], turn: number, s: number, t: number): [number, number] {
  const corners = [[u1, v1], [u1, v2], [u2, v2], [u2, v1]], at = (i: number) => corners[(i + turn / 90) % 4], [o, a, b] = [at(0), at(3), at(1)]
  return [o[0] + s * (a[0] - o[0]) + t * (b[0] - o[0]), o[1] + s * (a[1] - o[1]) + t * (b[1] - o[1])]
}
/** The part of a side's picture between two fractions of it, across and down. */
export function cutUV(uv: number[], turn: number, s0: number, t0: number, s1: number, t1: number): number[] {
  const a = uvAt(uv, turn, s0, t0), b = uvAt(uv, turn, s1, t1)
  return (turn === 0 ? [a[0], a[1], b[0], b[1]] : turn === 90 ? [a[0], b[1], b[0], a[1]] : turn === 180 ? [b[0], b[1], a[0], a[1]] : [b[0], a[1], a[0], b[1]]).map((n) => tidy(n, 1e6))
}

/** One of the game's textures on a side, as many pixels of it as the side is large.
 *  shortcut: a side longer than a block stretches the picture, since the game cannot repeat it; cut such a cube in two if it must repeat. */
export const gameFace = (c: Cube, side: Side, tex: string): Face => { const [a, b] = AXES[side]; return { tex, uv: [0, 0, ...[a, b].map((i) => Math.max(1, Math.min(16, c.to[i] - c.from[i])))] } }

export type BakedFace = { uv: number[]; texture: string; rotation?: number; tintindex?: number; cullface?: Side }
export type Baked = { at: Vec; elements: (Omit<ModelElement, 'faces'> & { faces: Record<string, BakedFace> })[]; /** Solid boxes, from and to. */ solid: number[][] }

/** The model as the game's files need it: one part per space, all inside the game's limits. A large block is cut where one
 *  space ends and the next begins; the cuts themselves have no side, so nothing shows between them. */
export function bake(m: Model): { parts: Baked[]; textures: Record<string, string> } {
  const parts = new Map<string, Baked>(), textures: Record<string, string> = {}, keys = new Map<string, string>(), large = m.size.some((n) => n > 1)
  const part = (at: Vec) => { const k = at.join(); if (!parts.has(k)) parts.set(k, { at, elements: [], solid: [] }); return parts.get(k)! }
  part([0, 0, 0])
  const space = (v: number, i: number) => Math.max(0, Math.min(m.size[i] - 1, Math.floor(v / 16)))
  for (const e of elementsOf(m, true).elements) {
    const from = e.from as Vec, to = e.to as Vec, size = map((i) => to[i] - from[i]), r = e.rotation
    // Straight cubes are cut at the borders between spaces, turned ones along themselves so each piece stays near its space.
    const cuts = [0, 1, 2].map((i) => {
      const inner = !large ? [] : r ? Array.from({ length: Math.ceil(size[i] / 16) - 1 }, (_, n) => from[i] + (size[i] * (n + 1)) / Math.ceil(size[i] / 16))
        : Array.from({ length: m.size[i] - 1 }, (_, n) => (n + 1) * 16).filter((p) => p > from[i] && p < to[i])
      return [from[i], ...inner, to[i]]
    })
    const turn = r ? matrix([r.x ?? 0, r.y ?? 0, r.z ?? 0]) : FLAT
    for (let a = 0; a + 1 < cuts[0].length; a++) for (let b = 0; b + 1 < cuts[1].length; b++) for (let c = 0; c + 1 < cuts[2].length; c++) {
      const n = [a, b, c], lo = map((i) => cuts[i][n[i]]), hi = map((i) => cuts[i][n[i] + 1])
      const center = r ? around(turn, r.origin as Vec, map((i) => (lo[i] + hi[i]) / 2)) : map((i) => (lo[i] + hi[i]) / 2)
      const at = map((i) => space(center[i], i)), faces: Record<string, BakedFace> = {}
      for (const side of SIDES) {
        const f = e.faces[side], [axis, end] = FACING[side]
        if (!f || n[axis] !== (end ? cuts[axis].length - 2 : 0)) continue
        const [u, v, ub, vb] = AXES[side], part = (i: number, back: boolean) => { const [p, q] = size[i] ? [(lo[i] - from[i]) / size[i], (hi[i] - from[i]) / size[i]] : [0, 1]; return back ? [1 - q, 1 - p] : [p, q] }
        const [s0, s1] = part(u, ub), [t0, t1] = part(v, vb)
        if (!keys.has(f.texture)) { const k = f.texture === OWN ? OWN : `game${keys.size}`; keys.set(f.texture, k); textures[k] = f.texture === OWN ? '' : f.texture }
        const edge = (end ? hi : lo)[axis] - at[axis] * 16
        faces[side] = { uv: cutUV(f.uv ?? defaultUV(from, to, side), f.rotation ?? 0, s0, t0, s1, t1), texture: '#' + keys.get(f.texture), ...(f.rotation ? { rotation: f.rotation } : {}), ...(f.tintindex === undefined ? {} : { tintindex: f.tintindex }), ...(!r && edge === end * 16 ? { cullface: side } : {}) }
      }
      if (!Object.keys(faces).length) continue // the inside of a large cube
      const here = map((i) => center[i] - at[i] * 16)
      part(at).elements.push({ from: map((i) => tidy(here[i] - (hi[i] - lo[i]) / 2)), to: map((i) => tidy(here[i] + (hi[i] - lo[i]) / 2)), ...(r ? { rotation: { ...r, origin: map((i) => tidy(here[i])) } } : {}), faces })
    }
  }
  if (m.kind === 'block') solids(m, part)
  return { parts: [...parts.values()], textures }
}
/** shortcut: a turned cube is solid as the straight box around it, which is all the game's shapes can be without cutting it in steps. */
function solids(m: Model, part: (at: Vec) => Baked) {
  if (m.solid === 'none') return
  const boxes = m.solid === 'full' ? [[0, 0, 0, ...m.size.map((n) => n * 16)]] : m.cubes.map((c) => { const p = cornersOf(m, c); return [...map((i) => Math.min(...p.map((v) => v[i]))), ...map((i) => Math.max(...p.map((v) => v[i])))] })
  for (const b of boxes) for (let x = 0; x < m.size[0]; x++) for (let y = 0; y < m.size[1]; y++) for (let z = 0; z < m.size[2]; z++) {
    const at: Vec = [x, y, z], lo = map((i) => Math.max(0, b[i] - at[i] * 16)), hi = map((i) => Math.min(16, b[i + 3] - at[i] * 16))
    if (lo.every((v, i) => v < hi[i] - 1e-6)) part(at).solid.push([...lo, ...hi].map((v) => tidy(v)))
  }
}

/** Whether every cube is where the game can show it: at most one space past the model on each side. The game measures a
 *  cube before turning it; a large block is cut in pieces that each have to be near a space, so there it counts turned. */
export const fits = (m: Model) => m.cubes.every((c) => {
  if (m.kind === 'mob') return cornersOf(m, c).every((v) => v.every((n) => n >= -64 && n <= 80)) // the game has no limit; this is ours
  const p = placed(m, c), ends = m.size.some((n) => n > 1) ? cornersOf(m, c) : [map((i) => p.center[i] - p.half[i]), map((i) => p.center[i] + p.half[i])]
  return ends.every((v) => v.every((n, i) => n >= -16 - 1e-6 && n <= m.size[i] * 16 + 16 + 1e-6))
})

// ── Changing it ──

/** What is picked: cubes, or a whole group. */
export type Picked = { cubes: number[]; group?: number }
export const membersOf = (m: Model, p: Picked): Cube[] => m.cubes.filter((c) => (p.group === undefined ? p.cubes.includes(c.id) : c.group === p.group))
const free = (m: Model) => Math.max(0, ...m.cubes.map((c) => c.id), ...m.groups.map((g) => g.id)) + 1
const change = (m: Model, p: Picked, cube: (c: Cube) => Cube, group: (g: Group) => Group = (g) => g): Model => { const ids = new Set(membersOf(m, p).map((c) => c.id)); return { ...m, cubes: m.cubes.map((c) => (ids.has(c.id) ? cube(c) : c)), groups: m.groups.map((g) => (g.id === p.group ? group(g) : g)) } }
/** What is picked after a Ctrl-click on these cubes: they too, or without them when all were. A picked group counts as its cubes. */
export function pickMore(m: Model, p: Picked, ids: number[]): Picked {
  const had = p.group === undefined ? p.cubes : membersOf(m, p).map((c) => c.id)
  return { cubes: ids.every((i) => had.includes(i)) ? had.filter((i) => !ids.includes(i)) : [...new Set([...had, ...ids])] }
}
export const isLocked = (m: Model, p: Picked) => membersOf(m, p).some((c) => c.locked || groupOf(m, c)?.locked)
export const withCube = (m: Model, id: number, f: (c: Cube) => Cube) => change(m, { cubes: [id] }, f)
export const withGroup = (m: Model, id: number, patch: Partial<Group>): Model => ({ ...m, groups: m.groups.map((g) => (g.id === id ? { ...g, ...patch } : g)) })

const shift = (v: Vec, d: Vec): Vec => map((i) => tidy(v[i] + d[i]))
/** by is along the axes the cubes move on: their group's, or the model's for a group. */
export const move = (m: Model, p: Picked, by: Vec): Model => change(m, p, (c) => ({ ...c, from: shift(c.from, by), to: shift(c.to, by), pivot: shift(c.pivot, by) }), (g) => ({ ...g, pivot: shift(g.pivot, by) }))
/** One end of a cube further out or in; it stops at nothing. A pivot in the middle stays in the middle. */
export function stretch(m: Model, id: number, axis: number, end: 'from' | 'to', by: number): Model {
  return withCube(m, id, (c) => {
    const v = [...c[end]] as Vec, mid = centerOf(c), centred = !isTurned(c.turn) && c.pivot.every((n, i) => Math.abs(n - mid[i]) < 1e-6)
    if (m.kind === 'mob') by = Math.round(c.to[axis] - c.from[axis] + (end === 'to' ? by : -by)) * (end === 'to' ? 1 : -1) - (c.to[axis] - c.from[axis]) * (end === 'to' ? 1 : -1) // the game's texture layout needs whole sizes
    v[axis] = tidy(end === 'to' ? Math.max(c.from[axis], v[axis] + by) : Math.min(c.to[axis], v[axis] + by))
    const next = { ...c, [end]: v }
    return centred ? { ...next, pivot: centerOf(next) } : next
  })
}
export const setTurn = (m: Model, p: Picked, turn: Vec): Model => (p.group === undefined ? change(m, p, (c) => ({ ...c, turn })) : withGroup(m, p.group, { turn }))
/** Turned like a ball under the hand: degrees around the screen's x and y. view: right, up and towards the eye, as they lie in the model. */
export function roll(m: Model, p: Picked, view: Vec[], x: number, y: number): Model {
  const one = membersOf(m, p)[0], g = m.groups.find((x) => x.id === p.group), was = (g ?? one).turn, group = g ? FLAT : placed(m, one).group
  const by = times(axesOf(view as Matrix) as Matrix, times(matrix([x, y, 0]), view as Matrix)), a = angles(times(axesOf(group) as Matrix, times(by, times(group, matrix(was)))))
  // Every turn can be written in two ways: the one nearer to what it was, so the numbers do not jump.
  const short = (n: number) => ((((n + 180) % 360) + 360) % 360) - 180, far = (v: Vec) => v.reduce((sum, n, i) => sum + Math.abs(short(n - was[i])), 0), b: Vec = [a[0] + 180, 180 - a[1], a[2] + 180]
  return setTurn(m, p, (far(b) < far(a) ? b : a).map((n) => short(Math.round(n))) as Vec)
}
/** Another pivot for a group, its cubes staying where they are. */
export function setGroupPivot(m: Model, id: number, pivot: Vec): Model {
  const g = m.groups.find((x) => x.id === id)!, t = matrix(g.turn), was = undo(t, map((i) => pivot[i] - g.pivot[i])), by = map((i) => pivot[i] - g.pivot[i] - was[i])
  return change(m, { cubes: [], group: id }, (c) => ({ ...c, from: shift(c.from, by), to: shift(c.to, by), pivot: shift(c.pivot, by) }), (x) => ({ ...x, pivot }))
}

export function addCube(m: Model, name: string, from: Vec = [4, 0, 4], to: Vec = [12, 8, 12]): { model: Model; id: number } {
  const id = free(m)
  return { id, model: { ...m, cubes: [...m.cubes, { id, name, from, to, pivot: centerOf({ from, to }), turn: [0, 0, 0], faces: {}, at: [0, 0], box: [0, 0, 0] }] } }
}
/** A cube from another kind of model as a mob can have it: whole sizes, and its own paint only. */
const tame = (m: Model, c: Cube): Cube => (m.kind !== 'mob' ? c : { ...c, to: map((i) => tidy(c.from[i] + Math.round(c.to[i] - c.from[i]))), faces: Object.fromEntries(Object.entries(c.faces).filter(([, f]) => !f.tex)) })
/** Copies of cubes (and their group), from this model or another. sources tells rebuild where their paint is. */
export function paste(m: Model, doc: Doc, picked: Picked): { model: Model; picked: Picked; sources: Map<number, Source> } {
  let id = free(m)
  const sources = new Map<number, Source>(), other = doc.model!, g = other.groups.find((x) => x.id === picked.group), group = g && { ...g, id: id++ }
  const cubes = membersOf(other, picked).map((c) => {
    // A copy of a grouped cube stays in the group only next to the original.
    const own = group || m.groups.some((x) => x.id === c.group && other.groups.includes(x)) ? c : loose(other, c), next = tame(m, { ...own, id: id++, ...(group ? { group: group.id } : {}) })
    sources.set(next.id, { doc, cube: c })
    return next
  })
  return { sources, picked: group ? { cubes: [], group: group.id } : { cubes: cubes.map((c) => c.id) }, model: { ...m, cubes: [...m.cubes, ...cubes], groups: group ? [...m.groups, group] : m.groups } }
}
export function remove(m: Model, p: Picked): Model {
  const ids = new Set(membersOf(m, p).map((c) => c.id)), cubes = m.cubes.filter((c) => !ids.has(c.id))
  return { ...m, cubes, groups: m.groups.filter((g) => g.id !== p.group && cubes.some((c) => c.group === g.id)) }
}
/** Left and right swapped around the middle of the model, paint included. */
export function mirror(m: Model, doc: Doc, p: Picked): { model: Model; sources: Map<number, Source> } {
  const w = m.size[0] * 16, flip = (v: Vec): Vec => [tidy(w - v[0]), v[1], v[2]], back = (t: Vec): Vec => [t[0], tidy(-t[1]), tidy(-t[2])]
  const sources = new Map<number, Source>(membersOf(m, p).map((c) => [c.id, { doc, cube: c, flip: true }]))
  const face = (f?: Face): Face | undefined => (f?.uv && f.tex ? { ...f, uv: f.turn === 90 || f.turn === 270 ? [f.uv[0], f.uv[3], f.uv[2], f.uv[1]] : [f.uv[2], f.uv[1], f.uv[0], f.uv[3]] } : f)
  const model = change(m, p, (c) => ({ ...c, from: [tidy(w - c.to[0]), c.from[1], c.from[2]], to: [tidy(w - c.from[0]), c.to[1], c.to[2]], pivot: flip(c.pivot), turn: back(c.turn),
    faces: Object.fromEntries(SIDES.flatMap((s) => { const f = face(c.faces[OPPOSITE[s] ?? s]); return f ? [[s, f]] : [] })) }), (g) => ({ ...g, pivot: flip(g.pivot), turn: back(g.turn) }))
  return { model, sources }
}
/** What stops if the group goes: the animations it moves in, and whether it follows what the mob looks at. */
export const movesIn = (m: Model, g: Group) => ({ animations: (m.animations ?? []).filter((a) => Object.values(a.keys[g.id] ?? {}).some((l) => l?.length)).map((a) => a.name), look: !!g.look })
const moves = (m: Model, g: Group) => { const x = movesIn(m, g); return x.look || x.animations.length > 0 }
/** The moving groups all the picked cubes can go to. A group that gives up its last cube loses its movement, so every other one has to keep some. */
export function takers(m: Model, p: Picked): Group[] {
  const own = membersOf(m, p), moving = m.groups.filter((g) => own.some((c) => c.group === g.id) && moves(m, g)), keeps = (g: Group) => m.cubes.some((c) => c.group === g.id && !own.includes(c))
  return moving.filter((g) => moving.every((o) => o === g || keeps(o)))
}
/** Puts the picked cubes in one group. The group some of them are in takes the others and stays what it is; of several, the one
 *  that moves does, and without one that moves they become a new group. Of several that move, the one the cubes can go to (takers):
 *  `into`, when more than one could. null: none can, or somebody has to say which. */
export function group(m: Model, p: Picked, name: string, into?: number): { model: Model; picked: Picked } | null {
  const own = membersOf(m, p), homes = m.groups.filter((g) => own.some((c) => c.group === g.id)), moving = homes.filter((g) => moves(m, g)), id = free(m), can = takers(m, p)
  const taker = can.find((g) => g.id === into) ?? (can.length === 1 ? can[0] : undefined)
  if (moving.length > 1 && !taker) return null
  const home = taker ?? (homes.length === 1 ? homes[0] : undefined), full = (cubes: Cube[], more: Group[] = []) => [...m.groups.filter((g) => cubes.some((c) => c.group === g.id)), ...more]
  if (home && own.some((c) => c.group !== home.id)) {
    const cubes = m.cubes.map((c) => (own.includes(c) && c.group !== home.id ? joined(m, c, home) : c))
    return { picked: { cubes: [], group: home.id }, model: { ...m, cubes, groups: full(cubes) } }
  }
  if (home && m.cubes.every((c) => c.group !== home.id || own.includes(c))) return { picked: { cubes: [], group: home.id }, model: m }
  if (home && moving.length) { // some of its cubes, for a group of their own: they go on moving as they did
    const cubes = m.cubes.map((c) => (own.includes(c) ? { ...c, group: id } : c))
    return { picked: { cubes: [], group: id }, model: { ...m, cubes, groups: full(cubes, [{ ...home, id, name }]), animations: m.animations?.map((a) => (a.keys[home.id] ? { ...a, keys: { ...a.keys, [id]: a.keys[home.id] } } : a)) } }
  }
  const members = own.map((c) => (c.group === undefined ? c : loose(m, c))), all = members.flatMap((c) => [c.from, c.to])
  const pivot = map((i) => tidy((Math.min(...all.map((v) => v[i])) + Math.max(...all.map((v) => v[i]))) / 2))
  const cubes = m.cubes.map((c) => { const mine = members.find((x) => x.id === c.id); return mine ? { ...mine, group: id } : c })
  return { picked: { cubes: [], group: id }, model: { ...m, cubes, groups: full(cubes, [{ id, name, pivot, turn: [0, 0, 0] }]) } }
}
export const ungroup = (m: Model, id: number): Model => ({ ...m, cubes: m.cubes.map((c) => (c.group === id ? loose(m, c) : c)), groups: m.groups.filter((g) => g.id !== id) })

// ── Ready-made shapes, and models from files ──

const SHAPES = {
  cube: [[0, 0, 0, 16, 16, 16]],
  slab: [[0, 0, 0, 16, 8, 16]],
  chair: [[2, 7, 2, 14, 9, 14], [2, 9, 12, 14, 20, 14], [2, 0, 2, 4, 7, 4], [12, 0, 2, 14, 7, 4], [2, 0, 12, 4, 7, 14], [12, 0, 12, 14, 7, 14]],
  table: [[0, 14, 0, 16, 16, 16], [1, 0, 1, 3, 14, 3], [13, 0, 1, 15, 14, 3], [1, 0, 13, 3, 14, 15], [13, 0, 13, 15, 14, 15]],
  lamp: [[5, 0, 5, 11, 1, 11], [7, 1, 7, 9, 9, 9], [4, 9, 4, 12, 15, 12]],
  empty: [],
} satisfies Record<string, number[][]>
export type Shape = keyof typeof SHAPES
export const SHAPE_NAMES = Object.keys(SHAPES) as Shape[]
const LAMP = ['#6b6f7a', '#6b6f7a', '#f2d58a']

export function shaped(shape: Shape, kind: Model['kind'], detail: number, cube: string, layer: string): Doc {
  let m: Model = { kind, size: [1, 1, 1], solid: 'cubes', detail, sheet: 16, cubes: [], groups: [] }
  SHAPES[shape].forEach((b, i) => { m = addCube(m, `${cube} ${i + 1}`, b.slice(0, 3) as Vec, b.slice(3) as Vec).model })
  return start(m, layer, new Map(m.cubes.map((c, i) => [c.id, shape === 'lamp' ? LAMP[i] : START[0]])))
}

export const defaultUV = ([x1, y1, z1]: Vec, [x2, y2, z2]: Vec, side: Side): number[] =>
  ({ up: [x1, z1, x2, z2], down: [x1, 16 - z2, x2, 16 - z1], north: [16 - x2, 16 - y2, 16 - x1, 16 - y1], south: [x1, 16 - y2, x2, 16 - y1], west: [z1, 16 - y2, z2, 16 - y1], east: [16 - z2, 16 - y2, 16 - z1, 16 - y1] })[side]

/** A model of the game's format as one to go on with. own: the pictures that came with it, which become its own texture; every other one is the game's and stays a reference. */
export function imported(from: PackModel, kind: Model['kind'], own: Map<string, Image>, cube: string, layer: string): Doc {
  const cubes = from.elements.map((e, i): Cube => {
    const r = e.rotation, origin = (r?.origin ?? [8, 8, 8]) as Vec, turn: Vec = r?.axis ? map((k) => ('xyz'[k] === r.axis ? r.angle ?? 0 : 0)) : [r?.x ?? 0, r?.y ?? 0, r?.z ?? 0]
    // rescale makes the cube longer so its ends still reach the block's: the same as a longer cube.
    const k = r?.rescale && r.axis ? 1 / Math.max(Math.abs(Math.cos(rad(r.angle ?? 0))), Math.abs(Math.sin(rad(r.angle ?? 0)))) : 1
    const grown = (v: number[]) => map((n) => tidy('xyz'[n] === r?.axis ? v[n] : origin[n] + (v[n] - origin[n]) * k)), a = grown(e.from), b = grown(e.to)
    const lo = map((n) => Math.min(a[n], b[n])), hi = map((n) => Math.max(a[n], b[n]))
    const faces = Object.fromEntries(SIDES.map((s): [Side, Face] => { const f = e.faces[s]; return [s, !f ? { off: true } : { tex: f.texture, uv: f.uv?.length === 4 ? f.uv : defaultUV(e.from as Vec, e.to as Vec, s), ...(f.rotation ? { turn: f.rotation } : {}), ...(f.tintindex === undefined ? {} : { tint: f.tintindex }) }] }))
    return { id: i + 1, name: `${cube} ${i + 1}`, from: lo, to: hi, pivot: r ? origin : centerOf({ from: lo, to: hi }), turn, faces, at: [0, 0], box: [0, 0, 0] }
  })
  const lows = cubes.flatMap((c) => [c.from, c.to]), size = map((i) => (kind === 'item' ? 1 : Math.max(1, Math.min(MAX_SPACES, Math.ceil((Math.max(16, ...lows.map((v) => v[i])) - 16) / 16)))))
  const sharp = Math.max(1, ...[...own.values()].map((p) => p.w / 16)), detail = sharp >= 4 ? 4 : sharp >= 2 ? 2 : 1
  const d = start({ kind, size, solid: 'cubes', detail, cubes, groups: [] }, layer)
  const px = d.layers[0].px.slice(), to = words(px)
  const model: Model = { ...d.model!, cubes: d.model!.cubes.map((c) => ({ ...c, faces: Object.fromEntries(SIDES.map((s): [Side, Face] => {
    const f = c.faces[s]!, img = f.tex ? own.get(f.tex) : undefined
    if (!img) return [s, f]
    const [x, y, w, h] = regionOf(c, s, false), src = words(img.px)
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const at = uvAt(f.uv!, f.turn ?? 0, (i + 0.5) / w, (j + 0.5) / h)
      const pick = (n: number, max: number) => Math.max(0, Math.min(max - 1, Math.floor((n / 16) * max)))
      to[(y + j) * d.w + x + i] = src[pick(at[1], img.h) * img.w + pick(at[0], img.w)]
    }
    return [s, {}]
  })) })) }
  return { ...d, model, layers: [{ ...d.layers[0], px }] }
}
/** A stored model, checked: a damaged file must not take the page down. */
export function readModel(raw: unknown): Model {
  const m = raw as Model
  if (!m || !Array.isArray(m.cubes) || !Array.isArray(m.groups) || !Array.isArray(m.size) || !(m.sheet > 0)) throw new Error('this model is damaged')
  return m
}
