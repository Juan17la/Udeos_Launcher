import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as v from '../src/utils/events.ts'

const go = readFileSync(new URL('../../internal/modmaker/events.go', import.meta.url), 'utf8')
/** The part of the Go file between a declaration and the end of it. */
const part = (name: string) => { const at = go.indexOf(`var ${name} = `); return go.slice(at, go.indexOf('\n}\n', at)) }

test('the launcher offers what the generator can write', () => {
  for (const [kind, all] of Object.entries(v.EVENTS)) {
    const line = part('happenings').split('\n').find((l) => l.trim().startsWith(`"${kind}":`))!
    const theirs = [...line.matchAll(/"(\w+)":\s*\{(?:(true|false), (true|false))?\}/g)].map((m) => [m[1], m[2] === 'true', m[3] === 'true'])
    assert.deepEqual(theirs, Object.entries(all).map(([k, h]) => [k, !!h.player, !!h.other]), kind)
  }
  for (const [name, table] of [['conditions', v.CONDITIONS], ['actions', v.ACTIONS]] as const) {
    const rows = [...part(name).matchAll(/^\t"(\w+)":\s*\{([\s\S]*?)(?=^\t"|^\n\t"|$(?![\s\S]))/gm)].map((m) => [m[1], m[2]] as const)
    assert.deepEqual(rows.map(([k]) => k).sort(), Object.keys(table).sort())
    for (const [key, row] of rows) {
      const k: v.StepKind = table[key], text = (f: string) => row.match(new RegExp(`\\b${f}: "([^"]*)"`))?.[1].split(' ') ?? [], num = (f: string) => Number(row.match(new RegExp(`\\b${f}: (-?\\d+)`))?.[1] ?? 0)
      assert.deepEqual(k.modes ?? [], text('modes'), `${key} modes`)
      const asked = [...new Set(k.fields.filter((f) => v.KEY[f] && !k.optional?.includes(f)).map((f) => v.KEY[f]))].sort()
      assert.deepEqual(asked, text('needs').sort(), `${key} needs`)
      if (key !== 'wait') { assert.equal(k.hi ?? 0, num('hi'), `${key} hi`); assert.equal(k.lo ?? 0, num('lo'), `${key} lo`) }
      for (const flag of ['player', 'memory', 'gui'] as const) assert.equal(!!k[flag], new RegExp(`\\b${flag}: +true`).test(row), `${key} ${flag}`)
    }
  }
  assert.deepEqual([...v.PLACES], go.match(/places = strings\.Fields\("([^"]*)"\)/)![1].split(' '))
})

test('only what works somewhere is offered there', () => {
  assert.ok(v.fits(v.ACTIONS.give, 'block', 'use')); assert.ok(!v.fits(v.ACTIONS.give, 'block', 'timer')); assert.ok(!v.fits(v.ACTIONS.set, 'item', 'use')); assert.ok(!v.fits(v.ACTIONS.closeGui, 'block', 'use')); assert.ok(v.fits(v.ACTIONS.closeGui, 'gui', 'pressed'))
  const e = { ...v.newEvent('step'), do: [{ ...v.newStep('hurt', v.ACTIONS.hurt), them: true }, v.newStep('sound', v.ACTIONS.sound)] }
  assert.deepEqual(v.moveTo(e, 'block', 'timer').do.map((s) => s.is), ['sound']); assert.equal(v.moveTo(e, 'block', 'use').do[0].them, false)
})

test('what is missing is known before building', () => {
  const e = v.newEvent('use')
  assert.ok(v.incomplete(e, 'block'))
  const give = v.newStep('give', v.ACTIONS.give); assert.deepEqual(v.missing(give, v.ACTIONS.give), ['item'])
  assert.ok(v.incomplete({ ...e, do: [give] }, 'block')); assert.ok(!v.incomplete({ ...e, do: [{ ...give, item: 'minecraft:stick' }] }, 'block'))
  assert.ok(v.incomplete({ ...v.newEvent('pressed'), do: [v.newStep('closeGui', v.ACTIONS.closeGui)] }, 'gui'))
})
