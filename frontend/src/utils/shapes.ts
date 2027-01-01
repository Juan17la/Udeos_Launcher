import type { ModElement, ModelElement } from '../api/types'
import { cutUV, defaultUV, SIDES, type Side, type Vec } from './model.ts'

/* Stairs, slabs and the like, made from another block of the mod. internal/modmaker/shapes.go writes them, with the game's own models. */

type Box = [...Vec, ...Vec]
type Shape = { /** What its ID ends in. */ id: string; /** How it is drawn in the launcher. */ boxes: Box[]; /** Its recipe: # is the block, / a stick. */ grid: string; count: number }
export const SHAPES = {
  stairs: { id: 'stairs', boxes: [[0, 0, 0, 16, 8, 16], [8, 8, 0, 16, 16, 16]], grid: '#  ## ###', count: 4 },
  slab: { id: 'slab', boxes: [[0, 0, 0, 16, 8, 16]], grid: '###      ', count: 6 },
  wall: { id: 'wall', boxes: [[4, 0, 4, 12, 16, 12], [5, 0, 0, 11, 13, 4], [5, 0, 12, 11, 13, 16]], grid: '######   ', count: 6 },
  fence: { id: 'fence', boxes: [[6, 0, 0, 10, 16, 4], [6, 0, 12, 10, 16, 16], [7, 12, 4, 9, 15, 12], [7, 5, 4, 9, 8, 12]], grid: '#/##/#   ', count: 3 },
  gate: { id: 'fence_gate', boxes: [[0, 5, 7, 2, 16, 9], [14, 5, 7, 16, 16, 9], [6, 6, 7, 10, 15, 9], [2, 6, 7, 6, 9, 9], [2, 12, 7, 6, 15, 9], [10, 6, 7, 14, 9, 9], [10, 12, 7, 14, 15, 9]], grid: '/#//#/   ', count: 1 },
  door: { id: 'door', boxes: [[3, 0, 7, 13, 16, 9]], grid: '## ## ## ', count: 3 },
  // Not the game's two rows of three: that is the wall here, made of the same block. Nor a square, which is how bricks are made.
  trapdoor: { id: 'trapdoor', boxes: [[0, 0, 0, 16, 3, 16]], grid: '# #   # #', count: 2 },
  button: { id: 'button', boxes: [[5, 6, 6, 11, 10, 10]], grid: '#        ', count: 1 },
  plate: { id: 'pressure_plate', boxes: [[1, 0, 1, 15, 1, 15]], grid: '##       ', count: 1 },
} satisfies Record<string, Shape>
export type ShapeKind = keyof typeof SHAPES
export const SHAPE_KINDS = Object.keys(SHAPES) as ShapeKind[]
export const isShape = (v: string | undefined): v is ShapeKind => !!v && v in SHAPES

/** The side of the block that each side of a shape shows: the first it has. The game's models take a top and a bottom only for stairs and slabs, and one picture for all the rest (sideOf in shapes.go). */
const TOP: Side[] = ['up', 'north', 'down'], BOTTOM: Side[] = ['down', 'north', 'up'], AROUND: Side[] = ['north', 'east', 'south', 'west', 'up', 'down']

/** A block's elements as one of the shapes, as the game will draw it: its largest cube's sides, each showing the part of them that is left. */
export function shaped(elements: ModelElement[], kind: ShapeKind): ModelElement[] {
  const size = (e: ModelElement) => [0, 1, 2].reduce((n, i) => n * (e.to[i] - e.from[i]), 1), big = [...elements].sort((a, b) => size(b) - size(a))[0]
  if (!big) return []
  return SHAPES[kind].boxes.map((b) => {
    const from = b.slice(0, 3) as Vec, to = b.slice(3) as Vec
    return { from, to, faces: Object.fromEntries(SIDES.flatMap((side: Side) => {
      const whole = kind !== 'stairs' && kind !== 'slab', f = (whole ? AROUND : side === 'up' ? TOP : side === 'down' ? BOTTOM : AROUND).map((s) => big.faces[s]).find(Boolean)
      if (!f) return []
      const [s0, t0, s1, t1] = defaultUV(from, to, side).map((n) => n / 16)
      return [[side, { ...f, uv: cutUV(f.uv ?? [0, 0, 16, 16], f.rotation ?? 0, s0, t0, s1, t1) }]]
    })) }
  })
}

/** What a new one takes from the block it is made of. Small ones break at once and drop whatever they are broken with, like the game's. */
export const madeFrom = (of: ModElement, shape: ShapeKind): Partial<ModElement> => {
  const small = shape === 'button' || shape === 'plate'
  return { shape, of: of.id, tab: of.tab, sound: of.sound, light: of.light, tool: of.tool, level: small ? '' : of.level, needsTool: !small && of.needsTool, blast: of.blast, hardness: small && of.hardness > 0.5 ? 0.5 : of.hardness }
}

/** The recipe that makes one of them from the block. */
export const craftedFrom = (block: string, kind: ShapeKind, result: string): ModElement['recipe'] => ({ type: 'shaped', grid: [...SHAPES[kind].grid].map((c) => (c === '#' ? block : c === '/' ? 'minecraft:stick' : '')), result, count: SHAPES[kind].count, seconds: 10, xp: 0 })
