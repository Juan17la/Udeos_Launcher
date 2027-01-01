import type { ModElement, ModOre } from '../api/types'

/** What an ore starts with in each place: about as common as iron, quartz, and that again in the End. */
const ORES: Record<string, Omit<ModOre, 'where'>> = { overworld: { veins: 10, size: 9, low: -24, high: 56 }, nether: { veins: 16, size: 14, low: 10, high: 117 }, end: { veins: 10, size: 9, low: 5, high: 60 } }

/** A block appears in the ground there, or nowhere. The first time it also gets what ores drop like: more with Fortune, itself with Silk Touch. */
export const putInGround = (e: ModElement, where: string): Partial<ModElement> => ({ ore: { ...e.ore, where, ...ORES[where] }, ...(where && !e.ore?.veins && { drop: { ...e.drop, fortune: true, silk: true } }) })
