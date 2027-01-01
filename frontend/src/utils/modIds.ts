/** A name as the game's files take it: small letters, digits and _, starting with a letter. Accents are dropped, not the letters under them. */
export const idFrom = (name: string) => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^[_0-9]+|_+$/g, '').slice(0, 40)
/** An ID no other thing of the mod has: the word itself, or with a number. Without its _ too, since ruby_ore and rubyore are one file on Windows. */
export function freeId(word: string, taken: string[]): string {
  const bare = (id: string) => id.replace(/_/g, ''), has = new Set(taken.map(bare))
  let id = word
  for (let n = 2; has.has(bare(id)); n++) id = `${word.slice(0, 36)}_${n}`
  return id
}
