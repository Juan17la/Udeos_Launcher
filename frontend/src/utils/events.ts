import type { ModElement, ModElementKind, ModEvent, ModStep } from '../api/types'

/* What can happen to a block, item or GUI, what can be checked, and what can be
 * done about it. internal/modmaker/events.go has the same list and writes the
 * code; tests/events.test.ts keeps the two equal. */

/** player: somebody is there. other: and somebody else, a mob that was hit or whoever stepped on it; for a mob, itself. */
type Happening = { player?: true; other?: true; field?: 'piece' | 'number' | 'seconds' }
export const EVENTS: Record<Exclude<ModElementKind, 'recipe'>, Record<string, Happening>> = {
  block: { use: { player: true }, useItem: { player: true }, attack: { player: true }, step: { player: true, other: true }, placed: { player: true }, broken: { player: true }, redstoneOn: {}, redstoneOff: {}, timer: { field: 'seconds' }, full: { field: 'number' } },
  item: { use: { player: true }, useBlock: { player: true }, useMob: { player: true, other: true }, hit: { player: true, other: true }, eaten: { player: true }, held: { player: true, field: 'seconds' } },
  mob: { use: { player: true, other: true }, hurt: { player: true, other: true }, dies: { player: true, other: true }, appears: { other: true }, attacks: { player: true, other: true } },
  gui: { pressed: { player: true, field: 'piece' }, put: { player: true, field: 'piece' }, taken: { player: true, field: 'piece' }, opened: { player: true }, closed: { player: true }, full: { field: 'number' } },
}

export type Field = 'animation' | 'item' | 'block' | 'mob' | 'effect' | 'sound' | 'particle' | 'text' | 'number' | 'gui' | 'slot' | 'where' | 'mode' | 'n' | 'm' | 'xyz' | 'them'
/** fields: in the order they are asked for. optional: the ones that may stay empty. */
export type StepKind = { fields: Field[]; optional?: Field[]; modes?: string[]; lo?: number; hi?: number; n?: number; player?: true; memory?: true; gui?: true; mob?: true }

export const CONDITIONS: Record<string, StepKind> = {
  holding: { fields: ['item'], player: true }, sneaking: { fields: [], player: true }, chance: { fields: ['n'], lo: 0, hi: 100, n: 50 }, day: { fields: [] }, nextTo: { fields: ['where', 'block'] },
  number: { fields: ['number', 'mode', 'n'], modes: ['less', 'same', 'more'], lo: -30000, hi: 30000, n: 0, memory: true }, slotHas: { fields: ['slot', 'item', 'n'], optional: ['item'], lo: 1, hi: 6400, n: 1, memory: true }, powered: { fields: [], memory: true },
}
export const GROUPS = ['player', 'world', 'show', 'data', 'other'] as const
export const ACTIONS: Record<string, StepKind & { group: (typeof GROUPS)[number] }> = {
  openGui: { group: 'player', fields: ['gui'], player: true }, closeGui: { group: 'player', fields: [], player: true, gui: true }, message: { group: 'player', fields: ['text', 'mode'], modes: ['chat', 'bar'], player: true },
  give: { group: 'player', fields: ['item', 'n'], lo: 1, hi: 640, n: 1, player: true }, take: { group: 'player', fields: ['item', 'n'], lo: 1, hi: 640, n: 1, player: true }, heal: { group: 'player', fields: ['them', 'n'], lo: 1, hi: 1000, n: 4, player: true }, hurt: { group: 'player', fields: ['them', 'n'], lo: 1, hi: 1000, n: 2, player: true },
  effect: { group: 'player', fields: ['them', 'effect', 'n', 'm'], lo: 1, hi: 100000, n: 10, player: true }, teleport: { group: 'player', fields: ['mode', 'xyz'], modes: ['by', 'to'], player: true },
  setBlock: { group: 'world', fields: ['where', 'block'] }, breakBlock: { group: 'world', fields: ['where'] }, summon: { group: 'world', fields: ['mob', 'where'] }, drop: { group: 'world', fields: ['item', 'n'], lo: 1, hi: 640, n: 1 }, explode: { group: 'world', fields: ['n', 'mode'], modes: ['breaks', 'safe'], lo: 1, hi: 20, n: 3 },
  weather: { group: 'world', fields: ['mode'], modes: ['clear', 'rain', 'thunder'] }, time: { group: 'world', fields: ['mode'], modes: ['day', 'noon', 'night', 'midnight'] },
  animate: { group: 'show', fields: ['animation'], mob: true }, stopAnimation: { group: 'show', fields: [], mob: true }, sound: { group: 'show', fields: ['sound'] }, particles: { group: 'show', fields: ['particle', 'n'], lo: 1, hi: 200, n: 20 },
  set: { group: 'data', fields: ['number', 'n'], lo: -30000, hi: 30000, n: 0, memory: true }, add: { group: 'data', fields: ['number', 'n'], lo: -30000, hi: 30000, n: 1, memory: true }, startBar: { group: 'data', fields: ['number', 'n'], lo: 1, hi: 36000, n: 5, memory: true }, stopBar: { group: 'data', fields: ['number'], memory: true },
  slotPut: { group: 'data', fields: ['slot', 'item', 'n'], lo: 1, hi: 640, n: 1, memory: true }, slotTake: { group: 'data', fields: ['slot', 'item', 'n'], optional: ['item'], lo: 1, hi: 6400, n: 1, memory: true },
  command: { group: 'other', fields: ['text'] }, wait: { group: 'other', fields: ['n'], lo: 1, hi: 3600, n: 1 },
}

/** Sounds and particles a beginner is likely to want, out of the game's thousands. Their words are in the dictionary. */
export const SOUNDS = { chestOpen: 'block.chest.open', chestClose: 'block.chest.close', door: 'block.wooden_door.open', anvil: 'block.anvil.use', bell: 'block.bell.use', button: 'block.stone_button.click_on', fire: 'block.fire.ambient', fizz: 'block.fire.extinguish', glass: 'block.glass.break', beacon: 'block.beacon.activate', portal: 'block.portal.trigger', enchant: 'block.enchantment_table.use', levelUp: 'entity.player.levelup', orb: 'entity.experience_orb.pickup', pop: 'entity.item.pickup', explosion: 'entity.generic.explode', thunder: 'entity.lightning_bolt.thunder', firework: 'entity.firework_rocket.launch', teleport: 'entity.enderman.teleport', cat: 'entity.cat.ambient', villager: 'entity.villager.yes', dragon: 'entity.ender_dragon.growl', eat: 'entity.generic.eat', totem: 'item.totem.use' } as const
export const PARTICLES = { happy: 'happy_villager', heart: 'heart', flame: 'flame', smoke: 'large_smoke', cloud: 'cloud', crit: 'crit', magic: 'enchant', portal: 'portal', soul: 'soul_fire_flame', note: 'note', snow: 'snowflake', end: 'end_rod', totem: 'totem_of_undying', water: 'splash', lava: 'lava', cherry: 'cherry_leaves' } as const
export const PLACES = ['here', 'above', 'below', 'front', 'north', 'south', 'east', 'west'] as const

/** Whether a condition or action can be used for this event: nobody is there when a timer runs, and items and mobs remember nothing. */
export function fits(k: StepKind, kind: ModElementKind, on: string): boolean {
  if (kind === 'recipe') return false
  return (!k.player || !!EVENTS[kind][on]?.player) && (!k.memory || (kind !== 'item' && kind !== 'mob')) && (!k.gui || kind === 'gui') && (!k.mob || kind === 'mob')
}
export const newStep = (is: string, k: StepKind): ModStep => ({ is, not: false, them: false, item: '', block: '', id: '', text: '', number: '', gui: '', slot: '', where: k.fields.includes('where') ? 'here' : '', mode: k.modes?.[0] ?? '', animation: '', n: k.n ?? 0, m: 1, x: 0, y: 0, z: 0 })
export const newEvent = (on: string): ModEvent => ({ on, piece: '', number: '', seconds: 5, if: [], do: [] })

/** Where a field's value is kept. */
export const KEY: Partial<Record<Field, keyof ModStep>> = { item: 'item', block: 'block', mob: 'id', effect: 'id', sound: 'id', particle: 'id', text: 'text', number: 'number', gui: 'gui', slot: 'slot', where: 'where', animation: 'animation' }
/** The fields still to be chosen. */
export const missing = (s: ModStep, k: StepKind): Field[] => k.fields.filter((f) => { const key = KEY[f]; return !!key && !k.optional?.includes(f) && !String(s[key]).trim() })
export function incomplete(e: ModEvent, kind: ModElementKind): boolean {
  if (kind === 'recipe') return false
  const f = EVENTS[kind][e.on]?.field
  return !e.do.length || (f === 'piece' && !e.piece) || (f === 'number' && !e.number) || e.if.some((s) => missing(s, CONDITIONS[s.is]).length) || e.do.some((s) => missing(s, ACTIONS[s.is]).length)
}
/** The event for another happening: what does not work there goes. */
export function moveTo(e: ModEvent, kind: ModElementKind, on: string): ModEvent {
  const other = kind !== 'recipe' && EVENTS[kind][on]?.other, keep = (table: Record<string, StepKind>) => (s: ModStep) => fits(table[s.is], kind, on)
  const calm = (s: ModStep): ModStep => (s.them && !other ? { ...s, them: false } : s)
  return { ...e, on, piece: '', if: e.if.filter(keep(CONDITIONS)).map(calm), do: e.do.filter(keep(ACTIONS)).map(calm) }
}
/** Every stored number a mod's events already use, to choose from. */
export const numbersOf = (all: ModElement[]) => [...new Set(all.flatMap((e) => [...Object.values(e.links ?? {}), ...(e.events ?? []).flatMap((v) => [v.number, ...[...v.if, ...v.do].map((s) => s.number)])]).filter(Boolean))].sort()
/** The elements that open this GUI or use its slots. */
export const usersOfGui = (id: string, all: ModElement[]) => all.filter((e) => e.id !== id && (e.events ?? []).some((v) => [...v.if, ...v.do].some((s) => s.gui === id || s.slot.startsWith(id + '/'))))
