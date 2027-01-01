/** The game's languages for the launcher's, the one of the player's country first: a cobblestone is "roca" in Spain and "piedra labrada" in America. English is always there. */
export function gameLocales(language = document.documentElement.lang, system = navigator.language): string[] {
  if (language !== 'es') return []
  return system.toLowerCase() === 'es-es' ? ['es_es', 'es_mx'] : ['es_mx', 'es_es']
}

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
/** Whether a name has what somebody typed in it, with or without its accents. */
export const found = (name: string, typed: string) => plain(name).includes(plain(typed))
/** What has the typed words in one of its names (a line each): first what is called just that, then the names that start with it, then the rest, each as they came. */
export function search<T>(list: T[], typed: string, names: (x: T) => string): T[] {
  const words = plain(typed), by: T[][] = [[], [], []]
  if (!words) return list
  for (const x of list) {
    const all = plain(names(x)).split('\n')
    by[all.includes(words) ? 0 : all.some((n) => n.startsWith(words)) ? 1 : all.some((n) => n.includes(words)) ? 2 : 3]?.push(x)
  }
  return by.flat()
}
