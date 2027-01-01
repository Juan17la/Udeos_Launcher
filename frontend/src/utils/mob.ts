import { addCube, cornersOf, isTurned, start, withGroup, type Animation, type Cube, type Key, type Model, type Side, type Vec } from './model.ts'
import type { Doc } from './pixels.ts'

/* Mob models: ready-made bodies, animations, and the shape as the game's own
 * Java wants it. There x and y point the other way, the ground is at y 24 and
 * the middle of the mob at x and z 0. internal/models/mob.go writes the code. */

const map = (f: (i: number) => number): Vec => [f(0), f(1), f(2)]
const tidy = (n: number) => Math.round(n * 1e4) / 1e4 + 0

// ── Animations ──

export type Channel = 'move' | 'turn' | 'size'
export const CHANNELS: Channel[] = ['move', 'turn', 'size']
/** The names a mod uses by itself when it finds them. */
export const KNOWN = ['idle', 'walk', 'attack', 'hurt', 'death'] as const
/** An animation in the player's words, when it is a known one. words: the dictionary's mods.mob.states. */
export const animationWord = (words: Record<string, string>, name: string) => words[name] ?? name
/** What a mob in a mod can do. internal/modmaker/mob.go has the same list and gives each its goal. */
export const DOES = ['wander', 'look', 'follow', 'attack', 'defend', 'leap', 'flee', 'avoid'] as const
/** Moments are this far apart: one of the game's ticks. */
export const TICK = 0.05
export const MAX_ANIMATIONS = 20
export const REST: Record<Channel, Vec> = { move: [0, 0, 0], turn: [0, 0, 0], size: [1, 1, 1] }
export type Pose = Record<Channel, Vec>
const tick = (t: number) => tidy(Math.round(t / TICK) * TICK)

/** A channel's value at a moment, worked out the way the game does: held before the first and after the last. */
export function valueAt(keys: Key[] | undefined, t: number, smooth: boolean, rest: Vec): Vec {
  if (!keys?.length) return rest
  const next = keys.findIndex((k) => k.t >= t), i = Math.max(0, (next < 0 ? keys.length : next) - 1), j = Math.min(keys.length - 1, i + 1)
  if (i === j) return keys[i].v
  const f = Math.max(0, Math.min(1, (t - keys[i].t) / (keys[j].t - keys[i].t))), at = (n: number) => keys[Math.max(0, Math.min(keys.length - 1, n))].v
  const [p, a, b, q] = [at(i - 1), at(i), at(j), at(j + 1)]
  return map((n) => (smooth ? 0.5 * (2 * a[n] + (b[n] - p[n]) * f + (2 * p[n] - 5 * a[n] + 4 * b[n] - q[n]) * f * f + (3 * a[n] - p[n] - 3 * b[n] + q[n]) * f ** 3) : a[n] + (b[n] - a[n]) * f))
}
export const poseOf = (a: Animation, group: number, t: number): Pose => { const k = a.keys[group]; return { move: valueAt(k?.move, t, a.smooth, REST.move), turn: valueAt(k?.turn, t, a.smooth, REST.turn), size: valueAt(k?.size, t, a.smooth, REST.size) } }

/** The model as it stands at a moment of an animation: still a model, so everything that draws one draws this.
 *  shortcut: a turned cube in a group that is stretched unevenly is only stretched along itself, where the game slants it; take the sides' corners if somebody notices. */
export function posed(m: Model, a: Animation | undefined, t: number): Model {
  if (!a) return m
  let out = m
  for (const g of m.groups) {
    if (!a.keys[g.id]) continue
    const p = poseOf(a, g.id, t), to = (v: Vec): Vec => map((i) => g.pivot[i] + (v[i] - g.pivot[i]) * p.size[i] + p.move[i])
    out = { ...withGroup(out, g.id, { turn: map((i) => g.turn[i] + p.turn[i]), pivot: map((i) => g.pivot[i] + p.move[i]) }), cubes: out.cubes.map((c) => {
      if (c.group !== g.id) return c
      const [from, end] = [to(c.from), to(c.to)]
      return { ...c, from: map((i) => Math.min(from[i], end[i])), to: map((i) => Math.max(from[i], end[i])), pivot: to(c.pivot) }
    }) }
  }
  return out
}

const change = (m: Model, id: number, f: (a: Animation) => Animation): Model => ({ ...m, animations: m.animations?.map((a) => (a.id === id ? f(a) : a)) })
export const withAnimation = (m: Model, id: number, patch: Partial<Animation>): Model => change(m, id, (a) => {
  const next = { ...a, ...patch }
  // What is past a shorter end is gone.
  return next.seconds < a.seconds ? { ...next, keys: Object.fromEntries(Object.entries(next.keys).map(([g, k]) => [g, Object.fromEntries(Object.entries(k).map(([c, l]) => [c, l!.filter((x) => x.t <= next.seconds)]).filter(([, l]) => l!.length))])) } : next
})
export function addAnimation(m: Model, name: string): { model: Model; id: number } {
  const all = m.animations ?? [], id = Math.max(0, ...all.map((a) => a.id)) + 1, loop = name === 'idle' || name === 'walk'
  return { id, model: { ...m, animations: [...all, { id, name, seconds: loop ? 1 : 0.5, loop, smooth: true, keys: {} }] } }
}
export const removeAnimation = (m: Model, id: number): Model => ({ ...m, animations: m.animations?.filter((a) => a.id !== id) })
/** Puts a group's value at a moment, in the place of one that is there. */
export const setKey = (m: Model, id: number, group: number, channel: Channel, t: number, v: Vec): Model => change(m, id, (a) => {
  const at = tick(t), k = a.keys[group] ?? {}, list = [...(k[channel] ?? []).filter((x) => x.t !== at), { t: at, v: map((i) => tidy(v[i])) }].sort((x, y) => x.t - y.t)
  return { ...a, keys: { ...a.keys, [group]: { ...k, [channel]: list } } }
})
/** Every moment a group has a value at. */
export const momentsOf = (a: Animation, group: number) => [...new Set(CHANNELS.flatMap((c) => a.keys[group]?.[c]?.map((k) => k.t) ?? []))].sort((x, y) => x - y)
/** Where a group's moment ends up when it goes to another: the nearest free one on its way there, so it never takes another's place. */
export function landing(a: Animation, group: number, from: number, to: number): number {
  const taken = momentsOf(a, group).filter((t) => t !== from)
  let at = Math.max(0, Math.min(a.seconds, tick(to)))
  while (taken.includes(at)) at = tick(at + (from > at ? TICK : -TICK))
  return at
}
/** A group's values at a moment go to another one (landing), or away. */
export const moveKeys = (m: Model, id: number, group: number, from: number, to: number | null): Model => change(m, id, (a) => {
  const at = to === null ? null : landing(a, group, from, to)
  const k = Object.fromEntries(Object.entries(a.keys[group] ?? {}).map(([c, l]) => { const here = l!.find((x) => x.t === from); return [c, here ? [...l!.filter((x) => x.t !== from), ...(at === null ? [] : [{ ...here, t: at }])].sort((x, y) => x.t - y.t) : l!] }).filter(([, l]) => l!.length))
  return { ...a, keys: { ...a.keys, [group]: k } }
})
/** What dragging a group in its pose means for the animation: how far it now is from where it rests. */
export function takePose(m: Model, id: number, group: number, t: number, shown: Model): Model {
  const g = m.groups.find((x) => x.id === group), now = shown.groups.find((x) => x.id === group), a = m.animations?.find((x) => x.id === id)
  if (!g || !now || !a) return m
  const was = poseOf(a, group, t), move = map((i) => tidy(now.pivot[i] - g.pivot[i])), turn = map((i) => tidy(now.turn[i] - g.turn[i])), other = (x: Vec, y: Vec) => x.some((n, i) => Math.abs(n - y[i]) > 1e-3)
  if (other(move, was.move)) m = setKey(m, id, group, 'move', t, move)
  // The short way round: a drag past half a turn comes back from the other side.
  if (other(turn, was.turn)) m = setKey(m, id, group, 'turn', t, map((i) => { let n = turn[i]; while (n - was.turn[i] > 180) n -= 360; while (n - was.turn[i] < -180) n += 360; return n }))
  return m
}

// ── As the game takes it ──

type GameSide = 'up' | 'down' | 'north' | 'south' | 'west' | 'east'
export type Bone = { name: string; parent?: string; look?: true; pivot: Vec; turn: Vec; boxes: { at: Vec; size: Vec; uv: [number, number]; /** Its visible sides, when not all. */ sides?: GameSide[] }[] }
export type MobShape = { sheet: number; width: number; height: number; bones: Bone[]; animations: { name: string; seconds: number; loop: boolean; smooth: boolean; bones: Record<string, Partial<Record<Channel, Key[]>>> }[] }
const THEIRS: Record<Side, GameSide> = { up: 'down', down: 'up', north: 'north', south: 'south', west: 'east', east: 'west' }
const angle = (v: Vec): Vec => [tidy(-v[0]), tidy(-v[1]), tidy(v[2])]
/** From one point to another, in the game's directions. */
const between = (a: Vec, b: Vec): Vec => [tidy(a[0] - b[0]), tidy(a[1] - b[1]), tidy(b[2] - a[2])]
const ORIGIN: Vec = [8, 24, 8]

export function bakeMob(m: Model): MobShape {
  const names = new Set<string>(), bones: Bone[] = [], called = new Map<number, string>()
  const free = (text: string, or: string) => {
    const word = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^[^a-z]+|_+$/g, '').slice(0, 30) || or
    let name = word
    for (let n = 2; names.has(name); n++) name = `${word}_${n}`
    names.add(name)
    return name
  }
  const box = (c: Cube, pivot: Vec): Bone['boxes'][number] => {
    const off = (Object.keys(THEIRS) as Side[]).filter((s) => c.faces[s]?.off)
    return { at: [tidy(pivot[0] - c.to[0]), tidy(pivot[1] - c.to[1]), tidy(c.from[2] - pivot[2])], size: map((i) => tidy(c.to[i] - c.from[i])), uv: [c.at[0] / m.detail, c.at[1] / m.detail], ...(off.length ? { sides: (Object.keys(THEIRS) as Side[]).filter((s) => !off.includes(s)).map((s) => THEIRS[s]) } : {}) }
  }
  /** A bone turns as a whole, so a cube with a turn of its own is one inside it. */
  const add = (name: string, pivot: Vec, turn: Vec, cubes: Cube[], look?: true) => {
    bones.push({ name, ...(look ? { look } : {}), pivot: between(ORIGIN, pivot), turn: angle(turn), boxes: cubes.filter((c) => !isTurned(c.turn)).map((c) => box(c, pivot)) })
    for (const c of cubes) if (isTurned(c.turn)) bones.push({ name: free(`${name} ${c.name}`, 'part'), parent: name, pivot: between(pivot, c.pivot), turn: angle(c.turn), boxes: [box(c, c.pivot)] })
  }
  for (const g of m.groups) { const cubes = m.cubes.filter((c) => c.group === g.id); if (cubes.length) { called.set(g.id, free(g.name, 'part')); add(called.get(g.id)!, g.pivot, g.turn, cubes, g.look) } }
  const loose = m.cubes.filter((c) => c.group === undefined)
  if (loose.length) add(free('still', 'still'), [8, 0, 8], [0, 0, 0], loose)
  const corners = m.cubes.flatMap((c) => cornersOf(m, c)), wide = (i: number) => (corners.length ? Math.max(...corners.map((v) => v[i])) - Math.min(...corners.map((v) => v[i])) : 16)
  const near = (n: number) => Math.max(0.2, Math.min(8, Math.round((n / 16) * 10) / 10))
  return {
    sheet: m.sheet / m.detail, width: near(Math.min(wide(0), wide(2))), height: near(Math.max(0, ...corners.map((v) => v[1]))), bones,
    animations: (m.animations ?? []).map((a) => ({ name: a.name, seconds: a.seconds, loop: a.loop, smooth: a.smooth, bones: Object.fromEntries([...called].flatMap(([id, name]) => {
      const k = a.keys[id], out: Partial<Record<Channel, Key[]>> = {}
      if (k?.move?.length) out.move = k.move.map((x) => ({ t: x.t, v: [tidy(-x.v[0]), x.v[1], x.v[2]] }))
      if (k?.turn?.length) out.turn = k.turn.map((x) => ({ t: x.t, v: angle(x.v) }))
      if (k?.size?.length) out.size = k.size
      return Object.keys(out).length ? [[name, out]] : []
    })) })),
  }
}

// ── Bodies to start from ──

type Bit = 'head' | 'body' | 'armRight' | 'armLeft' | 'legRight' | 'legLeft' | 'frontRight' | 'frontLeft' | 'backRight' | 'backLeft' | 'wingRight' | 'wingLeft' | 'tail' | 'finRight' | 'finLeft'
type Piece = [bit: Bit, pivot: Vec, box: [...Vec, ...Vec], color: string]
const SKIN = '#8fae6b', SHIRT = '#4f7f9b', DARK = '#6f5a45', PINK = '#d99a94', WING = '#b9c4dd', SCALE = '#d8873f'
/** The mob looks north, so its right is east. */
const BODIES = {
  two: { pieces: [['head', [8, 24, 8], [4, 24, 4, 12, 32, 12], SKIN], ['body', [8, 24, 8], [4, 12, 6, 12, 24, 10], SHIRT], ['armRight', [13, 22, 8], [12, 12, 6, 16, 24, 10], SKIN], ['armLeft', [3, 22, 8], [0, 12, 6, 4, 24, 10], SKIN], ['legRight', [10, 12, 8], [8, 0, 6, 12, 12, 10], DARK], ['legLeft', [6, 12, 8], [4, 0, 6, 8, 12, 10], DARK]],
    animation: ['walk', 1, 0, { legRight: 35, legLeft: -35, armRight: -30, armLeft: 30 }] },
  four: { pieces: [['head', [8, 12, 0], [4, 8, -8, 12, 16, 0], PINK], ['body', [8, 10, 8], [3, 6, 0, 13, 14, 16], PINK], ['frontRight', [11, 6, 3], [9, 0, 1, 13, 6, 5], DARK], ['frontLeft', [5, 6, 3], [3, 0, 1, 7, 6, 5], DARK], ['backRight', [11, 6, 13], [9, 0, 11, 13, 6, 15], DARK], ['backLeft', [5, 6, 13], [3, 0, 11, 7, 6, 15], DARK]],
    animation: ['walk', 1, 0, { frontRight: 35, frontLeft: -35, backRight: -35, backLeft: 35 }] },
  flying: { pieces: [['head', [8, 9, 5], [5, 7, 0, 11, 12, 5], SCALE], ['body', [8, 8, 9], [6, 6, 5, 10, 10, 13], SCALE], ['wingRight', [10, 9, 9], [10, 9, 6, 20, 10, 12], WING], ['wingLeft', [6, 9, 9], [-4, 9, 6, 6, 10, 12], WING]],
    animation: ['idle', 0.5, 2, { wingRight: 35, wingLeft: -35 }] },
  fish: { pieces: [['body', [8, 5, 7], [6, 2, 2, 10, 8, 12], SCALE], ['tail', [8, 5, 12], [8, 2, 12, 8, 8, 18], WING], ['finRight', [10, 4, 6], [10, 4, 5, 13, 4, 8], WING], ['finLeft', [6, 4, 6], [3, 4, 5, 6, 4, 8], WING]],
    animation: ['idle', 0.6, 1, { tail: 25 }] },
  empty: { pieces: [], animation: null },
} satisfies Record<string, { pieces: Piece[]; animation: [name: string, seconds: number, axis: number, swing: Partial<Record<Bit, number>>] | null }>
export type Body = keyof typeof BODIES
export const BODY_NAMES = Object.keys(BODIES) as Body[]

/** A mob with its parts grouped, their pivots in place, and a first animation. */
export function bodied(body: Body, detail: number, names: Record<string, string>, layer: string): Doc {
  const { pieces, animation } = BODIES[body] as { pieces: Piece[]; animation: [string, number, number, Partial<Record<Bit, number>>] | null }
  let m: Model = { kind: 'mob', size: [1, 1, 1], solid: 'cubes', detail, sheet: 16, cubes: [], groups: [], animations: [] }
  const colors = new Map<number, string>(), groups = new Map<Bit, number>()
  for (const [bit, pivot, b, color] of pieces) {
    const made = addCube(m, names[bit], b.slice(0, 3) as Vec, b.slice(3) as Vec), id = made.id + 1
    m = { ...made.model, cubes: made.model.cubes.map((c) => (c.id === made.id ? { ...c, group: id } : c)), groups: [...made.model.groups, { id, name: names[bit], pivot, turn: [0, 0, 0], ...(bit === 'head' ? { look: true as const } : {}) }] }
    colors.set(made.id, color); groups.set(bit, id)
  }
  if (animation) {
    const [name, seconds, axis, swing] = animation, at = (n: number): Vec => map((i) => (i === axis ? n : 0))
    m = { ...m, animations: [{ id: 1, name, seconds, loop: true, smooth: true, keys: Object.fromEntries(Object.entries(swing).map(([bit, n]) => [groups.get(bit as Bit)!, { turn: [{ t: 0, v: at(n!) }, { t: seconds / 2, v: at(-n!) }, { t: seconds, v: at(n!) }] }])) }] }
  }
  return start(m, layer, colors)
}
