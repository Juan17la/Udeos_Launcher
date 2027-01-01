import assert from 'node:assert/strict'
import { test } from 'node:test'
import { saveAll, saveOnClose } from '../src/utils/unsaved.ts'

test('closing waits for every save, and one that fails does not stop the others', async () => {
  const saved: string[] = []
  const off = saveOnClose(() => { saved.push('left') })
  saveOnClose(() => { throw new Error('the disk is full') })
  saveOnClose(() => new Promise<void>((done) => setTimeout(() => { saved.push('slow'); done() }, 20)))
  off() // its page was left
  await saveAll()
  assert.deepEqual(saved, ['slow'])
})
