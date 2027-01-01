/** What saves itself a moment after a change: all of it is saved at once when the launcher closes (CloseDialog). */
const waiting = new Set<() => unknown>()
/** Adds a save that does nothing when there is nothing to save; returns how to take it out. */
export const saveOnClose = (save: () => unknown) => { waiting.add(save); return () => { waiting.delete(save) } }
/** Saves everything still waiting. One that fails does not stop the others. */
export const saveAll = () => Promise.allSettled([...waiting].map(async (save) => save()))
