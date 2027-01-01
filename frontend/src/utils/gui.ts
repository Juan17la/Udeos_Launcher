import { blank, fromHex, freshPixels, isUntouched, settle, words, type Doc, type Image, type Pixels } from './pixels.ts'
import { LOOKS, shades } from './slots.ts'

/* A GUI being made (Develop, GUIs): pieces on a panel, in the game's own pixels.
 * What never moves (panel, paint, images, slots) is drawn here into one picture;
 * words, buttons and bars are the game's to draw (internal/modmaker). */

export const KINDS = ['slots', 'inventory', 'label', 'button', 'image', 'bar', 'textbox', 'switch', 'tooltip'] as const
export type PieceKind = (typeof KINDS)[number]
export type Role = 'storage' | 'input' | 'output' | 'fuel'
/** Only the fields of its kind mean something. name: what a mod finds it by. */
export type Piece = {
  /** Stays when the name changes, so mods can follow it (internal/guis). Saving gives it, and it goes back as it came; a new piece has none. */ id?: string
  name: string; kind: PieceKind; x: number; y: number; w: number; h: number
  cols?: number; rows?: number; role?: Role; accepts?: string[]
  /** {name} in it shows a stored number. */ text?: string; color?: string; align?: 'left' | 'center' | 'right'
  dir?: 'right' | 'left' | 'up' | 'down'; shape?: 'bar' | 'arrow'; max?: number
  /** Base64 PNG. */ image?: string
}
export type GuiLook = { panel: 'game' | 'dark' | 'none'; slots: 'classic' | 'dark' | 'glass' | 'outline' | 'hidden' }
export type Gui = { w: number; h: number; slots: boolean; pieces: Piece[]; look: GuiLook }

export const MAX_SIDE = 256, SLOT = 18
export const NEEDS_SLOTS: PieceKind[] = ['slots', 'inventory']
/** Pieces whose size follows from what they are. */
export const FIXED: PieceKind[] = ['slots', 'inventory']

const SIZES: Record<PieceKind, Partial<Piece>> = {
  slots: { w: SLOT, h: SLOT, cols: 1, rows: 1, role: 'storage' }, inventory: { w: 162, h: 76 }, label: { w: 80, h: 9, text: 'Label', color: '#404040', align: 'left' }, button: { w: 60, h: 20, text: 'Button' },
  image: { w: 32, h: 32 }, bar: { w: 24, h: 16, dir: 'right', shape: 'arrow', max: 100, color: '#ffffff' }, textbox: { w: 90, h: 16 }, switch: { w: 40, h: 20 }, tooltip: { w: 32, h: 32, text: 'Tooltip' },
}

/** A name no other piece has: the word itself, or with a number. */
export function freeName(g: Gui, word: string): string {
  const has = new Set(g.pieces.map((p) => p.name))
  if (!has.has(word)) return word
  for (let n = 2; ; n++) if (!has.has(`${word}_${n}`)) return `${word}_${n}`
}
/** The free place nearest to the middle, or the middle of a full screen. */
function freeSpot(g: Gui, w: number, h: number): { x: number; y: number } {
  const mid = { x: Math.round((g.w - w) / 2), y: Math.round((g.h - h) / 2) }
  let best = mid, near = Infinity
  for (let y = 4; y <= g.h - h - 4; y++) for (let x = 4; x <= g.w - w - 4; x++) {
    const far = Math.hypot(x - mid.x, y - mid.y)
    if (far < near && !g.pieces.some((p) => x < p.x + p.w + 2 && p.x < x + w + 2 && y < p.y + p.h + 2 && p.y < y + h + 2)) { near = far; best = { x, y } }
  }
  return best
}
/** patch may be another piece, to copy it: an ID belongs to one piece, so the copy gets its own when it is saved. */
export function addPiece(g: Gui, kind: PieceKind, { id: _, ...patch }: Partial<Piece> = {}): { gui: Gui; name: string } {
  const size = { ...SIZES[kind], ...patch } as Piece, name = freeName(g, patch.name ?? kind)
  const at = freeSpot(g, size.w, size.h)
  return { name, gui: { ...g, pieces: [...g.pieces, { ...at, ...size, name, kind }] } }
}
/** A piece changed, within what the game takes: a grid's size follows its slots, and nothing leaves the screen. */
export function changePiece(g: Gui, name: string, patch: Partial<Piece>): Gui {
  return { ...g, pieces: g.pieces.map((p) => {
    if (p.name !== name) return p
    const n = { ...p, ...patch }
    if (n.kind === 'slots') { n.cols = clamp(n.cols ?? 1, 1, 14); n.rows = clamp(n.rows ?? 1, 1, 14); n.w = n.cols * SLOT; n.h = n.rows * SLOT }
    n.w = clamp(Math.round(n.w), 1, MAX_SIDE); n.h = clamp(Math.round(n.h), 1, MAX_SIDE)
    n.x = clamp(Math.round(n.x), Math.min(0, g.w - n.w), Math.max(0, g.w - n.w)); n.y = clamp(Math.round(n.y), Math.min(0, g.h - n.h), Math.max(0, g.h - n.h))
    return n
  }) }
}
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n))
export const removePiece = (g: Gui, name: string): Gui => ({ ...g, pieces: g.pieces.filter((p) => p.name !== name) })
/** by 1 brings it nearer, -1 sends it back. Later pieces are over earlier ones. */
export function layerPiece(g: Gui, name: string, by: 1 | -1): Gui {
  const at = g.pieces.findIndex((p) => p.name === name), to = at + by, pieces = [...g.pieces]
  if (at < 0 || to < 0 || to >= pieces.length) return g
  ;[pieces[at], pieces[to]] = [pieces[to], pieces[at]]
  return { ...g, pieces }
}
export const pieceAt = (g: Gui, x: number, y: number): Piece | null => [...g.pieces].reverse().find((p) => x >= p.x && y >= p.y && x < p.x + p.w && y < p.y + p.h) ?? null

/** Where a piece being moved comes to rest: slots on the grid Minecraft's own screens use, and any piece on the edges and
 *  middles of the others and of the screen. Lines it took are returned, to be shown. */
export function snap(g: Gui, p: Piece, x: number, y: number): { x: number; y: number; lines: { x?: number; y?: number }[] } {
  const others = g.pieces.filter((o) => o.name !== p.name), near = 3, lines: { x?: number; y?: number }[] = []
  const axis = (at: number, size: number, whole: number, start: (o: Piece) => number, length: (o: Piece) => number, first: number, line: (n: number) => { x?: number; y?: number }) => {
    let best = at, off = near + 1, mark: number | null = null
    const attempt = (to: number, show: number) => { const d = Math.abs(to - at); if (d < off) { off = d; best = to; mark = show } }
    attempt(Math.round((whole - size) / 2), Math.round(whole / 2))
    for (const o of others) { const a = start(o), b = a + length(o); attempt(a, a); attempt(b, b); attempt(b - size, b); attempt(a - size, a); attempt(Math.round((a + b - size) / 2), Math.round((a + b) / 2)) }
    if (FIXED.includes(p.kind)) attempt(first + Math.round((at - first) / SLOT) * SLOT, first + Math.round((at - first) / SLOT) * SLOT)
    if (mark !== null) lines.push(line(mark))
    return best
  }
  return { x: axis(Math.round(x), p.w, g.w, (o) => o.x, (o) => o.w, 7, (n) => ({ x: n })), y: axis(Math.round(y), p.h, g.h, (o) => o.y, (o) => o.h, 17, (n) => ({ y: n })), lines }
}

/** Every stored number the GUI shows: its bars' and switches' and those in its words. links: the number each of those shows in a mod, when it is not the one of its own name. */
export const numbersIn = (g: Gui, links: Record<string, string> = {}) => [...new Set(g.pieces.flatMap((p) => (p.kind === 'bar' || p.kind === 'switch' ? [links[p.name] || p.name] : p.kind === 'label' ? [...(p.text ?? '').matchAll(/\{([a-z][a-z0-9_]{0,30})\}/g)].map((m) => m[1]) : [])))]

// ── Starting points ──

const bag = (y: number): Partial<Piece>[] => [{ kind: 'label', name: 'bag_title', x: 8, y: y - 11, text: 'Inventory' }, { kind: 'inventory', name: 'inventory', x: 7, y }]
export const TEMPLATES = {
  chest: { w: 176, h: 166, pieces: [{ kind: 'label', name: 'title', x: 8, y: 6, w: 160, text: 'Chest' }, { kind: 'slots', name: 'storage', x: 7, y: 17, cols: 9, rows: 3 }, ...bag(83)] },
  machine: { w: 176, h: 166, pieces: [{ kind: 'label', name: 'title', x: 48, y: 6, align: 'center', text: 'Machine' }, { kind: 'slots', name: 'input', x: 55, y: 16, role: 'input' }, { kind: 'slots', name: 'fuel', x: 55, y: 52, role: 'fuel' }, { kind: 'bar', name: 'progress', x: 79, y: 34 }, { kind: 'slots', name: 'output', x: 115, y: 34, role: 'output' }, ...bag(83)] },
  crafting: { w: 176, h: 166, pieces: [{ kind: 'label', name: 'title', x: 29, y: 6, text: 'Crafting' }, { kind: 'slots', name: 'grid', x: 29, y: 16, cols: 3, rows: 3, role: 'input' }, { kind: 'bar', name: 'progress', x: 90, y: 34 }, { kind: 'slots', name: 'output', x: 123, y: 34, role: 'output' }, ...bag(83)] },
  dialog: { w: 200, h: 110, pieces: [{ kind: 'label', name: 'title', x: 20, y: 12, w: 160, align: 'center', text: 'Hello!' }, { kind: 'label', name: 'words', x: 20, y: 36, w: 160, align: 'center', text: 'What do you want to do?' }, { kind: 'button', name: 'yes', x: 20, y: 74, w: 75, text: 'Yes' }, { kind: 'button', name: 'no', x: 105, y: 74, w: 75, text: 'No' }] },
  blank: { w: 176, h: 166, pieces: [] },
} satisfies Record<string, { w: number; h: number; pieces: Partial<Piece>[] }>
export type Template = keyof typeof TEMPLATES
export const templatesFor = (slots: boolean): Template[] => (slots ? ['chest', 'machine', 'crafting', 'blank'] : ['dialog', 'blank'])

/** A new GUI. title takes the place of the template's own. */
export function fromTemplate(t: Template, slots: boolean, title: string, layer: string, words: Record<string, string> = {}): Doc {
  const { w, h, pieces } = TEMPLATES[t]
  let gui: Gui = { w, h, slots, pieces: [], look: { panel: 'game', slots: 'classic' } }
  for (const p of pieces as Partial<Piece>[]) gui = addPiece(gui, p.kind!, p.name === 'title' && t !== 'dialog' ? { ...p, text: title } : { ...p, ...(words[p.name!] && { text: words[p.name!] }) }).gui
  gui = { ...gui, pieces: gui.pieces.map((p) => changePiece(gui, p.name, {}).pieces.find((q) => q.name === p.name)!) } // sizes of grids
  return { w, h, layers: [{ id: 1, name: layer, visible: true, opacity: 1, px: freshPixels(w, h) }], active: 1, gui }
}

/** The GUI at another size: what is painted stays at the top left, and pieces stay on it. */
export function resizeGui(d: Doc, w: number, h: number): Doc {
  w = clamp(Math.round(w), 16, MAX_SIDE); h = clamp(Math.round(h), 16, MAX_SIDE)
  const base = settle(d), layers = base.layers.map((l) => {
    const px = freshPixels(w, h)
    if (isUntouched(l.px)) return { ...l, px }
    const from = words(l.px), out = blank(w, h), to = words(out)
    for (let y = 0; y < Math.min(h, d.h); y++) to.set(from.subarray(y * d.w, y * d.w + Math.min(w, d.w)), y * w)
    return { ...l, px: out }
  })
  const gui = { ...d.gui!, w, h }
  return { ...base, w, h, layers, gui: gui.pieces.reduce((g, p) => changePiece(g, p.name, {}), gui) }
}

// ── The picture ──

type Color = [number, number, number, number]
const color = (hex: string, a = 1): Color => [...(fromHex(hex) ?? [0, 0, 0]), Math.round(a * 255)] as Color
/** Puts a color over what is there. */
function over(px: Pixels, i: number, [r, g, b, a]: Color) {
  const f = a / 255, back = (px[i + 3] / 255) * (1 - f), all = f + back
  if (!all) return
  px[i] = (r * f + px[i] * back) / all; px[i + 1] = (g * f + px[i + 1] * back) / all; px[i + 2] = (b * f + px[i + 2] * back) / all; px[i + 3] = all * 255
}
function fill(img: Image, x: number, y: number, w: number, h: number, c: Color) {
  for (let j = Math.max(0, y); j < Math.min(img.h, y + h); j++) for (let i = Math.max(0, x); i < Math.min(img.w, x + w); i++) over(img.px, (j * img.w + i) * 4, c)
}
function lay(img: Image, src: Image, x: number, y: number, w = src.w, h = src.h) {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const tx = x + i, ty = y + j
    if (tx < 0 || ty < 0 || tx >= img.w || ty >= img.h) continue
    const s = (Math.floor(((j + 0.5) * src.h) / h) * src.w + Math.floor(((i + 0.5) * src.w) / w)) * 4
    if (src.px[s + 3]) over(img.px, (ty * img.w + tx) * 4, [src.px[s], src.px[s + 1], src.px[s + 2], src.px[s + 3]])
  }
}

function panel(img: Image, kind: GuiLook['panel']) {
  const { w, h } = img
  if (kind === 'none') return
  if (kind === 'dark') { fill(img, 0, 0, w, h, color('#474f52')); fill(img, 1, 1, w - 2, h - 2, color('#1d1d21')); return }
  // Minecraft's: black outline with cut corners, two pixels of light and of shadow.
  const [black, light, dark, face] = [color('#000000'), color('#ffffff'), color('#555555'), color('#c6c6c6')]
  fill(img, 2, 0, w - 4, h, black); fill(img, 0, 2, w, h - 4, black); fill(img, 1, 1, w - 2, h - 2, black)
  fill(img, 2, 1, w - 5, h - 3, light); fill(img, 1, 2, w - 3, h - 5, light)
  fill(img, 3, 3, w - 5, h - 4, dark); fill(img, 4, 3, w - 5, h - 5, dark)
  fill(img, 3, 3, w - 6, h - 6, face)
}
function slot(img: Image, x: number, y: number, look: GuiLook['slots']) {
  const l = LOOKS[look], base = color(l.fill)
  if (l.edge === 'raised') {
    const [dark, light] = shades(l.fill).map((c) => [...c, 255] as Color)
    fill(img, x, y, SLOT, SLOT, base); fill(img, x, y, 17, 1, dark); fill(img, x, y, 1, 17, dark); fill(img, x + 1, y + 17, 17, 1, light); fill(img, x + 17, y + 1, 1, 17, light)
    return
  }
  if (l.edge === 'line') { const c = color(l.line); fill(img, x, y, 18, 1, c); fill(img, x, y + 17, 18, 1, c); fill(img, x, y + 1, 1, 16, c); fill(img, x + 17, y + 1, 1, 16, c) }
  if (l.opacity) fill(img, x + 1, y + 1, 16, 16, color(l.fill, l.opacity))
}
/** The slots' corners, the frame included. The player's own are three rows and, a little lower, the hotbar. */
export const cellsOf = (p: Piece): [number, number][] => (p.kind === 'inventory'
  ? Array.from({ length: 36 }, (_, i) => [p.x + (i % 9) * SLOT, p.y + Math.floor(i / 9) * SLOT + (i >= 27 ? 4 : 0)])
  : Array.from({ length: (p.cols ?? 1) * (p.rows ?? 1) }, (_, i) => [p.x + (i % p.cols!) * SLOT, p.y + Math.floor(i / p.cols!) * SLOT]))

/** Whether a pixel of a w×h box is in an arrow pointing right, as tall as the box. */
function inArrow(x: number, y: number, w: number, h: number) {
  const mid = (h - 1) / 2, head = Math.min(w, Math.ceil(h / 2)), off = Math.abs(y - mid)
  return x >= w - head ? off <= w - 1 - x : off <= Math.max(0.5, h / 8)
}
function bar(img: Image, p: Piece, c: Color, full: boolean) {
  if (p.shape !== 'arrow') { if (!full) { fill(img, p.x, p.y, p.w, p.h, color('#373737')); fill(img, p.x + 1, p.y + 1, p.w - 2, p.h - 2, color('#1d1d21')) } else fill(img, p.x + 1, p.y + 1, p.w - 2, p.h - 2, c); return }
  const across = p.dir === 'right' || p.dir === 'left', back = p.dir === 'left' || p.dir === 'up'
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
    const [a, b, w, h] = across ? [x, y, p.w, p.h] : [y, x, p.h, p.w]
    if (inArrow(back ? w - 1 - a : a, b, w, h)) fill(img, p.x + x, p.y + y, 1, 1, c)
  }
}

/** What the game draws: everything still, and the bars as they are when full. paint is what was painted on the panel; images the pieces' pictures, by name. */
export function render(g: Gui, paint: Image, images: Map<string, Image>): { background: Image; filled: Image } {
  const background = { w: g.w, h: g.h, px: blank(g.w, g.h) }, filled = { w: g.w, h: g.h, px: blank(g.w, g.h) }
  panel(background, g.look.panel); lay(background, paint, 0, 0)
  for (const p of g.pieces) {
    if (p.kind === 'image') { const img = images.get(p.name); if (img) lay(background, img, p.x, p.y, p.w, p.h) }
    else if (p.kind === 'slots' || p.kind === 'inventory') for (const [x, y] of cellsOf(p)) slot(background, x, y, g.look.slots)
    else if (p.kind === 'bar') { bar(background, p, color('#8b8b8b'), false); bar(filled, p, color(p.color ?? '#ffffff'), true) }
  }
  return { background, filled }
}
/** The part of a bar that shows at a value, in the GUI's pixels. The game cuts it the same way (GuiScreen). */
export function barPart(p: Piece, value: number): [x: number, y: number, w: number, h: number] {
  const across = p.dir === 'right' || p.dir === 'left', size = across ? p.w : p.h, part = Math.round((size * clamp(value, 0, p.max ?? 100)) / (p.max ?? 100))
  return across ? [p.x + (p.dir === 'left' ? size - part : 0), p.y, part, p.h] : [p.x, p.y + (p.dir === 'up' ? size - part : 0), p.w, part]
}
