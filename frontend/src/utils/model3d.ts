import type { PackModel } from '../api/types'
import type { Image } from './pixels'

/* Draws a Minecraft block or item model from its textures, the way the
 * inventory does (no perspective, sides shaded by where they face). It fills
 * a plain pixel buffer with a depth buffer: no WebGL, which some webviews
 * lack, and every canvas pixel knows the texture pixel it shows, which is what
 * painting on the model needs. Units are sixteenths of a block; x is east,
 * y up, z south, like in the game. */

type Vec = [number, number, number]
/** A flat side: corner o, edges du and dv; the texture pixel at (s, t) along them is uv + s·us + t·ut. */
type Quad = { /** Which element it is a side of (-1: a flat item), and which side. */ el: number; side: string; path: string; o: Vec; du: Vec; dv: Vec; uv: [number, number]; us: [number, number]; ut: [number, number]; shade: number; tint: [number, number, number] | null }
export type Camera = { yaw: number; pitch: number; zoom: number; panX: number; panY: number }
export type Hit = { path: string; x: number; y: number }
/** center and span: what the view turns around and how much of it fits, for models larger than a block. */
export type Scene = { quads: Quad[]; flat: boolean; center?: Vec; span?: number }

/** The inventory's angle for blocks; almost face on for flat items. */
export const startCamera = (flat: boolean): Camera => ({ yaw: flat ? -0.45 : (225 * Math.PI) / 180, pitch: flat ? 0.2 : Math.PI / 6, zoom: 1, panX: 0, panY: 0 })

const add = (a: Vec, b: Vec, k = 1): Vec => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const turn = (v: Vec, axis: 'x' | 'y' | 'z', a: number): Vec => {
  const c = Math.cos(a), s = Math.sin(a), [x, y, z] = v
  return axis === 'x' ? [x, y * c - z * s, y * s + z * c] : axis === 'y' ? [x * c + z * s, y, z * c - x * s] : [x * c - y * s, x * s + y * c, z]
}

/** Colours the game mixes into grey textures (plains grass, leaves, water). */
function tintOf(model: string): [number, number, number] {
  const hex = /water|cauldron/.test(model) ? 0x3f76e4 : /spruce_leaves/.test(model) ? 0x619961 : /birch_leaves/.test(model) ? 0x80a755
    : /leaves|vine/.test(model) ? 0x77ab2f : /lily_pad/.test(model) ? 0x208030 : /redstone/.test(model) ? 0xfc3100 : /stem/.test(model) ? 0xe0c71c : 0x91bd59
  return [(hex >> 16) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255]
}

/** Up is brightest, then north and south, east and west, down: the game's own light. */
function shadeOf(du: Vec, dv: Vec) {
  const n = cross(dv, du), [x, y, z] = n.map(Math.abs)
  return y >= x && y >= z ? (n[1] > 0 ? 1 : 0.5) : z >= x ? 0.8 : 0.6
}

/** The square a texture shows: an animated one is a strip of frames, of which this is the first. */
export const frameOf = (img: Image, animated: boolean) => ({ w: img.w, h: animated ? Math.min(img.w, img.h) : img.h })

/** The model's sides. `textures` must hold every picture it uses that could be loaded; `animated` names the strips. */
export function sceneOf(model: PackModel, textures: Map<string, Image>, animated: ReadonlySet<string>): Scene {
  const quads: Quad[] = []
  for (const path of model.layers) { const img = textures.get(path); if (img) extrude(quads, path, img, animated.has(path)) }
  for (const [el, e] of model.elements.entries()) {
    const [x1, y1, z1] = e.from, [x2, y2, z2] = e.to
    const r = e.rotation, origin = (r?.origin ?? [8, 8, 8]) as Vec
    const rad = (d = 0) => (d * Math.PI) / 180
    const spin = (v: Vec): Vec => {
      if (!r) return v
      if (r.axis) {
        let out = v
        if (r.rescale) { const k = 1 / Math.cos(rad(r.angle)); out = out.map((n, i) => ('xyz'[i] === r.axis ? n : n * k)) as Vec }
        return turn(out, r.axis, rad(r.angle))
      }
      return turn(turn(turn(v, 'x', rad(r.x)), 'y', rad(r.y)), 'z', rad(r.z))
    }
    // Each side seen from outside: its top-left corner, along the top, down the left, and the part of the texture it takes when the model does not say.
    const sides: Record<string, [Vec, Vec, Vec, number[]]> = {
      up: [[x1, y2, z1], [x2 - x1, 0, 0], [0, 0, z2 - z1], [x1, z1, x2, z2]],
      down: [[x1, y1, z2], [x2 - x1, 0, 0], [0, 0, z1 - z2], [x1, 16 - z2, x2, 16 - z1]],
      north: [[x2, y2, z1], [x1 - x2, 0, 0], [0, y1 - y2, 0], [16 - x2, 16 - y2, 16 - x1, 16 - y1]],
      south: [[x1, y2, z2], [x2 - x1, 0, 0], [0, y1 - y2, 0], [x1, 16 - y2, x2, 16 - y1]],
      west: [[x1, y2, z1], [0, 0, z2 - z1], [0, y1 - y2, 0], [z1, 16 - y2, z2, 16 - y1]],
      east: [[x2, y2, z2], [0, 0, z1 - z2], [0, y1 - y2, 0], [16 - z2, 16 - y2, 16 - z1, 16 - y1]],
    }
    for (const [name, f] of Object.entries(e.faces)) {
      const side = sides[name], img = textures.get(f.texture)
      if (!side || !img) continue
      const [o, du, dv, auto] = side, [u1, v1, u2, v2] = f.uv?.length === 4 ? f.uv : auto
      const { w, h } = frameOf(img, animated.has(f.texture))
      // Corners top-left, bottom-left, bottom-right, top-right; a rotated face starts further round.
      const corners = [[u1, v1], [u1, v2], [u2, v2], [u2, v1]].map(([u, v]) => [(u / 16) * w, (v / 16) * h] as [number, number])
      const at = (i: number) => corners[(i + (f.rotation ?? 0) / 90) % 4]
      const from = (i: number): [number, number] => [at(i)[0] - at(0)[0], at(i)[1] - at(0)[1]]
      const [tdu, tdv] = [spin(du), spin(dv)]
      quads.push({ el, side: name, path: f.texture, o: add(spin(add(o, origin, -1)), origin), du: tdu, dv: tdv, uv: at(0), us: from(3), ut: from(1), shade: shadeOf(tdu, tdv), tint: f.tintindex === undefined ? null : tintOf(model.name) })
    }
  }
  return { quads, flat: model.elements.length === 0 }
}

/** A flat item, one pixel thick, like the game builds it: front, back and a rim along every edge of the picture. */
function extrude(quads: Quad[], path: string, img: Image, animated: boolean) {
  const { w, h } = frameOf(img, animated), kx = 16 / w, ky = 16 / h, [front, back] = [8.5, 7.5]
  const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && img.px[(y * img.w + x) * 4 + 3] > 25
  const push = (o: Vec, du: Vec, dv: Vec, uv: [number, number], us: [number, number], ut: [number, number]) => quads.push({ el: -1, side: '', path, o, du, dv, uv, us, ut, shade: shadeOf(du, dv), tint: null })
  push([0, 16, front], [16, 0, 0], [0, -16, 0], [0, 0], [w, 0], [0, h])
  push([16, 16, back], [-16, 0, 0], [0, -16, 0], [w, 0], [-w, 0], [0, h])
  /** Runs of pixels that are solid with nothing beyond them, so a long edge is one side. */
  const runs = (n: number, edge: (i: number) => boolean, each: (from: number, to: number) => void) => {
    for (let i = 0; i < n; i++) if (edge(i)) { const from = i; while (i < n && edge(i)) i++; each(from, i) }
  }
  for (let y = 0; y < h; y++) {
    runs(w, (x) => solid(x, y) && !solid(x, y - 1), (a, b) => push([a * kx, 16 - y * ky, back], [(b - a) * kx, 0, 0], [0, 0, front - back], [a, y], [b - a, 0], [0, 1]))
    runs(w, (x) => solid(x, y) && !solid(x, y + 1), (a, b) => push([a * kx, 16 - (y + 1) * ky, front], [(b - a) * kx, 0, 0], [0, 0, back - front], [a, y], [b - a, 0], [0, 1]))
  }
  for (let x = 0; x < w; x++) {
    runs(h, (y) => solid(x, y) && !solid(x - 1, y), (a, b) => push([x * kx, 16 - a * ky, back], [0, 0, front - back], [0, (a - b) * ky, 0], [x, a], [1, 0], [0, b - a]))
    runs(h, (y) => solid(x, y) && !solid(x + 1, y), (a, b) => push([(x + 1) * kx, 16 - a * ky, front], [0, 0, back - front], [0, (a - b) * ky, 0], [x, a], [1, 0], [0, b - a]))
  }
}

/** What was drawn, for hit tests and the light: the side on each canvas pixel, its texture pixel, and how to get from there to its texture. */
export type Frame = { w: number; h: number; id: Int32Array; texel: Int32Array; at: (i: number, x: number, y: number) => Hit }

const scaleOf = (scene: Scene, w: number, h: number, cam: Camera) => (Math.min(w, h) / (scene.span ?? (scene.flat ? 20 : 28))) * cam.zoom
/** The screen's right, its up, and towards the eye, as they lie in the model. */
export function basisOf({ yaw, pitch }: Camera): [Vec, Vec, Vec] {
  const right: Vec = [Math.cos(yaw), 0, Math.sin(yaw)], eye: Vec = [-Math.cos(pitch) * Math.sin(yaw), Math.sin(pitch), Math.cos(pitch) * Math.cos(yaw)]
  return [right, cross(eye, right), eye]
}
/** Where a point of the model is on a w×h canvas, for what is drawn over the picture. */
export function projector(scene: Scene, w: number, h: number, cam: Camera): (v: Vec) => [number, number] {
  const scale = scaleOf(scene, w, h, cam), center = scene.center ?? [8, 8, 8]
  return (v) => { const p = turn(turn(add(v, center, -1), 'y', cam.yaw), 'x', cam.pitch); return [w / 2 + cam.panX + p[0] * scale, h / 2 + cam.panY - p[1] * scale] }
}

/** Draws the scene onto out (w×h RGBA, cleared first). `grid` lines the texture's pixels once they are large. */
export function draw(out: Uint8ClampedArray, w: number, h: number, scene: Scene, textures: Map<string, Image>, cam: Camera, grid: boolean): Frame {
  out.fill(0)
  const depth = new Float32Array(w * h).fill(-Infinity), id = new Int32Array(w * h).fill(-1), texel = new Int32Array(w * h)
  const scale = scaleOf(scene, w, h, cam), center = scene.center ?? [8, 8, 8]
  const view = (v: Vec) => turn(turn(v, 'y', cam.yaw), 'x', cam.pitch)
  const placed = scene.quads.map((q, i) => {
    const o = view(add(q.o, center, -1)), a = view(q.du), b = view(q.dv)
    const [ox, oy] = [w / 2 + cam.panX + o[0] * scale, h / 2 + cam.panY - o[1] * scale]
    const [ax, ay, bx, by] = [a[0] * scale, -a[1] * scale, b[0] * scale, -b[1] * scale]
    return { q, i, ox, oy, oz: o[2], ax, ay, az: a[2], bx, by, bz: b[2], det: ax * by - ay * bx, mid: o[2] + (a[2] + b[2]) / 2, img: textures.get(q.path)! }
  }).filter((p) => cross(view(p.q.dv), view(p.q.du))[2] > 1e-6 && Math.abs(p.det) > 1e-6)

  // Near sides first, so what they hide is skipped before its texture is read. Sides in one plane keep their order.
  const near = (p: { oz: number; az: number; bz: number }) => p.oz + Math.max(0, p.az) + Math.max(0, p.bz)
  placed.sort((a, b) => near(b) - near(a) || a.i - b.i)

  // Solid pixels first; see-through ones (glass, water) over them, far to near.
  const pass = (list: typeof placed, clear: boolean) => {
    let more = false
    for (const p of list) {
      const { q, img } = p, { w: tw, h: th, px } = img
      const xs = [p.ox, p.ox + p.ax, p.ox + p.bx, p.ox + p.ax + p.bx], ys = [p.oy, p.oy + p.ay, p.oy + p.by, p.oy + p.ay + p.by]
      const [x0, x1] = [Math.max(0, Math.floor(Math.min(...xs))), Math.min(w - 1, Math.ceil(Math.max(...xs)))]
      const [y0, y1] = [Math.max(0, Math.floor(Math.min(...ys))), Math.min(h - 1, Math.ceil(Math.max(...ys)))]
      const across = Math.hypot(p.ax, p.ay) / (Math.hypot(...q.us) || 1), line = grid && across >= 7 ? 1 / across : 0
      const [tr, tg, tb] = (q.tint ?? [1, 1, 1]).map((n) => n * q.shade), [u0, v0] = q.uv, [us, vs] = q.us, [ut, vt] = q.ut
      const sx = p.by / p.det, sy = -p.bx / p.det, tx = -p.ay / p.det, ty = p.ax / p.det
      for (let y = y0; y <= y1; y++) {
        // Where the side starts and ends on this row: most of the box around a turned side is not in it.
        const ey = y + 0.5 - p.oy, s0 = ey * sy - p.ox * sx, t0 = ey * ty - p.ox * tx
        let lo = x0 + 0.5, hi = x1 + 0.5
        if (Math.abs(sx) > 1e-12) { const a = -s0 / sx, b = (1 - s0) / sx; lo = Math.max(lo, Math.min(a, b)); hi = Math.min(hi, Math.max(a, b)) }
        if (Math.abs(tx) > 1e-12) { const a = -t0 / tx, b = (1 - t0) / tx; lo = Math.max(lo, Math.min(a, b)); hi = Math.min(hi, Math.max(a, b)) }
        for (let x = Math.max(x0, Math.floor(lo - 0.5)), end = Math.min(x1, Math.ceil(hi - 0.5)); x <= end; x++) {
        const dx = x + 0.5 - p.ox, dy = y + 0.5 - p.oy, s = dx * sx + dy * sy, t = dx * tx + dy * ty
        if (s < 0 || t < 0 || s >= 1 || t >= 1) continue
        const z = p.oz + s * p.az + t * p.bz, k = y * w + x
        // A side lying exactly on another (the grass on a grass block) goes over it, as in the game.
        if (z < depth[k] - 0.01) continue
        const u = u0 + s * us + t * ut, v = v0 + s * vs + t * vt
        const ix = Math.min(tw - 1, Math.max(0, Math.floor(u))), iy = Math.min(th - 1, Math.max(0, Math.floor(v)))
        const c = (iy * tw + ix) * 4, a = px[c + 3]
        if (a < 26) continue
        if (a < 250 !== clear) { more = true; continue }
        let r = px[c] * tr, g = px[c + 1] * tg, b = px[c + 2] * tb
        if (line && (u - ix < line || v - iy < line)) { const d = r + g + b > 220 ? 0.82 : 1; r = r * d + (1 - d ? 0 : 26); g = g * d + (1 - d ? 0 : 26); b = b * d + (1 - d ? 0 : 26) }
        const o = k * 4
        if (clear) {
          const f = a / 255, back = out[o + 3] / 255
          out[o] = r * f + out[o] * (1 - f); out[o + 1] = g * f + out[o + 1] * (1 - f); out[o + 2] = b * f + out[o + 2] * (1 - f)
          out[o + 3] = 255 * (f + back * (1 - f))
        } else { out[o] = r; out[o + 1] = g; out[o + 2] = b; out[o + 3] = 255 }
        depth[k] = z; id[k] = p.i; texel[k] = iy * tw + ix
        }
      }
    }
    return more
  }
  if (pass(placed, false)) pass(placed.sort((a, b) => a.mid - b.mid), true)

  const by = new Map(placed.map((p) => [p.i, p]))
  return { w, h, id, texel, at: (i, x, y) => {
    const p = by.get(i)!, { q, img } = p, dx = x + 0.5 - p.ox, dy = y + 0.5 - p.oy
    const s = (dx * p.by - dy * p.bx) / p.det, t = (dy * p.ax - dx * p.ay) / p.det
    return { path: q.path, x: Math.min(img.w - 1, Math.max(0, Math.floor(q.uv[0] + s * q.us[0] + t * q.ut[0]))), y: Math.min(img.h - 1, Math.max(0, Math.floor(q.uv[1] + s * q.us[1] + t * q.ut[1]))) }
  } }
}

/** The texture pixel under a canvas pixel, or null beside the model. */
export function hitAt(f: Frame | null, x: number, y: number): Hit | null {
  x = Math.floor(x); y = Math.floor(y)
  if (!f || x < 0 || y < 0 || x >= f.w || y >= f.h) return null
  const i = f.id[y * f.w + x]
  return i < 0 ? null : f.at(i, x, y)
}

/** Lights up one pixel of the texture wherever the model shows it. The returned function puts it back. */
export function light(out: Uint8ClampedArray, f: Frame, scene: Scene, textures: Map<string, Image>, { path, x, y }: Hit): () => void {
  const want = y * (textures.get(path)?.w ?? 0) + x, on = scene.quads.map((q) => q.path === path), was: number[] = []
  for (let i = 0; i < f.id.length; i++) {
    if (f.texel[i] !== want || f.id[i] < 0 || !on[f.id[i]]) continue
    const o = i * 4
    was.push(o, out[o], out[o + 1], out[o + 2])
    for (let c = o; c < o + 3; c++) out[c] = out[c] * 0.45 + 140
  }
  return () => { for (let i = 0; i < was.length; i += 4) { out[was[i]] = was[i + 1]; out[was[i] + 1] = was[i + 2]; out[was[i] + 2] = was[i + 3] } }
}
