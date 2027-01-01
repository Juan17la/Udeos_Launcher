import { test } from 'node:test'
import assert from 'node:assert/strict'
import { putInGround } from '../src/utils/ore.ts'
import type { ModElement } from '../src/api/types.ts'

test('a block starts to drop like an ore the first time it is put in the ground, and only then', () => {
  let e = { ore: { where: '', veins: 0, size: 0, low: 0, high: 0 }, drop: { what: 'item', item: 'a:b', min: 1, max: 2, fortune: false, silk: false, xpMin: 0, xpMax: 0 } } as ModElement
  const put = (where: string) => { e = { ...e, ...putInGround(e, where) } }
  put(''); assert.deepEqual([e.drop.fortune, e.drop.silk], [false, false])
  put('nether'); assert.deepEqual([e.drop.fortune, e.drop.silk, e.drop.item], [true, true, 'a:b']); assert.deepEqual(e.ore, { where: 'nether', veins: 16, size: 14, low: 10, high: 117 })
  e.drop = { ...e.drop, fortune: false } // what the player changes stays
  put('end'); put(''); put('overworld'); assert.deepEqual([e.drop.fortune, e.drop.silk, e.ore.where, e.ore.veins], [false, true, 'overworld', 10])
})
