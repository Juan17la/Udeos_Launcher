import assert from 'node:assert/strict'
import { test } from 'node:test'
import { found, gameLocales, search } from '../src/utils/words.ts'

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
test('what is called just what was typed comes first, then what starts with it', () => {
  const items = ['Baldosa de piedra', 'Piedra labrada\nRoca\nCobblestone', 'Espada de piedra', 'Piedra\nStone', 'Carbón\nHulla', 'Hacha\nStone axe']
  const names = (typed: string) => search(items, typed, (x) => x).map((x) => x.split('\n')[0])
  assert.deepEqual(names('PIEDRA'), ['Piedra', 'Piedra labrada', 'Baldosa de piedra', 'Espada de piedra'])
  assert.deepEqual(names('stone'), ['Piedra', 'Hacha', 'Piedra labrada'])
  assert.deepEqual(names('carbon'), ['Carbón'])
  assert.equal(search(items, '', (x) => x), items)
})
