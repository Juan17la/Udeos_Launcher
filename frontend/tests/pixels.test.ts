// npm test (Node runs the TypeScript itself, no test library).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as p from '../src/utils/pixels.ts'
import { guiTemplate, maskAt, maskOfZone } from '../src/utils/guiTemplates.ts'
import { dressSlots, LOOKS, raiseSlots, restyle, slotBoxes, styled } from '../src/utils/slots.ts'

const RED: p.RGBA = [255, 0, 0, 255], BLUE: p.RGBA = [0, 0, 255, 255]
/** A picture from rows of letters: r, b, . (see-through). */
const img = (...rows: string[]): p.Image => {
  const px = p.blank(rows[0].length, rows.length)
  rows.join('').split('').forEach((c, i) => px.set(c === 'r' ? RED : c === 'b' ? BLUE : [0, 0, 0, 0], i * 4))
  return { w: rows[0].length, h: rows.length, px }
}
const show = (px: p.Pixels, w: number) => Array.from({ length: px.length / 4 / w }, (_, y) => Array.from({ length: w }, (_, x) => { const i = (y * w + x) * 4; return !px[i + 3] ? '.' : px[i] ? 'r' : 'b' }).join(''))
const brush = (b: Partial<p.Brush> = {}): p.Brush => ({ ink: 'color', color: RED, size: 1, tip: 'square', mirror: { x: false, y: false }, dither: false, mask: null, ...b })

test('strokes: mirror, selection, dither, single pass', () => {
  const px = p.blank(4, 2)
  new p.Stroke(px, 4, 2, brush({ mirror: { x: true, y: false } })).draw([[0, 0], [-3, 9]])
  assert.deepEqual(show(px, 4), ['r..r', '....'])
  const m = p.blank(4, 1)
  new p.Stroke(m, 4, 1, brush({ mask: p.selectRect(4, 1, [1, 0], [2, 0]) })).draw(p.line([0, 0], [3, 0]))
  assert.deepEqual(show(m, 4), ['.rr.'])
  const d = p.blank(4, 1)
  new p.Stroke(d, 4, 1, brush({ dither: true })).draw(p.line([0, 0], [3, 0]))
  assert.deepEqual(show(d, 4), ['r.r.'])
  const half = p.blank(1, 1), s = new p.Stroke(half, 1, 1, brush({ color: [255, 0, 0, 128] }))
  s.draw([[0, 0]]); s.draw([[0, 0]])
  assert.equal(half[3], 128)
})

test('in a picture with parts, painting is mirrored inside the part it is in', () => {
  const px = p.blank(6, 3), at = ([x, y]: p.Point): p.Rect | null => (y > 1 ? null : x < 4 ? [0, 0, 4, 2] : [4, 0, 2, 2])
  new p.Stroke(px, 6, 3, brush({ mirror: { x: true, y: false }, partAt: at })).draw([[0, 0], [4, 1], [1, 2]])
  assert.deepEqual(show(px, 6), ['r..r..', '....rr', '.r....'])
  // What a wide tip puts outside the part is not mirrored to its other side.
  const wide = p.blank(6, 3); new p.Stroke(wide, 6, 3, brush({ size: 3, mirror: { x: true, y: true }, partAt: at })).draw([[3, 0]])
  assert.deepEqual(show(wide, 6), ['rrrrr.', 'rrrrr.', '......'])
})

test('another picture goes over what was painted, which stays hidden and sharp', () => {
  const was = p.addLayer(p.docOf(img('rb', 'br'), 'Mine'), 'Top'), same = p.replaceDoc(was, img('bb', 'bb'), 'Diamond')
  assert.deepEqual(show(p.compose(same), 2), ['bb', 'bb']); assert.deepEqual(same.layers.map((l) => [l.name, l.visible]), [['Mine', false], ['Top', false], ['Diamond', true]]); assert.equal(p.activeLayer(same).name, 'Diamond')
  assert.deepEqual(same.layers.slice(0, 2).map((l) => l.px), was.layers.map((l) => l.px))
  // Of another size: it can still be made as large as it was.
  const less = p.replaceDoc(was, img('b'), 'Dot'), shown = p.withLayer(p.withLayer(less, 1, { visible: true }), 3, { visible: false })
  assert.deepEqual([less.w, less.h], [1, 1]); assert.deepEqual(show(p.compose(p.resizeDoc(shown, 2, 2)), 2), ['rb', 'br'])
})

test('brush tips and shapes', () => {
  assert.equal(p.tipOf(3, 'square').length, 9)
  assert.equal(p.tipOf(4, 'round').length, 12)
  assert.equal([...p.shapePoints('rect', [3, 3], [0, 0], false)].length, 12)
  assert.equal([...p.shapePoints('ellipse', [0, 0], [3, 3], true)].length, 12)
  assert.deepEqual([...p.shapePoints('ellipse', [2, 2], [2, 2], false)], [[2, 2]])
  assert.deepEqual(p.constrain('rect', [0, 0], [3, -1]), [3, -3])
})

test('fill stays in its area, or takes the colour everywhere', () => {
  const i = img('r.r', 'r.r')
  assert.deepEqual([...p.sameColor(i.px, 3, 2, [0, 0])!], [1, 0, 0, 1, 0, 0])
  assert.deepEqual([...p.sameColor(i.px, 3, 2, [0, 0], 0, true)!], [1, 0, 1, 1, 0, 1])
  p.fillMask(i.px, p.sameColor(i.px, 3, 2, [1, 0]), BLUE, null)
  assert.deepEqual(show(i.px, 3), ['rbr', 'rbr'])
})

test('floats: move, turn, flip, resize; lifting and settling loses nothing', () => {
  const d = p.docOf(img('rb..', '....', '....', '....'), 'a')
  const lifted = p.lift(d, p.selectRect(4, 4, [0, 0], [1, 0]))
  assert.deepEqual(show(p.compose(lifted), 4), show(d.layers[0].px, 4))
  const put = (patch: Partial<p.Float>) => show(p.compose(p.settle(p.withLayer(lifted, 1, { float: { ...lifted.layers[0].float!, ...patch } }))), 4)
  assert.deepEqual(put({ x: 2, y: 3 }), ['....', '....', '....', '..rb'])
  assert.deepEqual(put({ flipX: true })[0], 'br..')
  assert.deepEqual(put({ w: 4, h: 2 }).slice(0, 2), ['rrbb', 'rrbb'])
  assert.deepEqual(put({ x: 0.5, y: 0.5, angle: 90 }).slice(0, 2), ['.r..', '.b..'])
  assert.deepEqual(show(d.layers[0].px, 4)[0], 'rb..', 'the document before is untouched')
})

test('layers: order, opacity, merge, remove', () => {
  let d = p.docOf(img('rr'), 'a')
  d = p.addLayer(d, 'b')
  d = p.withLayer(d, d.active, { px: img('b.').px })
  assert.deepEqual(show(p.compose(d), 2), ['br'])
  assert.deepEqual(show(p.compose(p.moveLayer(d, d.active, -1)), 2), ['rr'])
  const half = p.compose(p.withLayer(d, d.active, { opacity: 0.5 }))
  assert.ok(Math.abs(half[0] - 128) <= 1 && Math.abs(half[2] - 128) <= 1 && half[3] === 255)
  const m = p.mergeDown(d, d.active)
  assert.equal(m.layers.length, 1); assert.deepEqual(show(p.compose(m), 2), ['br']); assert.ok(p.isFlat(m))
  assert.equal(p.removeLayer(m, m.active), m, 'the last layer stays')
  assert.equal(p.removeLayer(d, d.active).active, 1)
})

test('resizing up and back gives the same picture', () => {
  const d = p.docOf(img('rb', '.r'), 'a'), up = p.resizeDoc(d, 6, 6)
  assert.deepEqual(show(p.compose(up), 6).slice(1, 4), ['rrrbbb', 'rrrbbb', '...rrr'])
  assert.deepEqual(p.compose(p.resizeDoc(up, 2, 2)), d.layers[0].px)
})

test('selections', () => {
  const lasso = p.selectLasso(5, 5, [[0, 0], [4, 0], [4, 4], [0, 4]])
  assert.equal(lasso!.reduce((a, b) => a + b, 0), 25)
  const a = p.selectRect(3, 1, [0, 0], [1, 0]), b = p.selectRect(3, 1, [1, 0], [2, 0])
  assert.deepEqual([...p.combine(a, b, 'add')!], [1, 1, 1])
  assert.deepEqual([...p.combine(a, b, 'subtract')!], [1, 0, 0])
  assert.ok(p.isEmpty(p.invert(null, 3)))
  assert.equal(p.copyOut(p.docOf(img('...'), 'a'), null), null)
})

test('colour round trips', () => {
  for (const c of [[12, 200, 99], [255, 255, 255], [0, 0, 0], [250, 3, 77]] as const) assert.deepEqual(p.fromHsv(...p.toHsv(...c)), [...c])
  assert.deepEqual(p.fromHex('#fA0'), [255, 170, 0]); assert.equal(p.fromHex('zz'), null)
  assert.deepEqual(p.paletteOf(img('rrb.').px), ['#0000ff', '#ff0000'])
  const g = p.blank(4, 1); p.gradient(g, 4, 1, [0, 0], [3, 0], RED, BLUE, true, null)
  assert.equal(show(g, 4)[0][0] + show(g, 4)[0][3], 'rb')
  assert.deepEqual([...p.adjust(img('r').px, 240, 0, 0, null)], BLUE)
})

test('a float is resized from the side that is dragged and keeps the other', () => {
  const f = p.floatOf({ w: 4, h: 2, px: p.blank(4, 2) }, 10, 10, 8, 4)
  const right = p.resizeFloat(f, 1, 0, [22, 12], false)
  assert.deepEqual([right.x, right.y, right.w, right.h], [10, 10, 12, 4])
  const corner = p.resizeFloat(f, -1, -1, [2, 6], false)
  assert.deepEqual([corner.x, corner.y, corner.w, corner.h], [2, 6, 16, 8])
  // A quarter turn: dragging its own right side (now at the bottom) down makes it longer.
  const turned = p.resizeFloat({ ...f, angle: 90 }, 1, 0, [14, 20], false)
  assert.deepEqual([Math.round(turned.x + turned.w / 2), Math.round(turned.y + turned.h / 2), turned.w, turned.h], [14, 14, 12, 4])
  assert.equal(p.turnFloat(f, [30, 13], false).angle, 90)
  const fit = p.fitFloat({ w: 100, h: 50, px: p.blank(100, 50) }, [0, 0, 16, 16])
  assert.deepEqual([fit.x, fit.y, fit.w, fit.h, fit.smooth], [0, 4, 16, 8, true])
})

test('a large brush marks the same going along as stamped whole at every step', () => {
  for (const tip of ['square', 'round'] as const) {
    const [a, b] = [p.blank(40, 40), p.blank(40, 40)], path = p.line([8, 6], [30, 25])
    const s = new p.Stroke(a, 40, 40, brush({ size: 9, tip }))
    s.draw(path)
    for (const q of path) new p.Stroke(b, 40, 40, brush({ size: 9, tip })).draw([q])
    assert.deepEqual(a, b)
    assert.deepEqual(s.take(), p.bounds(b, 40, 40, null))
    assert.equal(s.take(), null)
  }
})

test('see-through goes through every layer that shows, once', () => {
  let d = p.addLayer(p.docOf(img('rr', 'rr'), 'base'), 'top', p.floatOf(img('bb'), 0, 0))
  const left = p.selectRect(2, 2, [0, 0], [0, 1])
  assert.deepEqual(show(p.compose(p.seeThrough(d, left, 1)), 2), ['.b', '.r'])
  const half = p.compose(p.seeThrough(d, left, 0.5))
  assert.deepEqual([...half.subarray(0, 4)], [0, 0, 255, 128])
  assert.equal(half[7], 255)
  // A hidden layer keeps what it has.
  d = p.withLayer(p.settle(d), 2, { visible: false })
  assert.deepEqual(show(p.seeThrough(d, null, 1).layers[1].px, 2), ['bb', '..'])
  const px = img('r').px
  new p.Stroke(px, 1, 1, brush({ ink: 'erase', left: 100 })).draw([[0, 0]])
  assert.equal(px[3], 100)
})

test('a part of the picture is the same as that part of the whole', () => {
  const f = { ...p.floatOf(img('rb', 'br'), 1, 1, 5, 4), angle: 30 }
  const d = p.withLayer(p.addLayer(p.docOf(img('rrrrrrrr', 'bbbbbbbb', 'rrrrrrrr', 'rrrrrrrr', 'bbbbbbbb', 'rrrrrrrr'), 'base'), 'top', f), 2, { opacity: 0.6 })
  const whole = p.compose(d), part = p.composeAt(d, [2, 1, 4, 3])
  for (let y = 0; y < 3; y++) assert.deepEqual(part.subarray(y * 16, y * 16 + 16), whole.subarray(((y + 1) * 8 + 2) * 4, ((y + 1) * 8 + 6) * 4))
})

test('free select takes what the outline goes around', () => {
  // A U: the gap between its arms stays out.
  const m = p.selectLasso(7, 5, [[0, 0], [1, 0], [1, 3], [5, 3], [5, 0], [6, 0], [6, 4], [0, 4]])!
  assert.deepEqual(Array.from({ length: 5 }, (_, y) => [...m.subarray(y * 7, y * 7 + 7)].join('')), ['1100011', '1100011', '1100011', '1111111', '1111111'])
})

test('the parts of a screen can be selected', () => {
  const t = guiTemplate('assets/minecraft/textures/gui/container/crafting_table.png', '1.21.1')!
  const on = (m: Uint8Array | null, x: number, y: number) => m![y * 2 * 512 + x * 2]
  const result = maskOfZone(t, 'result', 512, 512, 2, false), back = maskOfZone(t, 'background', 512, 512, 2, false)
  assert.deepEqual([on(result, 130, 40), on(result, 3, 8)], [1, 0])
  assert.deepEqual([on(back, 130, 40), on(back, 3, 8), on(back, 200, 8)], [0, 1, 0]) // 200 is past the screen
  const slot = maskAt(t, 10, 90, 512, 512, 2, false) // the first inventory slot only
  assert.deepEqual([on(slot, 10, 90), on(slot, 30, 90)], [1, 0])
  assert.equal(slot!.reduce((a, b) => a + b, 0), 32 * 32)
  assert.equal(maskAt(t, 3, 8, 512, 512, 2, false), null)
})

test('an image shown smaller than one pixel is still an image', () => {
  // It used to be halved for ever once it was down to one pixel, which froze the launcher.
  const photo = img('rrbb', 'rrbb', 'bbrr', 'bbrr')
  assert.deepEqual([p.sourceFor(photo, 0.05, 0.05, true).w, p.sourceFor(photo, 0.05, 0.05, true).h], [1, 1])
  assert.equal(p.sourceFor(img('rbrbrbrb'), 0.5, 0.01, true).w, 1)
  p.lowRes(p.addLayer(p.docOf(img('rrrrrrrr', 'rrrrrrrr'), 'base'), 'photo', p.fitFloat(photo, [1, 1, 1, 1])), 2)
})

test('a larger texture shows more of an image and leaves the rest as it looked', () => {
  const photo = img('rbrb', 'brbr', 'rbrb', 'brbr')
  const d = p.addLayer(p.docOf(img('rr..', 'rr..', '....', '....'), 'base'), 'photo', p.fitFloat(photo, [2, 2, 2, 2]))
  const up = p.compose(p.resizeDoc(d, 8, 8)), at = (x: number, y: number) => [...up.subarray((y * 8 + x) * 4, (y * 8 + x) * 4 + 4)]
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
    assert.deepEqual(at(4 + x, 4 + y), (x + y) % 2 ? BLUE : RED) // every pixel of the photo
    assert.deepEqual(at(x, y), RED) // the painted corner
  }
})

test('slots get a look of their own over whatever covers the screen', () => {
  const PATH = 'assets/minecraft/textures/gui/container/crafting_table.png', t = guiTemplate(PATH, '1.21.1')!, S = 512, hex = (v: p.RGBA) => p.toHex(v)
  // A grey panel with Minecraft's slots on it.
  const ground = p.blank(S, S), w32 = p.words(ground), all = slotBoxes(t, null, S)
  const rect = (x: number, y: number, w: number, h: number, c: number) => { for (let j = y * 2; j < (y + h) * 2; j++) w32.fill(c, j * S + x * 2, j * S + (x + w) * 2) }
  const vanilla = ([x, y, w, h]: number[]) => { rect(x, y, w, h, 0xffffffff); rect(x, y, w - 1, h - 1, 0xff373737); rect(x + 1, y + 1, w - 2, h - 2, 0xff8b8b8b) }
  w32.fill(0xffc6c6c6)
  all.forEach(vanilla)
  const at = (d: p.Doc, x: number, y: number) => [...p.composeAt(d, [x * 2, y * 2, 1, 1])] as p.RGBA
  assert.equal(all.length, 9 + 1 + 27 + 9)
  assert.deepEqual(all.find(([x]) => x > 110 && x < 125), [119, 30, 26, 26]) // the big frame of the result
  const plain = p.docOf({ w: S, h: S, px: ground }, 'base')

  const classic = dressSlots(plain, all, LOOKS.classic, 'Slots')
  assert.deepEqual([[10, 90], [7, 90], [24, 90], [3, 8]].map(([x, y]) => hex(at(classic, x, y))), ['#8b8b8b', '#373737', '#ffffff', '#c6c6c6'])
  assert.equal(hex(at(dressSlots(plain, all, LOOKS.hidden, 'Slots'), 10, 90)), '#c6c6c6') // the old slot is gone too

  // Slots between other slots and the black box of the player: the panel's color is further out.
  const own = guiTemplate(PATH.replace('crafting_table', 'inventory'), '1.21.1')!, before = ground.slice()
  w32.fill(0xffc6c6c6)
  rect(25, 7, 51, 72, 0xff000000)
  slotBoxes(own, null, S).forEach(vanilla)
  const cleared = dressSlots(p.docOf({ w: S, h: S, px: ground.slice() }, 'base'), slotBoxes(own, null, S), LOOKS.hidden, 'Slots')
  for (const [x, y] of [[10, 30], [10, 50], [80, 110], [80, 70]]) assert.equal(hex(at(cleared, x, y)), '#c6c6c6')
  assert.deepEqual(dressSlots(cleared, slotBoxes(own, null, S), LOOKS.hidden, 'Slots'), cleared)
  ground.set(before)

  // One slot, then another look for it: nothing adds up, the others stay.
  const one = slotBoxes(t, maskAt(t, 10, 90, S, S, 2, false), S)
  assert.deepEqual(one, [[7, 83, 18, 18]])
  const twice = dressSlots(dressSlots(plain, one, LOOKS.dark, 'Slots'), one, LOOKS.glass, 'Slots')
  assert.deepEqual(twice, dressSlots(plain, one, LOOKS.glass, 'Slots'))
  assert.equal(hex(at(twice, 28, 90)), '#8b8b8b')
  assert.equal(at(dressSlots(classic, one, LOOKS.hole, 'Slots'), 10, 90)[3], 0)

  // A photo over everything goes under the slots, an icon in a slot stays over them.
  const photo = p.floatOf(img('b'), 0, 0, 352, 332), icon = p.floatOf(img('r'), 16, 168, 32, 32)
  const over = dressSlots(p.addLayer(plain, 'photo', photo), all, LOOKS.classic, 'Slots')
  assert.deepEqual([hex(at(over, 10, 90)), hex(at(over, 3, 8))], ['#8b8b8b', '#0000ff'])
  assert.deepEqual(raiseSlots(p.addLayer(classic, 'photo', photo)).layers.map((l) => l.name), ['base', 'photo', 'Slots'])
  assert.deepEqual(dressSlots(p.addLayer(over, 'icon', icon), all, LOOKS.dark, 'Slots').layers.map((l) => l.name), ['base', 'photo', 'Slots', 'icon'])

  // A picture painted into the texture itself is not wiped by a see-through slot.
  const busy = p.docOf({ w: S, h: S, px: ground.map((v, i) => (i % 4 === 3 ? 255 : (i * 7) % 251)) }, 'base')
  assert.equal(dressSlots(busy, all, LOOKS.outline, 'Slots').layers[0].px[(180 * S + 20) * 4], busy.layers[0].px[(180 * S + 20) * 4])
})

test('the slots of one screen go on another, group by group', () => {
  const at = (n: string) => guiTemplate(`assets/minecraft/textures/gui/container/${n}.png`, '1.21.1')!, table = at('crafting_table'), chest = at('generic_54')
  const every = slotBoxes(table, null, 512), hotbar = slotBoxes(table, maskOfZone(table, 'hotbar', 512, 512, 2, false), 512)
  const count = (s: Parameters<typeof styled>[1]) => styled(chest, s).map(([l, b]) => [l, b.length])
  let style = restyle({}, table, every, LOOKS.glass)
  assert.deepEqual(style, { all: LOOKS.glass })
  style = restyle(style, table, hotbar, LOOKS.dark)
  assert.deepEqual(count(style), [[LOOKS.glass, 54 + 27], [LOOKS.dark, 9]])
  assert.deepEqual(restyle(style, table, hotbar.slice(0, 1), LOOKS.hole), style) // one slot is of its screen only
  assert.deepEqual(count({}), [])
  assert.deepEqual(restyle(style, table, every, LOOKS.outline), { all: LOOKS.outline })
})
