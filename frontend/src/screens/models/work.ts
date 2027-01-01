import { useEffect, useState } from 'react'
import { isShape, shaped } from '../../utils/shapes'
import { api, gameTextureURL } from '../../api/bridge'
import { readPicture } from '../../utils/picture'
import { bakeMob } from '../../utils/mob'
import { bake, cornersOf, elementsOf, OWN, readModel, type Model } from '../../utils/model'
import { draw, frameOf, sceneOf, startCamera } from '../../utils/model3d'
import type { MadeModel, ModelWork } from '../../api/types'
import type { Doc, Image } from '../../utils/pixels'
import type { TextureHome } from '../development/useTexture'

/** What is saved of a model: its shape, its texture, and both as the game takes them. */
export const workOf = (d: Doc, png: string, layers: string): ModelWork => ({ shape: d.model!, png, layers, baked: d.model!.kind === 'mob' ? { kind: 'mob', parts: [], textures: {}, mob: bakeMob(d.model!) } : { kind: d.model!.kind, ...bake(d.model!) } })

/** The texture editor's reading and saving, for a model: its shape comes and goes with the texture. */
export const MODEL: TextureHome = {
  read: async (id) => { const m = await api.GetModel(id); return { png: m.png, layers: m.layers, edited: true, extra: { model: readModel(m.shape) } } },
  save: (id, _path, doc, png, layers) => api.SaveModel(id, workOf(doc, png, layers)),
}

/** The game's pictures a model points to, read once. An animated one is a strip of frames. */
const game = new Map<string, Promise<Image | null>>()
export type GameTextures = { pictures: Map<string, Image>; animated: ReadonlySet<string> }
const NONE: GameTextures = { pictures: new Map(), animated: new Set() }
export async function readGameTextures(paths: string[]): Promise<GameTextures> {
  if (!paths.length) return NONE
  const all = await Promise.all(paths.map(async (p) => {
    if (!game.has(p)) game.set(p, readPicture(gameTextureURL(p)).catch(() => { game.delete(p); return null }))
    return [p, await game.get(p)!] as const
  }))
  const pictures = new Map(all.filter((x): x is [string, Image] => !!x[1]))
  return { pictures, animated: new Set([...pictures].filter(([, i]) => i.h > i.w && i.h % i.w === 0).map(([p]) => p)) }
}
/** One of them as paint: its first frame, when it moves. null: it cannot be read. */
export async function gamePaint(path: string): Promise<Image | null> {
  const { pictures, animated } = await readGameTextures([path]), img = pictures.get(path)
  if (!img) return null
  const { w, h } = frameOf(img, animated.has(path))
  return { w, h, px: img.px.subarray(0, w * h * 4) }
}
export const gamePaths = (m: Model) => [...new Set(m.cubes.flatMap((c) => Object.values(c.faces).flatMap((f) => (f.tex && !f.off && f.tex !== OWN ? [f.tex] : []))))].sort()
export function useGameTextures(m: Model | undefined): GameTextures {
  const [got, setGot] = useState(NONE), key = m ? gamePaths(m).join('\n') : ''
  useEffect(() => { let off = false; readGameTextures(key ? key.split('\n') : []).then((g) => { if (!off) setGot(g) }); return () => { off = true } }, [key])
  return got
}
/** A picture of a model, seen from the corner, or of one of the shapes made from it. */
export async function pictureOf(model: MadeModel, w: number, h: number, shape?: string): Promise<ImageData> {
  const m = readModel(model.shape), [own, { pictures, animated }] = await Promise.all([readPicture(model.png), readGameTextures(gamePaths(m))]), image = new ImageData(w, h), textures = new Map(pictures).set(OWN, own)
  const all = elementsOf(m, true).elements, elements = isShape(shape) ? shaped(all, shape) : all
  draw(image.data, w, h, { ...sceneOf({ name: '', layers: [], elements }, textures, animated), ...(isShape(shape) ? around(elements.flatMap((e) => [e.from, e.to]), 22) : portrait(m)) }, textures, startCamera(false), false)
  return image
}
/** What the view turns around, and how much of it shows. */
export function framing(m: Model): { center: [number, number, number]; span: number } {
  // A mob is as large as it is. In whole blocks, so the view does not jump at every step of a cube.
  if (m.kind === 'mob') { const v = m.cubes.flatMap((c) => cornersOf(m, c)), n = Math.max(1, Math.ceil(Math.max(0, ...v.map((p) => p[1])) / 16)), wide = Math.max(1, Math.ceil(Math.max(0, ...v.flatMap((p) => [Math.abs(p[0] - 8), Math.abs(p[2] - 8)])) / 8)); return { center: [8, n * 8, 8], span: Math.max(26 * n, 24 * wide) } }
  return { center: m.size.map((n) => n * 8) as [number, number, number], span: 38 * Math.max(...m.size) }
}
/** The same for a picture of it: as large as its cubes allow. */
export function portrait(m: Model): ReturnType<typeof framing> {
  const v = m.cubes.flatMap((c) => cornersOf(m, c))
  return v.length ? around(v) : framing(m)
}
/** least: how much shows at least, so a button looks small beside stairs. */
function around(v: number[][], least = 8): ReturnType<typeof framing> {
  const lo = [0, 1, 2].map((i) => Math.min(...v.map((p) => p[i]))), hi = [0, 1, 2].map((i) => Math.max(...v.map((p) => p[i])))
  return { center: lo.map((n, i) => (n + hi[i]) / 2) as [number, number, number], span: Math.max(least, Math.hypot(...lo.map((n, i) => hi[i] - n)) * 1.08) }
}
