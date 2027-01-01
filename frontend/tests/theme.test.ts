import { test } from 'node:test'
import assert from 'node:assert/strict'
import { contrast, customVars, DEFAULT_COLORS, paletteFrom, readableOn } from '../src/utils/theme.ts'

test('in a custom theme links, icons, the focus ring and faint text read on every surface', () => {
  const accents = ['#1b2a6b', '#000000', '#ffffff', '#ffe600', '#c00000', '#2db6a3', '#336ceb', '#808080']
  for (const c of [DEFAULT_COLORS, ...accents.flatMap((a) => [paletteFrom(a, true), paletteFrom(a, false)])]) {
    const v = customVars(c)
    for (const ink of ['--color-primary-hover', '--color-muted', '--color-text']) for (const on of ['--color-bg', '--color-panel', '--color-panel-2']) assert.ok(contrast(v[ink], v[on]) >= 4.5, `${c.primary}: ${ink} ${v[ink]} on ${on} ${v[on]} is ${contrast(v[ink], v[on]).toFixed(2)}`)
    // The main button keeps its own colour when it is pointed at, so its words still read.
    assert.ok(contrast(v['--color-on-primary'], v['--color-primary-lit']) >= 3, `${c.primary}: words on the button`)
    assert.equal(v['--color-on-primary'], readableOn(c.primary))
  }
  // An accent that reads already stays as it is.
  const blue = customVars(paletteFrom('#4e86f8', true)); assert.equal(blue['--color-primary-hover'], blue['--color-primary-lit'])
})
