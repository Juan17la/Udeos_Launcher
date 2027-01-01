/** The game's languages for the launcher's, the one of the player's country first: a cobblestone is "roca" in Spain and "piedra labrada" in America. English is always there. */
export function gameLocales(language = document.documentElement.lang, system = navigator.language): string[] {
  if (language !== 'es') return []
  return system.toLowerCase() === 'es-es' ? ['es_es', 'es_mx'] : ['es_mx', 'es_es']
}

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
/** Whether a name has what somebody typed in it, with or without its accents. */
export const found = (name: string, typed: string) => plain(name).includes(plain(typed))
