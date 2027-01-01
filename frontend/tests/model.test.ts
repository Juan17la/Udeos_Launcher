import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as m from '../src/utils/model.ts'
import { basisOf, draw, hitAt, projector, sceneOf, startCamera } from '../src/utils/model3d.ts'
import { addLayer, blank, compose, words, type Doc, type Image } from '../src/utils/pixels.ts'

const near = (a: number[], b: number[]) => assert.ok(a.length === b.length && a.every((n, i) => Math.abs(n - b[i]) < 1e-3), `${a} is not ${b}`)
const model = (size: m.Vec, ...cubes: Partial<m.Cube>[]): Omit<m.Model, 'sheet'> => ({ kind: 'block', size, solid: 'cubes', detail: 1, groups: [], cubes: cubes.map((c, i) => ({ id: i + 1, name: 'c', from: [0, 0, 0], to: [16, 16, 16], pivot: [8, 8, 8], turn: [0, 0, 0], faces: {}, at: [0, 0], box: [0, 0, 0], ...c })) })
/** Every pixel of the texture different, so a side in the wrong place or the wrong way round shows. */
const speckled = (d: Doc): Doc => { const px = d.layers[0].px.slice(), p = words(px); for (let i = 0; i < p.length; i++) p[i] = (0xff000000 | ((i * 2654435761) >>> 8)) >>> 0; return { ...d, layers: [{ ...d.layers[0], px }] } }
const side = (d: Doc, id: number, s: m.Side) => { const c = d.model!.cubes.find((x) => x.id === id)!, [x, y, w, h] = m.regionOf(c, s, false), p = words(compose(d)); return Array.from({ length: h }, (_, j) => [...p.slice((y + j) * d.w + x, (y + j) * d.w + x + w)]) }
const picture = (els: Parameters<typeof sceneOf>[0]['elements'], d: Doc, yaw: number, center: m.Vec) => {
  const t = new Map([[m.OWN, { w: d.w, h: d.h, px: compose(d) }]]), out = new Uint8ClampedArray(240 * 240 * 4)
  const scene = { ...sceneOf({ name: 'x', layers: [], elements: els }, t, new Set()), center, span: 90 }
  return { out, frame: draw(out, 240, 240, scene, t, { ...startCamera(false), yaw }, false), scene }
}

test('no two cubes share a place on the texture', () => {
  const d = m.shaped('chair', 'block', 2, 'Cube', 'Paint'), seen = new Set<number>()
  for (const c of d.model!.cubes) for (const s of m.SIDES) { const [x, y, w, h] = m.regionOf(c, s, false); assert.ok(x + w <= d.w && y + h <= d.h); for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) { assert.ok(!seen.has(j * d.w + i)); seen.add(j * d.w + i) } }
})

test('paint stays on its side when cubes change, on every layer', () => {
  let d = speckled(m.start(model([1, 1, 1], { to: [4, 4, 4] }, { from: [8, 0, 0], to: [12, 6, 3] }), 'Paint'))
  d = addLayer(d, 'Top'); const top = d.layers[1].px.slice(); const [x, y] = m.regionOf(d.model!.cubes[1], 'south', false); words(top)[y * d.w + x] = 0xff0000ff; d = { ...d, layers: [d.layers[0], { ...d.layers[1], px: top }] }
  const was = m.SIDES.map((s) => side(d, 2, s)), next = m.rebuild(d, m.stretch(d.model!, 1, 1, 'to', 12))!
  assert.deepEqual(m.SIDES.map((s) => side(next, 2, s)), was)
  assert.equal(was[3][0][0], 0xff0000ff)
  const grown = side(next, 1, 'south')
  assert.equal(grown.length, 16); assert.deepEqual(grown.slice(0, 4), side(d, 1, 'south')); assert.deepEqual(grown[15], grown[3])
})

test('moving a cube leaves the texture alone; a model too large for one is refused', () => {
  const d = m.shaped('table', 'block', 1, 'Cube', 'Paint')
  assert.equal(m.rebuild(d, m.move(d.model!, { cubes: [1] }, [0, 1, 0]))!.layers, d.layers)
  assert.equal(m.rebuild(d, { ...d.model!, detail: 4, cubes: Array.from({ length: 200 }, (_, i) => ({ ...d.model!.cubes[0], id: i + 1, from: [0, 0, 0] as m.Vec, to: [128, 128, 128] as m.Vec })) }), null)
})

test('a group turned around its pivot carries turned cubes, and letting go moves nothing', () => {
  const d = m.start(model([1, 1, 1], { from: [2, 3, 4], to: [6, 9, 5], turn: [20, -35, 50], pivot: [1, 2, 3] }, { from: [8, 0, 0], to: [12, 6, 3] }), 'P')
  const g = m.group(d.model!, { cubes: [1, 2] }, 'G'), corners = (x: m.Model) => x.cubes.map((c) => m.cornersOf(x, c).flat())
  corners(g.model).forEach((c, i) => near(c, corners(d.model!)[i]))
  const turned = m.setTurn(g.model, g.picked, [15, 90, -30]), out = m.ungroup(turned, g.picked.group!)
  corners(out).forEach((c, i) => near(c, corners(turned)[i]))
  const moved = m.setGroupPivot(turned, g.picked.group!, [0, 5, 9])
  corners(moved).forEach((c, i) => near(c, corners(turned)[i]))
  near(m.cornersOf(out, m.withPivot(out.cubes[0], [7, 7, 7])).flat(), corners(out)[0])
})

test('mirroring twice gives the same model and paint, once swaps left and right', () => {
  const d = speckled(m.start(model([1, 1, 1], { from: [1, 0, 2], to: [5, 8, 9], turn: [0, 30, 10], pivot: [2, 0, 3] }), 'P')), pick = { cubes: [1] }
  const once = m.mirror(d.model!, d, pick), a = m.rebuild(d, once.model, once.sources)!
  assert.deepEqual(side(a, 1, 'west'), side(d, 1, 'east').map((r) => [...r].reverse()))
  near(m.cornersOf(a.model!, a.model!.cubes[0]).map((v) => 16 - v[0]).sort(), m.cornersOf(d.model!, d.model!.cubes[0]).map((v) => v[0]).sort())
  const again = m.mirror(a.model!, a, pick), b = m.rebuild(a, again.model, again.sources)!
  assert.deepEqual(m.SIDES.map((s) => side(b, 1, s)), m.SIDES.map((s) => side(d, 1, s)))
  assert.deepEqual(b.model!.cubes[0].turn, d.model!.cubes[0].turn)
})

test('copies bring their paint along, also from another model', () => {
  const d = speckled(m.start(model([1, 1, 1], { to: [4, 4, 4] }), 'P')), other = m.shaped('slab', 'block', 1, 'C', 'P')
  for (const into of [d, other]) { const p = m.paste(into.model!, d, { cubes: [1] }), next = m.rebuild(into, p.model, p.sources)!; assert.deepEqual(side(next, p.picked.cubes[0], 'north'), side(d, 1, 'north')) }
})

test('a large block looks the same cut into its spaces, inside the limits of the game', () => {
  const d = speckled(m.start(model([3, 2, 1], { from: [0, 0, 0], to: [48, 20, 16] }, { from: [4, 20, 4], to: [44, 24, 7], turn: [0, 20, 12], pivot: [24, 22, 6] }, { from: [-6, 2, 3], to: [54, 5, 20] }), 'P'))
  const { parts } = m.bake(d.model!), whole = m.elementsOf(d.model!).elements
  assert.equal(parts.length, 6)
  for (const p of parts) for (const e of p.elements) for (const v of [...e.from, ...e.to]) assert.ok(v >= -16 && v <= 32, `${v}`)
  const back = parts.flatMap((p) => p.elements.map((e) => { const by = (v: number[]) => v.map((n, i) => n + p.at[i] * 16); return { ...e, from: by(e.from), to: by(e.to), ...(e.rotation ? { rotation: { ...e.rotation, origin: by(e.rotation.origin) } } : {}), faces: Object.fromEntries(Object.entries(e.faces).map(([k, f]) => [k, { ...f, texture: m.OWN }])) } }))
  for (const yaw of [0.6, 2.4, 4]) {
    const a = picture(whole, d, yaw, [24, 16, 8]).out, b = picture(back, d, yaw, [24, 16, 8]).out
    let holes = 0, other = 0, all = 0
    for (let i = 0; i < a.length; i += 4) { if (a[i + 3]) all++; if (a[i + 3] !== b[i + 3]) holes++; else if (a[i] !== b[i] || a[i + 1] !== b[i + 1]) other++ }
    assert.equal(holes, 0); assert.ok(other < all * 0.01, `${other} of ${all}`)
  }
})

test('the solid shape follows the cubes, or is full, or nothing', () => {
  const d = m.start(model([2, 1, 1], { from: [0, 0, 0], to: [24, 8, 16] }), 'P'), solid = (s: m.Model['solid']) => m.bake({ ...d.model!, solid: s }).parts.map((p) => p.solid)
  assert.deepEqual(solid('cubes'), [[[0, 0, 0, 16, 8, 16]], [[0, 0, 0, 8, 8, 16]]])
  assert.deepEqual(solid('full'), [[[0, 0, 0, 16, 16, 16]], [[0, 0, 0, 16, 16, 16]]])
  assert.deepEqual(solid('none').flat(), [])
})

test('what the game cannot show is noticed', () => {
  const d = m.start(model([1, 1, 1], {}), 'P'), at = (x: number) => m.fits(m.move(d.model!, { cubes: [1] }, [x, 0, 0]))
  assert.deepEqual([at(16), at(17), at(-16), at(-17)], [true, false, true, false])
})

test('a file of the game comes in with its own pictures as paint and the rest as references', () => {
  const img: Image = { w: 32, h: 32, px: blank(32, 32) }; words(img.px).forEach((_, i, p) => { p[i] = (0xff000000 | i) >>> 0 })
  const d = m.imported({ name: 'x', layers: [], elements: [{ from: [0, 0, 0], to: [16, 16, 16], rotation: { origin: [8, 8, 8], axis: 'y', angle: 45, rescale: true }, faces: { north: { texture: 'a.png', uv: [0, 0, 16, 16], rotation: 90 }, up: { texture: 'game.png' } } }] }, 'block', new Map([['a.png', img]]), 'C', 'P')
  const c = d.model!.cubes[0]
  assert.equal(d.model!.detail, 2); assert.deepEqual(c.turn, [0, 45, 0]); near([c.to[0] - c.from[0]], [16 * Math.SQRT2])
  assert.deepEqual(c.faces.up, { tex: 'game.png', uv: [0, 0, 16, 16] }); assert.deepEqual(c.faces.down, { off: true }); assert.deepEqual(c.faces.north, {})
  // Turned a quarter: the picture's bottom left is at the top left.
  assert.equal(side(d, 1, 'north')[0][0] & 0xffffff, 31 * 32)
  assert.deepEqual(m.bake(d.model!).textures, { game0: 'game.png', own: '' })
})

test('part of a turned picture is the same part of the side', () => {
  for (const [turn, want] of [[0, [0, 0, 8, 4]], [90, [0, 8, 4, 16]], [180, [8, 12, 16, 16]], [270, [12, 0, 16, 8]]] as [number, number[]][]) assert.deepEqual(m.cutUV([0, 0, 16, 16], turn, 0, 0, 0.5, 0.25), want)
})

test('a click finds the side it lands on', () => {
  const d = speckled(m.start(model([1, 1, 1], {}), 'P')), { frame, scene } = picture(m.elementsOf(d.model!).elements, d, 0, [8, 8, 8])
  const hit = hitAt(frame, 120, 120)!, [x, y, w, h] = m.regionOf(d.model!.cubes[0], 'south', false)
  assert.ok(hit.path === m.OWN && hit.x >= x && hit.x < x + w && hit.y >= y && hit.y < y + h)
  assert.equal(scene.quads[frame.id[120 * 240 + 120]].side, 'south')
})

test('each angle turns a cube around the axis its ring shows, also in a turned group', () => {
  const d = m.start(model([1, 1, 1], { from: [2, 3, 4], to: [6, 9, 5], turn: [20, -35, 50], pivot: [1, 2, 3] }), 'P'), g = m.group(d.model!, { cubes: [1] }, 'G')
  const at = m.setTurn(g.model, g.picked, [40, 10, -70]), c = at.cubes[0], axes = m.gimbal(c.turn, m.placed(at, c).group), pivot = m.pivotOf(at, c)
  for (const i of [0, 1, 2]) {
    const turn = [...c.turn] as m.Vec; turn[i] += 30
    const next = m.setTurn(at, { cubes: [1] }, turn), along = (x: m.Model) => m.cornersOf(x, x.cubes[0]).map((v) => v.reduce((sum, n, k) => sum + (n - pivot[k]) * axes[i][k], 0))
    near(along(next), along(at)) // nothing moves along the axis it turns around
  }
})

test('rolling follows the hand and keeps the numbers near what they were', () => {
  const d = m.start(model([1, 1, 1], {}), 'P'), pick = { cubes: [1] }, front: m.Vec[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], turned = (t: m.Vec, x: number, y: number) => m.roll(m.setTurn(d.model!, pick, t), pick, front, x, y).cubes[0].turn
  assert.deepEqual(turned([0, 0, 0], 0, 30), [0, 30, 0]); assert.deepEqual(turned([0, 0, 0], 25, 0), [25, 0, 0]); assert.deepEqual(turned([0, 100, 0], 0, 5), [0, 105, 0])
  for (const cam of [startCamera(false), { ...startCamera(false), yaw: 1, pitch: -0.7 }]) {
    // Whatever faces the eye goes the way the hand went.
    const [right, up, eye] = basisOf(cam), dot = (a: number[], b: number[]) => a.reduce((sum, n, i) => sum + n * b[i], 0), sees = projector({ quads: [], flat: false, center: [0, 0, 0] }, 100, 100, cam)
    near(sees(eye), [50, 50]); assert.ok(sees(right)[0] > 50 && sees(up)[1] < 50)
    const next = m.roll(d.model!, pick, [right, up, eye], 0, 20), v = m.axesOf(m.placed(next, next.cubes[0]).turn), moved = [0, 1, 2].map((i) => eye[0] * v[0][i] + eye[1] * v[1][i] + eye[2] * v[2][i])
    assert.ok(dot(moved, right) > 0.3 && Math.abs(dot(moved, up)) < 0.02)
  }
})

test('a texture covers a side at its own size and repeats, or stretches, and is paint from then on', () => {
  const img: Image = { w: 16, h: 16, px: blank(16, 16) }; words(img.px).forEach((_, i, p) => { p[i] = (0xff000000 | (i + 1)) >>> 0 })
  const d = addLayer(speckled(m.start(model([2, 1, 1], { to: [24, 16, 8], faces: { south: { tex: 'game.png' }, up: { off: true } } }), 'P')), 'Top'), on = [{ id: 1, side: 'south' as const }]
  const real = m.cover(d, on, img, false), got = side(real, 1, 'south')
  assert.equal(got[3][5] & 0xffffff, 3 * 16 + 5 + 1); assert.equal(got[3][21], got[3][5])
  assert.deepEqual(real.model!.cubes[0].faces, { south: {}, up: { off: true } }); assert.deepEqual(side(real, 1, 'north'), side(d, 1, 'north')); assert.equal(real.layers[0].px, d.layers[0].px)
  assert.equal(side(m.cover(d, on, img, true), 1, 'south')[0][23] & 0xffffff, 16)
  const [x, y, w, h] = m.regionOf(real.model!.cubes[0], 'south', false)
  assert.deepEqual([m.sideOn(real.model!, [x, y]), m.sideOn(real.model!, [x + w - 1, y + h - 1]), m.sideOn(real.model!, [real.w - 1, real.h - 1])], [on[0], on[0], null])
})

test('every pixel of the texture knows the side it is mirrored in', () => {
  const model = m.shaped('chair', 'block', 2, 'C', 'P').model!
  for (const c of model.cubes) for (const s of m.SIDES) { const r = m.regionOf(c, s, false); if (r[2] && r[3]) assert.deepEqual([m.partOn(model, [r[0], r[1]]), m.partOn(model, [r[0] + r[2] - 1, r[1] + r[3] - 1])], [r, r]) }
  assert.equal(m.partOn(model, [model.sheet - 1, model.sheet - 1]), null)
})

test('on a mob a texture is the right way up on every side, as on a block', () => {
  const img: Image = { w: 16, h: 16, px: blank(16, 16) }; words(img.px).forEach((_, i, p) => { p[i] = (0xff000000 | (i * 997 + 1)) >>> 0 })
  const seen = (kind: m.Kind, pitch: number, yaw: number) => {
    const s = m.start({ ...model([1, 1, 1], {}), kind }, 'P'), d = m.cover(s, m.SIDES.map((x) => ({ id: 1, side: x })), img, false), t = new Map([[m.OWN, { w: d.w, h: d.h, px: compose(d) }]]), out = new Uint8ClampedArray(120 * 120 * 4)
    draw(out, 120, 120, { ...sceneOf({ name: '', layers: [], elements: m.elementsOf(d.model!).elements }, t, new Set()), center: [8, 8, 8], span: 30 }, t, { ...startCamera(false), yaw, pitch }, false)
    return out
  }
  for (const [pitch, yaw] of [[1.57, 0], [-1.57, 0], [0, 0], [0, Math.PI], [0, Math.PI / 2], [0, -Math.PI / 2]]) { const a = seen('block', pitch, yaw), b = seen('mob', pitch, yaw); let off = 0; for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 2) off++; assert.ok(off < a.length * 0.01, `${pitch} ${yaw}: ${off}`) }
})

test('cubes of a block join a group too; those of two groups make a new one, and nothing moves', () => {
  const at = (from: m.Vec, more: Partial<m.Cube> = {}) => ({ from, to: from.map((n) => n + 3) as m.Vec, ...more })
  let d = m.start(model([1, 1, 1], at([0, 0, 0]), at([4, 2, 1], { turn: [10, 20, 30], pivot: [5, 3, 2] }), at([9, 1, 6]), at([3, 8, 8])), 'P').model!
  const corners = (x: m.Model) => x.cubes.flatMap((c) => m.cornersOf(x, c).flat()), near = (a: number[], b: number[]) => assert.ok(a.every((n, i) => Math.abs(n - b[i]) < 2e-3))
  const a = m.group(d, { cubes: [1] }, 'A')!; d = m.setTurn(a.model, a.picked, [30, -40, 15])
  const b = m.group(d, { cubes: [3] }, 'B')!, joined = m.group(b.model, { cubes: [1, 2] }, 'New')!, merged = m.group(joined.model, { cubes: [2, 3] }, 'New')!
  assert.deepEqual(joined.model.groups, b.model.groups); assert.equal(joined.picked.group, a.picked.group); near(corners(joined.model), corners(b.model))
  assert.deepEqual(merged.model.groups.map((g) => g.name), ['A', 'New']); near(corners(merged.model), corners(b.model))
})

/** Two arms of two cubes and a head of one, all with an animation, a body of one that does not move, and a loose cube. */
function moving() {
  const at = (from: m.Vec, group?: number) => ({ from, to: from.map((n) => n + 3) as m.Vec, ...(group ? { group } : {}) }), key = [{ t: 0, v: [10, 0, 0] as m.Vec }]
  const d = m.start({ ...model([1, 1, 1], at([0, 0, 0], 11), at([0, 4, 0], 11), at([12, 0, 0], 12), at([12, 4, 0], 12), at([6, 12, 6], 13), at([6, 6, 6], 14), at([1, 1, 9])), kind: 'mob',
    groups: ['Right arm', 'Left arm', 'Head', 'Body'].map((name, i): m.Group => ({ id: 11 + i, name, pivot: [6, 6, 6], turn: i ? [0, 0, 0] : [20, -30, 10], ...(name === 'Head' ? { look: true } : {}) })),
    animations: [{ id: 1, name: 'walk', seconds: 1, loop: true, smooth: false, keys: { 11: { turn: key }, 12: { turn: key } } }, { id: 2, name: 'attack', seconds: 1, loop: false, smooth: false, keys: { 11: { move: key }, 12: { move: [] } } }] }, 'P')
  return d.model!
}

test('a cube goes from one group that moves to another, and no group loses its movement', () => {
  const d = moving(), homes = (x: m.Model) => x.cubes.map((c) => x.groups.find((g) => g.id === c.group)?.name ?? '-'), corners = (x: m.Model) => x.cubes.flatMap((c) => m.cornersOf(x, c).flat())
  const same = (x: m.Model) => { assert.deepEqual([x.groups, x.animations], [d.groups, d.animations]); corners(x).forEach((n, i) => assert.ok(Math.abs(n - corners(d)[i]) < 2e-3)) }
  // All of the head, one of the two of an arm: only the head can take both.
  const head = m.group(d, { cubes: [2, 5] }, 'New')!; assert.equal(head.picked.group, 13); assert.deepEqual(homes(head.model), ['Right arm', 'Head', 'Left arm', 'Left arm', 'Head', 'Body', '-']); same(head.model)
  // One of each arm: either could, so somebody has to say.
  const two = { cubes: [2, 3] }; assert.equal(m.group(d, two, 'New'), null); assert.deepEqual(m.takers(d, two).map((g) => g.name), ['Right arm', 'Left arm'])
  const left = m.group(d, two, 'New', 12)!; assert.deepEqual(homes(left.model), ['Right arm', 'Left arm', 'Left arm', 'Left arm', 'Head', 'Body', '-']); same(left.model)
  const right = m.group(d, { cubes: [2, 3, 7] }, 'New', 11)!; assert.deepEqual(homes(right.model), ['Right arm', 'Right arm', 'Right arm', 'Left arm', 'Head', 'Body', 'Right arm']); same(right.model)
  // All of two groups that move: one of them would stop.
  for (const cubes of [[1, 2, 5], [1, 2, 3, 4]]) { assert.equal(m.group(d, { cubes }, 'New'), null); assert.deepEqual(m.takers(d, { cubes }), []); assert.equal(m.group(d, { cubes }, 'New', 11), null) }
  assert.deepEqual(d.groups.map((g) => m.movesIn(d, g)), [{ animations: ['walk', 'attack'], look: false }, { animations: ['walk'], look: false }, { animations: [], look: true }, { animations: [], look: false }])
})

test('Ctrl-click adds a cube or a whole group to what is picked, and takes it out again', () => {
  const d = moving(), arm = [1, 2]
  assert.deepEqual(m.pickMore(d, { cubes: [7] }, arm), { cubes: [7, 1, 2] }); assert.deepEqual(m.pickMore(d, { cubes: [7, 1] }, arm), { cubes: [7, 1, 2] }); assert.deepEqual(m.pickMore(d, { cubes: [7, 1, 2] }, arm), { cubes: [7] })
  assert.deepEqual(m.pickMore(d, { cubes: [], group: 11 }, [7]), { cubes: [1, 2, 7] }) // a picked group is its cubes
  const g = m.group(d, m.pickMore(d, { cubes: [7] }, arm), 'New')!; assert.equal(g.picked.group, 11); assert.deepEqual(g.model.animations, d.animations)
})
