/** A name as the game's files take it: small letters, digits and _, starting with a letter. Accents are dropped, not the letters under them. */
export const idFrom = (name: string) => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^[_0-9]+|_+$/g, '').slice(0, 40)
