import type { GearKind, ModGear } from '../api/types'

/* Minecraft's own tools and armor as numbers, to start from. */

export const TOOLS = ['sword', 'pickaxe', 'axe', 'shovel', 'hoe'] as const
export const ARMOR = ['helmet', 'chestplate', 'leggings', 'boots'] as const
export const isArmor = (what: string): what is (typeof ARMOR)[number] => (ARMOR as readonly string[]).includes(what)
/** level: what it can mine. speed, bonus: a tool's. armor: helmet, chestplate, leggings, boots. */
const MATERIALS = {
  wood: { level: 'wood', wear: 59, speed: 2, bonus: 0, enchant: 15 }, stone: { level: 'stone', wear: 131, speed: 4, bonus: 1, enchant: 5 },
  leather: { times: 5, armor: [1, 3, 2, 1], tough: 0, enchant: 15 }, chainmail: { times: 15, armor: [2, 5, 4, 1], tough: 0, enchant: 12 },
  copper: { level: 'stone', wear: 190, speed: 5, bonus: 1, enchant: 13, times: 11, armor: [2, 4, 3, 1], tough: 0 }, iron: { level: 'iron', wear: 250, speed: 6, bonus: 2, enchant: 14, times: 15, armor: [2, 6, 5, 2], tough: 0 },
  gold: { level: 'wood', wear: 32, speed: 12, bonus: 0, enchant: 22, times: 7, armor: [2, 5, 3, 1], tough: 0 }, diamond: { level: 'diamond', wear: 1561, speed: 8, bonus: 3, enchant: 10, times: 33, armor: [3, 8, 6, 3], tough: 2 },
  netherite: { level: 'netherite', wear: 2031, speed: 9, bonus: 4, enchant: 15, times: 37, armor: [3, 8, 6, 3], tough: 3 },
} as const satisfies Record<string, { enchant: number; level?: string; wear?: number; speed?: number; bonus?: number; times?: number; armor?: readonly number[]; tough?: number }>
export type Material = keyof typeof MATERIALS
const HIT: Record<(typeof TOOLS)[number], [damage: number, attack: number]> = { sword: [4, 1.6], pickaxe: [2, 1.2], axe: [7, 0.9], shovel: [2.5, 1], hoe: [1, 3] }
const WEAR = [11, 16, 15, 13]

/** The materials the game makes this of. */
export const materialsOf = (what: GearKind) => (Object.keys(MATERIALS) as Material[]).filter((m) => (isArmor(what) ? 'armor' in MATERIALS[m] : 'wear' in MATERIALS[m]))
/** An item as good as the game's own of that material. */
export function gearLike(what: GearKind, material: Material, was?: ModGear): { gear: ModGear; durability: number } {
  const m: { enchant: number; level?: string; wear?: number; speed?: number; bonus?: number; times?: number; armor?: readonly number[]; tough?: number } = MATERIALS[material], i = isArmor(what) ? ARMOR.indexOf(what) : -1, hit = isArmor(what) ? [1, 4] : HIT[what]
  const enchant = i < 0 ? m.enchant : { iron: 9, gold: 25, copper: 8 }[material as string] ?? m.enchant
  return {
    durability: i < 0 ? m.wear ?? 250 : WEAR[i] * (m.times ?? 15),
    gear: { what, level: m.level ?? 'wood', speed: m.speed ?? 1, damage: hit[0] + (what === 'hoe' || i >= 0 ? 0 : m.bonus ?? 0), attack: hit[1], protection: i < 0 ? 0 : m.armor?.[i] ?? 0, toughness: m.tough ?? 0, enchant, repair: was?.repair ?? '', worn: was?.worn === 'own' ? 'own' : i < 0 ? '' : material, color: was?.color ?? '' },
  }
}
