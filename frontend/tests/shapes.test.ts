import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { ModelElement } from '../src/api/types.ts'
import { craftedFrom, shaped, SHAPE_KINDS, SHAPES } from '../src/utils/shapes.ts'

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

test('no two recipes made of one block are the same', () => {
  const seen = new Map<string, string>()
  for (const kind of SHAPE_KINDS) {
    const r = craftedFrom('m:b', kind, `m:b_${SHAPES[kind].id}`)
    assert.equal(r.grid.length, 9)
    const used = r.grid.flatMap((g, i) => (g ? [[i % 3, Math.floor(i / 3), g]] : [])) as [number, number, string][], x = Math.min(...used.map((u) => u[0])), y = Math.min(...used.map((u) => u[1]))
    const key = used.map(([a, b, g]) => `${a - x},${b - y},${g}`).join(' ')
    assert.equal(seen.get(key), undefined, `${kind} is made like ${seen.get(key)}`)
    seen.set(key, kind)
  }
})
