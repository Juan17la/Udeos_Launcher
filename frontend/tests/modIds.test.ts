import { test } from 'node:test'
import assert from 'node:assert/strict'
import { idFrom } from '../src/utils/modIds.ts'

test('names become IDs the game takes', () => {
  for (const [name, id] of [['Ruby Crate', 'ruby_crate'], ['  Caja del Rubí ¡nueva! ', 'caja_del_rubi_nueva'], ['3D Lamp', 'd_lamp'], ['日本', ''], ['a__b--c', 'a_b_c'], ['Señal', 'senal']]) assert.equal(idFrom(name), id)
  assert.ok(idFrom('x'.repeat(99)).length <= 40)
})
