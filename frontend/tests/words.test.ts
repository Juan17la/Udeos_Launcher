import assert from 'node:assert/strict'
import { test } from 'node:test'
import { found, gameLocales } from '../src/utils/words.ts'

test('names come in the Spanish of the player, and the other one is there to search', () => {
  assert.deepEqual(gameLocales('es', 'es-ES'), ['es_es', 'es_mx'])
  assert.deepEqual(gameLocales('es', 'es-CO'), ['es_mx', 'es_es'])
  assert.deepEqual(gameLocales('es', 'en-US'), ['es_mx', 'es_es'])
  assert.deepEqual(gameLocales('en', 'es-ES'), [])
})
test('accents and capitals do not matter', () => {
  const name = 'Carbón\nHulla\nCoal'
  for (const typed of ['carbon', 'CARBÓN', 'hulla', 'coal', '']) assert.ok(found(name, typed), typed)
  assert.ok(!found(name, 'diamante'))
})
