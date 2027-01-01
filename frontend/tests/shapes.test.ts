import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { ModElement, ModelElement } from '../src/api/types.ts'
import { craftedFrom, madeFrom, shaped, SHAPE_KINDS, SHAPES } from '../src/utils/shapes.ts'

const face = (uv: number[]) => ({ texture: 'own', uv })
const block: ModelElement[] = [
  { from: [7, 16, 7], to: [9, 18, 9], faces: {} }, // a knob on top, which is not what stairs are made of
  { from: [0, 0, 0], to: [16, 16, 16], faces: { up: face([0, 0, 4, 4]), down: face([4, 0, 8, 4]), north: face([0, 4, 4, 8]), south: face([4, 4, 8, 8]), west: face([8, 4, 12, 8]), east: face([12, 4, 16, 8]) } },
]

test('a shape shows the part of the sides of the block that is left', () => {
  const [low, high] = shaped(block, 'stairs')
  assert.deepEqual(low.faces.up.uv, [0, 0, 4, 4])
  assert.deepEqual(low.faces.north.uv, [0, 6, 4, 8], 'the lower half')
  assert.deepEqual(high.faces.up.uv, [2, 0, 4, 4], 'the east half')
  assert.deepEqual(high.faces.north.uv, [0, 4, 2, 6], 'seen from the north the east is on the left')
  for (const kind of SHAPE_KINDS) for (const e of shaped(block, kind)) for (const f of Object.values(e.faces)) assert.ok(f.uv!.every((n) => n >= 0 && n <= 16))
  assert.deepEqual(shaped([], 'slab'), [])
})

test('a shape shows the pictures the game will', () => {
  // Which of the block's sides a picture is from: each has its own quarter of the sheet.
  const from = (uv: number[]) => Object.entries(block[1].faces).find(([, f]) => uv[0] >= f.uv![0] && uv[1] >= f.uv![1] && uv[2] <= f.uv![2] && uv[3] <= f.uv![3])?.[0]
  for (const kind of SHAPE_KINDS) for (const e of shaped(block, kind)) for (const [side, f] of Object.entries(e.faces)) {
    const ends = kind === 'stairs' || kind === 'slab'
    assert.equal(from(f.uv!), ends && (side === 'up' || side === 'down') ? side : 'north', `${kind}, ${side}`)
  }
  const { up } = block[1].faces
  assert.equal(Object.keys(shaped([{ ...block[1], faces: { up } }], 'slab')[0].faces).length, 6, 'a block with one side only')
})

test('a stone button drops when it is broken by hand', () => {
  const stone = { id: 'marble', tool: 'pickaxe', level: 'iron', needsTool: true, hardness: 3, blast: 6 } as ModElement
  for (const kind of SHAPE_KINDS) {
    const small = kind === 'button' || kind === 'plate', made = madeFrom(stone, kind)
    assert.deepEqual([made.needsTool, made.level, made.hardness, made.tool], small ? [false, '', 0.5, 'pickaxe'] : [true, 'iron', 3, 'pickaxe'], kind)
  }
})

/** Where the block is in a recipe, wherever it is laid in the grid. The game takes the mirror image too. */
function laid(grid: string[], mirror = false) {
  const used = grid.flatMap((g, i) => (g ? [[mirror ? 2 - (i % 3) : i % 3, Math.floor(i / 3), g]] : [])) as [number, number, string][]
  const x = Math.min(...used.map((u) => u[0])), y = Math.min(...used.map((u) => u[1]))
  return used.map(([a, b, g]) => `${b - y},${a - x},${g}`).sort().join(' ')
}

test('no two recipes made of one block are the same', () => {
  const seen = new Map<string, string>()
  for (const kind of SHAPE_KINDS) {
    const r = craftedFrom('m:b', kind, `m:b_${SHAPES[kind].id}`)
    assert.equal(r.grid.length, 9)
    for (const key of [laid(r.grid), laid(r.grid, true)]) {
      assert.equal(seen.get(key) ?? kind, kind, `${kind} is made like ${seen.get(key)}`)
      seen.set(key, kind)
    }
  }
})

/* What people make of one material: every such recipe of Minecraft 26.3, in rows from the top. */
const COMMON = {
  bricks: '##|##', block: '###|###|###', pillar: '#|#', rod: '#|#|#', button: '#', plate: '##', slab: '###', stairs: '#  |## |###', wall: '###|###', door: '##|##|##', shelf: '###|   |###',
  'chiseled copper': ' # | # ', grate: ' # |# #| # ', shears: ' #|# ', bowl: '# #| # ', boat: '# #|###', ladder: '# #|###|# #', cauldron: '# #|# #|###', chest: '###|# #|###', lead: '## |## |  #', 'wolf armor': '#  |###|# #',
  helmet: '###|# #', chestplate: '# #|###|###', leggings: '###|# #|# #', boots: '# #|# #',
}

test('a trapdoor is made like nothing else', () => {
  const ours = laid(craftedFrom('m:b', 'trapdoor', 'm:b_trapdoor').grid)
  for (const [what, rows] of Object.entries(COMMON)) {
    const grid = [...rows.split('|').map((r) => r.padEnd(3)).join('').padEnd(9)].map((c) => (c === '#' ? 'm:b' : ''))
    assert.notEqual(ours, laid(grid), what)
  }
})
