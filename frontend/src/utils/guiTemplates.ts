import type { Dict } from '../i18n/en'

/* Where everything is on the game's screens, so a first-time artist sees what
 * each part of the picture is for. Numbers are in the game's own pixels
 * (a 256×256 picture); a texture at 2x or 4x scales them. */

export type ZoneName = keyof Dict['dev']['zones']
/** cols×rows cells of w×h, `step` apart (18 for slots). item: what the in-game preview puts in the first cells. */
export type Zone = { name: ZoneName; x: number; y: number; w: number; h: number; cols: number; rows: number; step: number; items?: string[]; /** How much further out than a slot's the frame is: the big one around a result. */ pad?: number }
/** w×h: the part of the picture the game shows as the screen. title: the words the game writes on it, and where. */
export type GuiTemplate = { w: number; h: number; title?: { text: string; x: number; y: number; center?: boolean; light?: boolean }[]; zones: Zone[] }

const slots = (name: ZoneName, x: number, y: number, cols = 1, rows = 1, items?: string[]): Zone => ({ name, x, y, w: 16, h: 16, cols, rows, step: 18, items })
const big = (name: ZoneName, x: number, y: number, items?: string[]): Zone => ({ ...slots(name, x, y, 1, 1, items), pad: 4 })
const area = (name: ZoneName, x: number, y: number, w: number, h: number, rows = 1, step = h): Zone => ({ name, x, y, w, h, cols: 1, rows, step })
/** The player's own slots, on nearly every screen: the inventory at (x, y), the hotbar 58 lower. */
const player = (x = 8, y = 84): Zone[] => [slots('inventory', x, y, 9, 3, ['', 'apple', '', '', 'diamond', '', 'bread']), slots('hotbar', x, y + 58, 9, 1, ['iron_sword', 'iron_pickaxe', '', 'apple'])]
const words = (title: string, x = 8, y = 6, center = false, inv = 72): GuiTemplate['title'] => [{ text: title, x, y, center }, { text: 'Inventory', x: 8, y: inv }]

const furnace = (title: string): GuiTemplate => ({ w: 176, h: 166, title: words(title, 88, 6, true), zones: [slots('input', 56, 17, 1, 1, ['iron_ingot']), slots('fuel', 56, 53, 1, 1, ['coal']), area('flame', 56, 36, 14, 14), area('arrow', 79, 34, 24, 17), big('result', 116, 35, ['iron_ingot']), ...player()] })

const mount = (title: string): GuiTemplate => ({ w: 176, h: 166, title: words(title), zones: [slots('saddle', 8, 18), slots('armor', 8, 36), area('playerView', 26, 18, 52, 52), area('chest', 80, 18, 88, 52), ...player()] })

/** By file name under textures/gui/container/. */
const CONTAINERS: Record<string, GuiTemplate> = {
  crafting_table: { w: 176, h: 166, title: words('Crafting', 29), zones: [slots('craftGrid', 30, 17, 3, 3, ['diamond', 'diamond', 'diamond', '', 'stick', '', '', 'stick']), area('arrow', 90, 35, 22, 15), big('result', 124, 35, ['diamond_pickaxe']), ...player()] },
  furnace: furnace('Furnace'), blast_furnace: furnace('Blast Furnace'), smoker: furnace('Smoker'),
  inventory: { w: 176, h: 166, title: [{ text: 'Crafting', x: 97, y: 8 }], zones: [slots('armor', 8, 8, 1, 4, ['iron_helmet', 'iron_chestplate', 'iron_leggings', 'iron_boots']), area('playerView', 26, 8, 49, 70), slots('offhand', 77, 62), slots('craftGrid', 98, 18, 2, 2), slots('result', 154, 28), ...player()] },
  generic_54: { w: 176, h: 222, title: words('Large Chest', 8, 6, false, 128), zones: [slots('chest', 8, 18, 9, 6, ['gold_ingot', '', 'emerald', '', '', 'apple']), ...player(8, 140)] },
  shulker_box: { w: 176, h: 166, title: words('Shulker Box'), zones: [slots('chest', 8, 18, 9, 3, ['gold_ingot', '', 'emerald']), ...player()] },
  dispenser: { w: 176, h: 166, title: words('Dispenser', 88, 6, true), zones: [slots('chest', 62, 17, 3, 3, ['arrow', '', 'arrow']), ...player()] },
  hopper: { w: 176, h: 133, title: words('Item Hopper', 8, 6, false, 39), zones: [slots('chest', 44, 20, 5, 1, ['redstone']), ...player(8, 51)] },
  brewing_stand: { w: 176, h: 166, title: words('Brewing Stand', 88, 6, true), zones: [slots('fuel', 17, 17, 1, 1, ['blaze_powder']), slots('input', 79, 17, 1, 1, ['nether_wart']), slots('bottles', 56, 51), slots('bottles', 79, 58), slots('bottles', 102, 51), area('arrow', 97, 16, 9, 28), ...player()] },
  enchanting_table: { w: 176, h: 166, title: words('Enchant'), zones: [slots('input', 15, 47, 1, 1, ['iron_sword']), slots('lapis', 35, 47, 1, 1, ['lapis_lazuli']), area('options', 60, 14, 108, 19, 3), ...player()] },
  anvil: { w: 176, h: 166, title: words('Repair & Name', 60), zones: [area('nameField', 59, 20, 110, 16), slots('input', 27, 47, 1, 1, ['iron_sword']), slots('input', 76, 47, 1, 1, ['iron_ingot']), slots('result', 134, 47, 1, 1, ['iron_sword']), ...player()] },
  beacon: { w: 230, h: 219, zones: [area('powers', 13, 16, 100, 86), area('powers', 124, 16, 94, 86), slots('payment', 136, 110, 1, 1, ['emerald']), area('confirm', 164, 107, 22, 22), area('confirm', 190, 107, 22, 22), ...player(36, 137)] },
  villager: { w: 276, h: 166, title: [{ text: 'Trades', x: 52, y: 6, center: true }, { text: 'Inventory', x: 107, y: 72 }], zones: [area('trades', 5, 17, 88, 20, 7), area('scrollbar', 94, 18, 6, 139), slots('input', 136, 37, 1, 1, ['emerald']), slots('input', 162, 37), big('result', 220, 37, ['bread']), ...player(108, 84)] },
  horse: mount('Horse'), nautilus: mount('Nautilus'),
  cartography_table: { w: 176, h: 166, title: words('Cartography Table', 8, 4), zones: [slots('input', 15, 15, 1, 1, ['map']), slots('input', 15, 52, 1, 1, ['paper']), area('mapView', 67, 13, 66, 66), big('result', 145, 39, ['map']), ...player()] },
  loom: { w: 176, h: 166, title: words('Loom', 8, 4), zones: [slots('input', 13, 26), slots('input', 33, 26), slots('input', 23, 45), area('options', 60, 13, 56, 56), area('scrollbar', 119, 13, 12, 56), area('preview', 141, 8, 20, 40), big('result', 143, 57), ...player()] },
  stonecutter: { w: 176, h: 166, title: words('Stonecutter', 8, 5), zones: [slots('input', 20, 33), area('options', 52, 14, 64, 54), area('scrollbar', 119, 15, 12, 54), big('result', 143, 33), ...player()] },
  grindstone: { w: 176, h: 166, title: words('Repair & Disenchant'), zones: [slots('input', 49, 19, 1, 1, ['iron_sword']), slots('input', 49, 40), slots('result', 129, 34, 1, 1, ['iron_sword']), ...player()] },
  smithing: { w: 176, h: 166, title: words('Upgrade Gear', 44, 15), zones: [slots('input', 8, 48), slots('input', 26, 48, 1, 1, ['diamond_sword']), slots('input', 44, 48, 1, 1, ['netherite_ingot']), slots('result', 98, 48, 1, 1, ['netherite_sword']), area('preview', 121, 10, 40, 64), ...player()] },
  crafter: { w: 176, h: 166, title: words('Crafter', 88, 6, true), zones: [slots('craftGrid', 26, 17, 3, 3), slots('result', 134, 35), ...player()] },
}
const creative = (search: boolean): GuiTemplate => ({ w: 195, h: 136, title: [{ text: search ? 'Search Items' : 'Building Blocks', x: 8, y: 6 }], zones: [...(search ? [area('nameField', 80, 4, 90, 12)] : []), slots('chest', 9, 18, 9, 5, ['apple', 'diamond', 'emerald', 'bread']), area('scrollbar', 175, 18, 12, 112), slots('hotbar', 9, 112, 9, 1)] })
const CREATIVE: Record<string, GuiTemplate> = {
  tab_items: creative(false), tab_item_search: creative(true),
  tab_inventory: { w: 195, h: 136, zones: [slots('armor', 54, 6), slots('armor', 54, 33), slots('armor', 108, 6), slots('armor', 108, 33), slots('offhand', 35, 20), area('playerView', 73, 6, 32, 43), slots('inventory', 9, 54, 9, 3), slots('hotbar', 9, 112, 9, 1), slots('trash', 173, 112)] },
}
/** Sheets with many parts, up to 1.20.1; later versions have one file per part. */
const SHEETS: Record<string, GuiTemplate> = {
  widgets: { w: 256, h: 256, zones: [area('hotbar', 0, 0, 182, 22), area('hotbarPick', 0, 22, 24, 24), area('offhand', 24, 22, 60, 24), area('buttonOff', 0, 46, 200, 20), area('button', 0, 66, 200, 20), area('buttonHover', 0, 86, 200, 20)] },
  icons: { w: 256, h: 256, zones: [area('crosshair', 0, 0, 15, 15), area('hearts', 16, 0, 180, 9), area('armorBar', 16, 9, 27, 9), area('air', 16, 18, 18, 9), area('food', 16, 27, 126, 9), area('xpBar', 0, 64, 182, 10), area('jumpBar', 0, 84, 182, 10), area('ping', 0, 176, 10, 48)] },
}

/** What is where on a GUI texture, or null when there is nothing to say (a single button, an icon). */
export function guiTemplate(path: string, version: string): GuiTemplate | null {
  const rel = path.split('/textures/gui/')[1]?.replace(/\.png$/, '')
  if (!rel) return null
  const [dir, file] = rel.includes('/') ? [rel.slice(0, rel.lastIndexOf('/')), rel.slice(rel.lastIndexOf('/') + 1)] : ['', rel]
  if (dir === '') return SHEETS[file] ?? null
  if (dir === 'container/creative_inventory') return CREATIVE[file] ?? null
  if (dir !== 'container') return null
  const minor = version.startsWith('1.') ? Number(version.split('.')[1]) : 99
  if (file === 'smithing' && minor < 20) return { w: 176, h: 166, title: words('Upgrade Gear', 60, 18), zones: [slots('input', 27, 47, 1, 1, ['diamond_sword']), slots('input', 76, 47, 1, 1, ['netherite_ingot']), slots('result', 134, 47, 1, 1, ['netherite_sword']), ...player()] }
  if (file === 'villager' && minor < 14) return { w: 176, h: 166, title: words('Villager', 88, 6, true), zones: [slots('input', 36, 53, 1, 1, ['emerald']), slots('input', 62, 53), big('result', 120, 53, ['bread']), ...player()] }
  if (file === 'inventory' && minor < 9) return { w: 176, h: 166, title: [{ text: 'Crafting', x: 86, y: 16 }], zones: [slots('armor', 8, 8, 1, 4), area('playerView', 26, 8, 52, 70), slots('craftGrid', 88, 26, 2, 2), slots('result', 144, 36), ...player()] }
  return CONTAINERS[file] ?? null
}

export const isSlot = (z: Zone) => z.w === 16 && z.h === 16
/** The top-left corner of each of a part's cells. */
export const cellsOf = (z: Zone): [number, number][] => Array.from({ length: z.rows * z.cols }, (_, i) => [z.x + (i % z.cols) * z.step, z.y + Math.floor(i / z.cols) * z.step])
const cellAt = (z: Zone, x: number, y: number) => cellsOf(z).find(([cx, cy]) => x >= cx && y >= cy && x < cx + z.w && y < cy + z.h)
export const zoneAt = (t: GuiTemplate, x: number, y: number): Zone | null => t.zones.find((z) => cellAt(z, x, y)) ?? null

export type Box = [x: number, y: number, w: number, h: number]
/** Selects boxes of a screen in a texture w×h with `unit` pixels per game pixel. */
export function maskOf(boxes: Box[], w: number, h: number, unit: number, on = new Uint8Array(w * h), value = 1) {
  const at = (n: number, max: number) => Math.max(0, Math.min(max, Math.round(n * unit)))
  for (const [bx, by, bw, bh] of boxes) for (let y = at(by, h); y < at(by + bh, h); y++) on.fill(value, y * w + at(bx, w), y * w + at(bx + bw, w))
  return on
}
/** frame: with the 1-pixel edge the game draws around its slots. */
export const boxesOf = (z: Zone, frame: boolean) => { const e = (z.pad ?? 0) + (frame ? 1 : 0); return cellsOf(z).map(([x, y]): Box => [x - e, y - e, z.w + e * 2, z.h + e * 2]) }
/** All the pixels of a part: every cell with that name, or 'background', which is what is left of the screen around the parts and their edges. */
export function maskOfZone(t: GuiTemplate, name: ZoneName | 'background', w: number, h: number, unit: number, frame: boolean): Uint8Array {
  if (name !== 'background') return maskOf(t.zones.filter((z) => z.name === name).flatMap((z) => boxesOf(z, frame)), w, h, unit)
  return maskOf(t.zones.flatMap((z) => boxesOf(z, true)), w, h, unit, maskOf([[0, 0, t.w, t.h]], w, h, unit), 0)
}
/** The one cell at a point of the screen, or null beside them all. */
export function maskAt(t: GuiTemplate, x: number, y: number, w: number, h: number, unit: number, frame: boolean): Uint8Array | null {
  const z = zoneAt(t, x, y), cell = z && cellAt(z, x, y)
  return cell ? maskOf(boxesOf({ ...z, x: cell[0], y: cell[1], cols: 1, rows: 1 }, frame), w, h, unit) : null
}
