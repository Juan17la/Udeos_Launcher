import type { Screen } from '../state'

/* The launcher's two sides. Which one is open follows from the page on stage, so Back
 * crosses from one to the other by itself; only the last page of each is kept. */

export const PAGES = { play: ['dashboard', 'servers', 'skins', 'search'], /** Mods first, then what they are made of; texture packs stand alone. */ develop: ['mods', 'models', 'guis', 'development'] } as const
export type Mode = keyof typeof PAGES
export type Page = (typeof PAGES)[Mode][number]
/** Where a profile was: the mode, and the last page of each. */
export type Place = { mode: Mode; play: Page; develop: Page }

/** The sidebar page a screen belongs to: Addons also covers a project's Details and the advisor,
 *  Servers a server's page, Skins and the pages of Develop their editors; create lights the list it
 *  adds to, an instance's page lights none. */
export function pageOf(screen: Screen): Page | '' {
  switch (screen.name) {
    case 'detail': case 'ai': return 'search'
    case 'server': return 'servers'
    case 'skinEditor': return 'skins'
    case 'packEditor': return 'development'
    case 'modelEditor': return 'models'
    case 'modEditor': return 'mods'
    case 'guiEditor': return 'guis'
    case 'create': return screen.server ? 'servers' : 'dashboard'
    case 'instance': case 'login': return ''
    default: return screen.name
  }
}

export const modeOf = (screen: Screen): Mode => ((PAGES.develop as readonly string[]).includes(pageOf(screen)) ? 'develop' : 'play')

/** The place after showing a screen. */
export function visit(place: Place, screen: Screen): Place {
  const mode = modeOf(screen)
  return { ...place, mode, [mode]: pageOf(screen) || place[mode] }
}

/** A stored place; whatever is missing or not a page of its mode starts over (a new profile: Play, Instances). */
export function parsePlace(raw: string | null): Place {
  let v: Partial<Place> | null = null
  try { v = JSON.parse(raw ?? '') } catch { /* none kept yet */ }
  const page = (mode: Mode): Page => (PAGES[mode] as readonly Page[]).find((p) => p === v?.[mode]) ?? PAGES[mode][0]
  return { mode: v?.mode === 'develop' ? 'develop' : 'play', play: page('play'), develop: page('develop') }
}

const key = (nickname: string) => `udeos.place.${nickname}`
export const readPlace = (nickname: string): Place => { try { return parsePlace(localStorage.getItem(key(nickname))) } catch { return parsePlace(null) } }
export const keepPlace = (nickname: string, place: Place) => { try { localStorage.setItem(key(nickname), JSON.stringify(place)) } catch { /* the place just is not remembered */ } }
export const forgetPlace = (nickname: string) => { try { localStorage.removeItem(key(nickname)) } catch { /* nothing was kept */ } }
