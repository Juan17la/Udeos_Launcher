import { test } from 'node:test'
import assert from 'node:assert/strict'
import { freeId, idFrom } from '../src/utils/modIds.ts'

test('names become IDs the game takes', () => {
  for (const [name, id] of [['Ruby Crate', 'ruby_crate'], ['  Caja del Rubí ¡nueva! ', 'caja_del_rubi_nueva'], ['3D Lamp', 'd_lamp'], ['日本', ''], ['a__b--c', 'a_b_c'], ['Señal', 'senal']]) assert.equal(idFrom(name), id)
  assert.ok(idFrom('x'.repeat(99)).length <= 40)
})

test('an ID that is taken gets a number, also when only its _ differs', () => {
  const has = ['marble_block', 'rubyore', 'gem', 'gem_2']
  assert.deepEqual(['marble_block', 'ruby_ore', 'gem', 'lamp', ''].map((w) => freeId(w, has)), ['marble_block_2', 'ruby_ore_2', 'gem_3', 'lamp', ''])
  assert.ok(freeId('x'.repeat(40), ['x'.repeat(40)]).length <= 40)
})
