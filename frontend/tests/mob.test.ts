import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import * as m from '../src/utils/model.ts'
import * as mob from '../src/utils/mob.ts'
import * as gear from '../src/utils/gear.ts'
import { sceneOf } from '../src/utils/model3d.ts'
import { blank } from '../src/utils/pixels.ts'

const near = (a: readonly number[], b: readonly number[], by = 1e-3) => assert.ok(a.length === b.length && a.every((n, i) => Math.abs(n - b[i]) < by), `${a} is not ${b}`)
const NAMES = Object.fromEntries(['head', 'body', 'armRight', 'armLeft', 'legRight', 'legLeft', 'frontRight', 'frontLeft', 'backRight', 'backLeft', 'wingRight', 'wingLeft', 'tail', 'finRight', 'finLeft'].map((n) => [n, n]))
const key = (t: number, ...v: m.Vec) => ({ t, v })

/** A mob with everything the game could take otherwise: turned groups, a turned cube in one, a loose one, a hidden side, and every kind of key. */
function odd(): m.Model {
  const cube = (id: number, from: m.Vec, to: m.Vec, more: Partial<m.Cube> = {}): m.Cube => ({ id, name: `Cube ${id}`, from, to, pivot: m.centerOf({ from, to }), turn: [0, 0, 0], faces: {}, at: [0, 0], box: [0, 0, 0], ...more })
  const d = m.start({ kind: 'mob', size: [1, 1, 1], solid: 'cubes', detail: 2,
    groups: [{ id: 10, name: 'Cabeza Ñ', pivot: [7, 20, 5], turn: [20, -35, 10], look: true }, { id: 11, name: 'int', pivot: [12, 10, 9], turn: [0, 0, 0] }],
    cubes: [cube(1, [3, 18, 1], [10, 25, 6], { group: 10 }), cube(2, [9.5, 22, 2], [11.5, 28, 5], { group: 10, turn: [15, 40, -25], pivot: [9, 22, 3] }), cube(3, [11, 1, 7], [14, 11, 12], { group: 11, faces: { up: { off: true } } }), cube(4, [4, 0, 4], [12, 3, 13]), cube(5, [1, 5, 5], [4, 9, 6], { turn: [0, 0, 45] })],
    animations: [{ id: 1, name: 'walk', seconds: 1, loop: true, smooth: true, keys: { 10: { turn: [key(0, 10, 0, 0), key(0.3, -20, 15, 5), key(0.8, 30, -10, 0)] }, 11: { move: [key(0.2, 1, 2, 3), key(0.6, -1, 0, 2)], size: [key(0, 1, 1, 1), key(0.5, 2, 1.5, 0.5)] } } },
      { id: 2, name: 'attack', seconds: 0.5, loop: false, smooth: false, keys: { 10: { move: [key(0.1, 0, 3, -2)], size: [key(0, 1, 1, 1), key(0.4, 1.5, 1.5, 1.5)] }, 11: { turn: [key(0, 0, 0, 0), key(0.25, 90, 20, -40), key(0.5, 0, 0, 0)] } } }] }, 'P')
  return d.model!
}
/** Every corner of every side where the game has it, with its place on the texture. */
function corners(model: m.Model) {
  const px = model.sheet, scene = sceneOf({ name: '', layers: [], elements: m.elementsOf(model, true).elements }, new Map([[m.OWN, { w: px, h: px, px: blank(px, px) }]]), new Set())
  return scene.quads.flatMap((q) => [[0, 0], [1, 0], [1, 1], [0, 1]].map(([s, t]) => { const p = [0, 1, 2].map((i) => q.o[i] + q.du[i] * s + q.dv[i] * t); return [8 - p[0], 24 - p[1], p[2] - 8, (q.uv[0] + s * q.us[0] + t * q.ut[0]) / px, (q.uv[1] + s * q.us[1] + t * q.ut[1]) / px].map((n) => Math.round(n * 1e4) / 1e4 + 0) }))
}

// The Go tests build this very mob and compare the game's own model with these corners. UPDATE=1 writes it anew.
test('the mob the game is compared with is the one made here', () => {
  const model = odd(), file = new URL('../../internal/modmaker/testdata/mob.json', import.meta.url)
  const probes = [['', 0], ['walk', 0], ['walk', 0.15], ['walk', 0.45], ['walk', 0.7], ['walk', 0.95], ['attack', 0.05], ['attack', 0.2], ['attack', 0.35], ['attack', 0.5]].map(([name, t]) => ({ animation: name, t, corners: corners(mob.posed(model, model.animations!.find((a) => a.name === name), t as number)) }))
  const now = JSON.stringify({ mob: mob.bakeMob(model), probes })
  if (process.env.UPDATE) { mkdirSync(new URL('.', file), { recursive: true }); writeFileSync(file, now) }
  assert.ok(existsSync(file) && readFileSync(file, 'utf8') === now, 'run UPDATE=1 npm test, then the Go tests')
})

test('every body stands on the ground, looks north and moves its own parts', () => {
  for (const body of mob.BODY_NAMES) {
    const d = mob.bodied(body, 1, NAMES, 'P'), model = d.model!, baked = mob.bakeMob(model)
    assert.ok(m.fits(model)); assert.equal(baked.bones.length, model.groups.length)
    for (const a of model.animations!) { for (const g of Object.keys(a.keys)) assert.ok(model.groups.some((x) => x.id === Number(g))); const at = mob.posed(model, a, a.seconds); near(at.groups.flatMap((g) => g.turn), mob.posed(model, a, 0).groups.flatMap((g) => g.turn)) }
    if (body !== 'empty') assert.ok(Math.min(...model.cubes.flatMap((c) => [c.from[1]])) >= 0)
  }
  // A leg that is turned by its key swings its foot to the front, which is north.
  const two = mob.bodied('two', 1, NAMES, 'P').model!, leg = two.groups.find((g) => g.name === 'legRight')!, at = mob.posed(two, two.animations![0], 0), foot = at.cubes.find((c) => c.group === leg.id)!
  assert.ok(m.placed(at, foot).center[2] < 7)
})

test('a value between two moments, straight and smooth, and outside them', () => {
  const k = [key(0.2, 0, 0, 0), key(0.4, 10, 0, 0), key(0.8, 0, 0, 0)]
  assert.deepEqual([0, 0.3, 0.4, 0.6, 2].map((t) => Math.round(mob.valueAt(k, t, false, [9, 9, 9])[0] * 1e6) / 1e6), [0, 5, 10, 5, 0])
  assert.ok(mob.valueAt(k, 0.3, true, [0, 0, 0])[0] > 5); assert.deepEqual(mob.valueAt(undefined, 1, true, [1, 1, 1]), [1, 1, 1])
})

test('dragging a pose becomes keys, and showing them gives the same pose', () => {
  const model = mob.bodied('two', 1, NAMES, 'P').model!, id = model.groups[2].id, pick = { cubes: [], group: id }, shown = mob.posed(model, model.animations![0], 0.25)
  let next = mob.takePose(model, 1, id, 0.25, m.move(shown, pick, [1, 2, 0]))
  next = mob.takePose(next, 1, id, 0.25, m.setTurn(mob.posed(next, next.animations![0], 0.25), pick, [-170, 0, 30]))
  const g = mob.posed(next, next.animations![0], 0.25).groups.find((x) => x.id === id)!
  near(g.turn, [-170, 0, 30]); near(g.pivot, [model.groups[2].pivot[0] + 1, model.groups[2].pivot[1] + 2, 8])
  assert.deepEqual(next.groups, model.groups); assert.deepEqual(mob.momentsOf(next.animations![0], id), [0, 0.25, 0.5, 1])
  // Dropped on another moment it stops beside it, on the side it came from, and the other keeps its pose.
  const at = (from: number, to: number) => mob.momentsOf(mob.moveKeys(next, 1, id, from, to).animations![0], id)
  assert.deepEqual([at(0.25, 0.5), at(0.25, 0), at(0.25, 7), at(0.5, 1)], [[0, 0.45, 0.5, 1], [0, 0.05, 0.5, 1], [0, 0.5, 0.95, 1], [0, 0.25, 0.95, 1]])
  assert.deepEqual(mob.poseOf(mob.moveKeys(next, 1, id, 0.25, 0.5).animations![0], id, 0.5), mob.poseOf(next.animations![0], id, 0.5))
  const close = mob.moveKeys(next, 1, id, 0.25, 0.45); assert.deepEqual([mob.landing(close.animations![0], id, 0, 0.5), mob.landing(close.animations![0], id, 0.45, 0.5), mob.landing(close.animations![0], id, 0.45, 0.3)], [0.4, 0.45, 0.3])
  assert.deepEqual(mob.momentsOf(mob.moveKeys(next, 1, id, 0.25, null).animations![0], id), [0, 0.5, 1])
  assert.deepEqual(mob.momentsOf(mob.withAnimation(next, 1, { seconds: 0.4 }).animations![0], id), [0, 0.25])
})

test('mob cubes keep whole sizes, and paint from a block keeps its way up', () => {
  const block = m.shaped('cube', 'block', 1, 'C', 'P'), into = mob.bodied('empty', 1, NAMES, 'P'), px = block.layers[0].px.slice(), words = new Uint32Array(px.buffer), [x, y] = m.regionOf(block.model!.cubes[0], 'up', false)
  words[y * block.w + x] = 0xff0000ff // the top's north west corner
  const p = m.paste(into.model!, { ...block, layers: [{ ...block.layers[0], px }] }, { cubes: [1] }), next = m.rebuild(into, p.model, p.sources)!, c = next.model!.cubes[0], [u, v, w, h] = m.regionOf(c, 'up', true)
  assert.equal(new Uint32Array(next.layers[0].px.buffer)[(v + h - 1) * next.w + u + w - 1], 0xff0000ff)
  assert.deepEqual(m.stretch(next.model!, c.id, 0, 'to', 0.6).cubes[0].to, [17, 16, 16]); assert.deepEqual(m.stretch(next.model!, c.id, 1, 'from', 0.6).cubes[0].from, [0, 1, 0])
})

test('the launcher offers what the mod maker takes, in both languages', async () => {
  const go = ['mob', 'gear'].map((f) => readFileSync(new URL(`../../internal/modmaker/${f}.go`, import.meta.url), 'utf8')).join('\n'), list = (name: string) => go.match(new RegExp(`${name} += strings\\.Fields\\("([^"]*)"\\)`))![1].split(' ').sort()
  const places = [...go.match(/biomes = map\[string\]string\{([\s\S]*?)\}/)![1].matchAll(/"(\w+)":/g)].map((m) => m[1]).sort()
  assert.deepEqual([...mob.DOES].sort(), list('behaviours')); assert.deepEqual([...mob.KNOWN].sort(), list('mobStates'))
  for (const lang of ['en', 'es']) {
    const { mob: w, gear: g } = (await import(`../src/i18n/${lang}.ts`)).default.mods
    assert.deepEqual(Object.keys(w.voices).filter(Boolean).sort(), list('voices')); assert.deepEqual(Object.keys(w.biomes).sort(), places); assert.deepEqual(Object.keys(w.lights).sort(), list('lights')); assert.deepEqual(Object.keys(w.ways).sort(), list('moves'))
    assert.deepEqual(Object.keys(g.kinds).filter(Boolean).sort(), [...gear.TOOLS, ...gear.ARMOR].sort())
  }
})

test('gear starts as good as the game\'s own', () => {
  const sword = gear.gearLike('sword', 'iron'); assert.deepEqual([sword.gear.damage, sword.gear.attack, sword.durability], [6, 1.6, 250])
  const chest = gear.gearLike('chestplate', 'diamond'); assert.deepEqual([chest.gear.protection, chest.gear.toughness, chest.durability, chest.gear.worn], [8, 2, 528, 'diamond'])
  assert.ok(!gear.materialsOf('sword').includes('leather') && !gear.materialsOf('boots').includes('wood'))
})

/** Where every cube is, at rest and halfway through each animation. */
const places = (model: m.Model, ids = model.cubes.map((c) => c.id)) => [undefined, ...model.animations!].flatMap((a) => { const at = mob.posed(model, a, 0.1); return ids.flatMap((id) => m.cornersOf(at, at.cubes.find((c) => c.id === id)!).flat()) })

test('a new cube joins the group it is picked with, and the group stays what it is', () => {
  const four = mob.bodied('four', 1, NAMES, 'P').model!
  for (const name of ['head', 'frontRight', 'body']) {
    const { model, id } = m.addCube(four, 'Ear', [9, 15, -6], [11, 18, -5]), home = model.groups.find((g) => g.name === name)!, there = model.cubes.find((c) => c.group === home.id)!
    const g = m.group(model, { cubes: [id, there.id] }, 'New')!
    assert.deepEqual(g.picked, { cubes: [], group: home.id }); assert.deepEqual(g.model.groups, four.groups); assert.deepEqual(g.model.animations, four.animations)
    assert.equal(g.model.cubes.find((c) => c.id === id)!.group, home.id); assert.deepEqual(g.model.cubes.filter((c) => c.id !== id), four.cubes)
  }
  // Into a group that is turned, with a turn of its own: nothing moves.
  const model = { ...odd(), animations: [] }, g = m.group(model, { cubes: [1, 4, 5] }, 'New')!
  assert.equal(g.picked.group, 10); assert.deepEqual(g.model.groups, model.groups); near(places(g.model), places(model), 2e-3)
})

test('grouping never takes a movement away without a word', () => {
  const model = mob.bodied('four', 1, NAMES, 'P').model!, of = (name: string) => model.cubes.find((c) => c.name === name)!.id, group = (name: string) => model.groups.find((g) => g.name === name)!
  assert.equal(m.group(model, { cubes: [of('head'), of('frontRight')] }, 'New'), null); assert.equal(m.group(model, { cubes: [of('frontLeft'), of('frontRight')] }, 'New'), null)
  // One of two moves: it takes the other's cubes. All of one group: it is a group already.
  const both = m.group(model, { cubes: [of('body'), of('head')] }, 'New')!
  assert.equal(both.picked.group, group('head').id); assert.deepEqual(both.model.groups, model.groups.filter((g) => g.name !== 'body')); assert.deepEqual(both.model.animations, model.animations)
  assert.equal(m.group(model, { cubes: [of('head')] }, 'New')!.model, model)
  // Part of one that moves: a group of its own, that still moves with it.
  const added = m.addCube(model, 'Claw', [9, 0, 0], [13, 1, 1]), whole = m.group(added.model, { cubes: [added.id, of('frontRight')] }, 'New')!.model, apart = m.group(whole, { cubes: [added.id] }, 'Claw')!
  assert.notEqual(apart.picked.group, group('frontRight').id); assert.equal(apart.model.groups.length, model.groups.length + 1); near(places(apart.model), places(whole))
})
