import { useState } from 'react'
import type { SlotStyle } from '../../utils/slots'

type Kept = { style: SlotStyle; /** The screens that have it already, or where it was turned down. */ done: string[] }

/** The look the player gave the slots of a pack, to put it on its other screens. */
export function useSlotStyle(pack: string) {
  const key = `udeos.slots.${pack}`
  const [kept, setKept] = useState<Kept>(() => { try { return JSON.parse(localStorage.getItem(key) ?? '') as Kept } catch { return { style: {}, done: [] } } })
  const keep = (style: SlotStyle, path: string) => {
    const next = { style, done: [...new Set([...kept.done, path])] }
    setKept(next); try { localStorage.setItem(key, JSON.stringify(next)) } catch { /* only until the editor closes */ }
  }
  return { ...kept, keep }
}
