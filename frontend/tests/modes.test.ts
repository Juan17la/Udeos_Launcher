import { test } from 'node:test'
import assert from 'node:assert/strict'
import { modeOf, parsePlace, visit } from '../src/utils/modes.ts'

const fresh = { mode: 'play', play: 'dashboard', develop: 'mods' }

test('a new profile, and a damaged or foreign place, start in Play on Instances', () => {
  for (const raw of [null, '', '{', 'null', '3', '{"mode":"x","play":"development","develop":"skins"}']) assert.deepEqual(parsePlace(raw), fresh)
})

test('the order of the pages moves nobody who comes back', () => {
  const was = { mode: 'develop', play: 'dashboard', develop: 'development' }
  assert.deepEqual(parsePlace(JSON.stringify(was)), was)
})

test('each mode keeps its own last page', () => {
  let p = visit(parsePlace(null), { name: 'skinEditor' })
  p = visit(p, { name: 'packEditor', id: 'a' })
  assert.deepEqual(p, { mode: 'develop', play: 'skins', develop: 'development' })
  assert.deepEqual(parsePlace(JSON.stringify(p)), p)
})

test('a page outside the sidebar list keeps the last one', () => {
  const p = visit(visit(parsePlace(null), { name: 'servers' }), { name: 'instance', id: 'i' })
  assert.deepEqual(p, { ...fresh, play: 'servers' })
  assert.equal(modeOf({ name: 'instance', id: 'i' }), 'play')
  assert.deepEqual(visit(p, { name: 'modelEditor', id: 'm' }), { mode: 'develop', play: 'servers', develop: 'models' })
  assert.deepEqual(visit(p, { name: 'guiEditor', id: 'g' }), { mode: 'develop', play: 'servers', develop: 'guis' })
})
