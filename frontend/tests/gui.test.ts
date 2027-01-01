import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as g from '../src/utils/gui.ts'
import { blank, words, type Image } from '../src/utils/pixels.ts'

const none = (w: number, h: number): Image => ({ w, h, px: blank(w, h) })
const at = (img: Image, x: number, y: number) => '#' + [...img.px.slice((y * img.w + x) * 4, (y * img.w + x) * 4 + 3)].map((n) => n.toString(16).padStart(2, '0')).join('')
const chest = () => g.fromTemplate('chest', true, 'Ruby Crate', 'Paint')

test('templates have different names, grids of the right size, and everything inside', () => {
  for (const slots of [true, false]) for (const t of g.templatesFor(slots)) {
    const { gui } = g.fromTemplate(t, slots, 'T', 'P'), names = gui!.pieces.map((p) => p.name)
    assert.equal(new Set(names).size, names.length)
    for (const p of gui!.pieces) { assert.ok(p.x >= 0 && p.y >= 0 && p.x + p.w <= gui!.w && p.y + p.h <= gui!.h, `${t} ${p.name}`); assert.match(p.name, /^[a-z][a-z0-9_]*$/); assert.ok(slots || !g.NEEDS_SLOTS.includes(p.kind)) }
  }
  assert.equal(chest().gui!.pieces[0].text, 'Ruby Crate'); assert.deepEqual([chest().gui!.pieces[1].w, chest().gui!.pieces[1].h], [162, 54])
})

test('the picture is like Minecraft\'s: panel, slots in their place, bars apart', () => {
  const { gui } = g.fromTemplate('machine', true, 'T', 'P'), { background: b, filled: f } = g.render(gui!, none(176, 166), new Map())
  assert.equal(at(b, 88, 3), '#c6c6c6'); assert.equal(at(b, 88, 0), '#000000'); assert.equal(b.px[3], 0) // a cut corner
  assert.equal(at(b, 55, 16), '#373737'); assert.equal(at(b, 60, 20), '#8b8b8b'); assert.equal(at(b, 72, 33), '#ffffff')
  assert.equal(at(b, 7, 83), '#373737'); assert.equal(at(b, 7, 141), '#373737') // the hotbar is 58 lower
  assert.equal(f.px[(20 * 176 + 60) * 4 + 3], 0); assert.equal(at(f, 95, 42), '#ffffff')
})

test('paint goes over the panel and under the slots; images are stretched to their piece', () => {
  const d = chest(), red = none(176, 166); words(red.px).fill(0xff0000ff)
  const dot = none(1, 1); words(dot.px)[0] = 0xff00ff00
  const { gui } = g.addPiece(d.gui!, 'image', { name: 'pic', x: 100, y: 70, w: 8, h: 6 }), { background: b } = g.render(gui, red, new Map([['pic', dot]]))
  assert.equal(at(b, 88, 3), '#ff0000'); assert.equal(at(b, 10, 20), '#8b8b8b'); assert.equal(at(b, 107, 75), '#00ff00'); assert.equal(at(b, 108, 75), '#ff0000')
})

test('a bar shows as much as its number says, from the side it starts at', () => {
  const p = { name: 'b', kind: 'bar', x: 10, y: 20, w: 24, h: 16, max: 100 } as g.Piece
  assert.deepEqual(g.barPart({ ...p, dir: 'right' }, 50), [10, 20, 12, 16]); assert.deepEqual(g.barPart({ ...p, dir: 'left' }, 25), [28, 20, 6, 16])
  assert.deepEqual(g.barPart({ ...p, dir: 'up' }, 100), [10, 20, 24, 16]); assert.deepEqual(g.barPart({ ...p, dir: 'up' }, 25), [10, 32, 24, 4]); assert.deepEqual(g.barPart({ ...p, dir: 'down' }, 999), [10, 20, 24, 16])
})

test('pieces stay on the screen and keep a name of their own', () => {
  let { gui } = chest() as { gui: g.Gui }
  gui = g.changePiece(gui, 'storage', { x: 900, y: -50 }); assert.deepEqual([gui.pieces[1].x, gui.pieces[1].y], [14, 0])
  const a = g.addPiece(gui, 'button'), at = { x: a.gui.pieces.at(-1)!.x, y: a.gui.pieces.at(-1)!.y }, b = g.addPiece(a.gui, 'button', at); assert.deepEqual([a.name, b.name], ['button', 'button_2'])
  assert.equal(g.pieceAt(b.gui, at.x + 5, at.y + 5)?.name, 'button_2'); assert.equal(g.pieceAt(g.layerPiece(b.gui, 'button_2', -1), at.x + 5, at.y + 5)?.name, 'button')
})

test('a piece keeps its ID through every change, and no two have the same one', () => {
  const { gui } = chest(); assert.ok(gui!.pieces.every((p) => !('id' in p)))
  let now: g.Gui = { ...gui!, pieces: gui!.pieces.map((p) => ({ ...p, id: p.name + '-1' })) }
  const ids = () => Object.fromEntries(now.pieces.map((p) => [p.name, p.id]))
  const copy = g.addPiece(now, 'slots', { ...now.pieces[1], x: 20 }); assert.equal(copy.name, 'storage_2'); now = copy.gui; assert.equal(ids().storage_2, undefined); assert.ok(!('id' in now.pieces.at(-1)!))
  now = g.layerPiece(g.changePiece(now, 'storage', { name: 'box', x: 12, cols: 4 }), 'box', 1); now = g.resizeGui({ ...chest(), gui: now }, 200, 190).gui!
  assert.deepEqual(ids(), { title: 'title-1', bag_title: 'bag_title-1', box: 'storage-1', inventory: 'inventory-1', storage_2: undefined })
})

test('a new piece lands where nothing is, while there is room', () => {
  let { gui } = g.fromTemplate('blank', false, 'T', 'P') as { gui: g.Gui }
  for (const k of ['button', 'button', 'switch', 'textbox', 'bar'] as const) gui = g.addPiece(gui, k).gui
  for (const p of gui.pieces) for (const q of gui.pieces) assert.ok(p === q || p.x >= q.x + q.w || q.x >= p.x + p.w || p.y >= q.y + q.h || q.y >= p.y + p.h, `${p.name} on ${q.name}`)
})

test('slots snap to the grid of Minecraft\'s screens, others to each other', () => {
  const { gui } = g.fromTemplate('blank', true, 'T', 'P'), one = g.addPiece(gui!, 'slots').gui, p = one.pieces[0]
  assert.deepEqual([g.snap(one, p, 27, 37).x, g.snap(one, p, 27, 37).y], [25, 35])
  const two = g.addPiece(one, 'button', { x: 30, y: 100, w: 40 }).gui; assert.equal(g.snap(two, two.pieces[1], one.pieces[0].x + 2, 120).x, one.pieces[0].x)
})

test('another size keeps the paint where it is and the pieces inside', () => {
  const d = chest(), px = blank(176, 166); words(px)[5 * 176 + 9] = 0xff0000ff
  const next = g.resizeGui({ ...d, layers: [{ ...d.layers[0], px }] }, 100, 90)
  assert.equal(words(next.layers[0].px)[5 * 100 + 9], 0xff0000ff); assert.deepEqual([next.w, next.gui!.w, next.gui!.h], [100, 100, 90])
  assert.equal(g.resizeGui(d, 9999, 1).gui!.w, 256)
})

test('the numbers a GUI shows', () => {
  const { gui } = g.addPiece(g.fromTemplate('machine', true, 'T', 'P').gui!, 'label', { name: 'l', text: 'Made {made} of {total}, {made}' })
  assert.deepEqual(g.numbersIn(gui), ['progress', 'made', 'total'])
  // A bar that was renamed goes on showing its old number, so its new name is no number.
  assert.deepEqual(g.numbersIn(g.changePiece(gui, 'progress', { name: 'arrow' }), { arrow: 'progress' }), ['progress', 'made', 'total'])
})
