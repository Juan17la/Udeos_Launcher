import type { CustomColors } from '../api/types'

export type Theme = 'light' | 'dark' | 'custom'

/** Where the personalised theme starts (same as the backend's profile.DefaultColors). */
export const DEFAULT_COLORS: CustomColors = { background: '#11202B', panel: '#1A2E3C', primary: '#2DB6A3', secondary: '#3B5A74', third: '#27404F' }

type RGB = [number, number, number]
const rgb = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB
const hex = ([r, g, b]: RGB) => '#' + [r, g, b].map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')
/** `w` of the way from a to b. */
const mix = (a: string, b: string, w: number) => { const x = rgb(a), y = rgb(b); return hex([0, 1, 2].map((i) => x[i] + (y[i] - x[i]) * w) as RGB) }

/** WCAG relative luminance. */
function luminance(h: string) {
  const [r, g, b] = rgb(h).map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
/** WCAG contrast ratio, 1 (none) to 21 (black on white). */
export function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}
const DARK_INK = '#14121A', LIGHT_INK = '#FFFFFF'
/** The text colour that reads on all the given fills (near-black or white, whichever contrasts more). */
export function readableOn(...fills: string[]) {
  const worst = (ink: string) => Math.min(...fills.map((f) => contrast(ink, f)))
  return worst(DARK_INK) >= worst(LIGHT_INK) ? DARK_INK : LIGHT_INK
}
/** A colour moved towards `ink` only as far as it takes to read as text on all the given fills. */
function readable(c: string, ink: string, fills: string[]) {
  for (let w = 0; w < 1; w += 0.05) { const m = mix(c, ink, w); if (Math.min(...fills.map((f) => contrast(m, f))) >= 4.5) return m }
  return ink
}
/** Dark canvas? Decides the decor set and the skin preview lighting. */
export const isDark = (h: string) => luminance(h) < 0.25

/** Every CSS variable a personalised theme sets; the theme blocks in tokens.css set the same names for light and dark. */
export function customVars(c: CustomColors): Record<string, string> {
  const text = readableOn(c.background, c.panel)
  const panel2 = mix(c.panel, text, 0.08), surfaces = [c.background, c.panel, panel2]
  const hover = (f: string) => mix(f, luminance(f) > 0.5 ? '#000000' : '#FFFFFF', 0.12)
  const dark = isDark(c.background)
  const tag = (f: string) => (dark ? mix(f, c.background, 0.45) : mix(f, '#FFFFFF', 0.72))
  const feature = mix(c.primary, dark ? c.background : '#000000', 0.25)
  return {
    '--color-bg': c.background,
    '--color-panel': c.panel,
    '--color-panel-2': panel2,
    '--color-primary': c.primary, '--color-primary-lit': hover(c.primary), '--color-primary-hover': readable(hover(c.primary), text, surfaces), '--color-on-primary': readableOn(c.primary),
    '--color-feature': feature, '--color-on-feature': readableOn(feature),
    '--color-secondary': c.secondary, '--color-secondary-hover': hover(c.secondary), '--color-on-secondary': readableOn(c.secondary),
    '--color-idle': c.third, '--color-idle-hover': hover(c.third), '--color-on-idle': readableOn(c.third),
    // Tags, loader labels and the loading ring follow the palette: tints of third, primary and secondary,
    // light on a dark theme's text, dark on a light one; ink is chosen to read on all three.
    '--color-tag-gray': tag(c.third), '--color-green-soft': tag(c.primary), '--color-gold-soft': tag(c.secondary),
    '--color-ink': readableOn(tag(c.third), tag(c.primary), tag(c.secondary)),
    '--color-gold': mix(c.primary, dark ? '#FFFFFF' : '#000000', 0.35), '--color-gold-deep': c.primary,
    '--color-text': text,
    '--color-muted': readable(mix(text, c.background, 0.45), text, surfaces), // as faint as it can be
    '--color-line': mix(c.panel, text, 0.12),
    '--color-edge': mix(c.panel, text, dark ? 0.2 : 0.28),
    '--color-outline': dark ? mix(c.background, '#000000', 0.5) : mix(c.primary, '#000000', 0.6),
    '--color-well': dark ? mix(c.background, '#000000', 0.25) : mix(c.panel, '#FFFFFF', 0.5),
    '--color-glass': mix(c.panel, text, 0.04),
    '--color-error': dark ? '#E5566B' : '#C4344A', '--color-error-soft': dark ? '#FF8794' : '#A8253A',
    '--decor-opacity': dark ? '0.3' : '0.22',
    '--color-green': dark ? '#5BE38A' : '#15803D',
  }
}

/** The whole custom palette from one accent and a light/dark base: surfaces are faint tints of the accent
 *  over white or black, so nothing else needs picking. The accent is stored as `primary`, the base is read back from the background. */
export function paletteFrom(accent: string, dark: boolean): CustomColors {
  const base = dark ? '#000000' : '#FFFFFF'
  const tint = (w: number) => mix(base, accent, w)
  return dark
    ? { background: tint(0.05), panel: tint(0.1), primary: accent, secondary: tint(0.3), third: tint(0.16) }
    : { background: tint(0.03), panel: tint(0.08), primary: accent, secondary: tint(0.28), third: tint(0.14) }
}

const VARS = Object.keys(customVars(DEFAULT_COLORS))

/** Puts the theme on the page: the data-theme attribute picks the light or dark
 *  block in tokens.css; a personalised theme also sets its derived variables inline. */
export function applyTheme(theme: Theme, colors: CustomColors) {
  const root = document.documentElement
  root.setAttribute('data-theme', theme)
  if (theme !== 'custom') { VARS.forEach((k) => root.style.removeProperty(k)); root.style.removeProperty('color-scheme'); return }
  for (const [k, v] of Object.entries(customVars(colors))) root.style.setProperty(k, v)
  root.style.setProperty('color-scheme', isDark(colors.background) ? 'dark' : 'light')
}
