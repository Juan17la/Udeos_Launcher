import { api, on } from '../api/bridge'
import { signal } from '../hooks/useSignal'
import { isCanceled, messageOf } from '../utils/errors'
import type { ModBuild, ModProgress } from '../api/types'

/* The one build that can run at a time. It lives outside the pages, so it goes on while
 * the player looks at something else; the editor and Activity both show it. */

export type Building = { id: string; name: string; step: ModProgress['step']; percent: number }
export const building = signal<Building | null>(null)
/** How the last build of each mod ended, until the player has seen it. */
export const outcome = signal<{ id: string; build?: ModBuild; error?: string } | null>(null)

/** Builds a mod, to test or to export. null: it was cancelled or failed, and `outcome` says how. */
export async function build(id: string, name: string, how: 'test' | 'export'): Promise<ModBuild | null> {
  if (building.get()) return null
  building.set({ id, name, step: 'compile', percent: -1 }); outcome.set(null)
  const off = on('mod:progress', (p) => { if (p.id === id) building.set({ id, name, step: p.step, percent: p.percent }) })
  try {
    const b = how === 'test' ? await api.TestMod(id) : await api.ExportMod(id)
    if (b.jar) return b
    outcome.set({ id, build: b })
  } catch (e) {
    const error = messageOf(e)
    if (!isCanceled(error)) outcome.set({ id, error })
  } finally { off(); building.set(null) }
  return null
}
export const cancelBuild = () => { const b = building.get(); if (b) api.CancelDownload('mod:' + b.id) }
