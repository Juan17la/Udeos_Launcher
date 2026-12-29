import { compose, isFlat, isUntouched, type Doc, type Float, type Image, type Pixels } from './pixels'

/* A texture as it is saved: its PNG, and its layers as JSON beside it. Runs in
 * encode.worker.ts, or on the page where a worker cannot draw. */

export type SavedFloat = Omit<Float, 'src'> & { png: string }
/** png '' is a layer with nothing on it. */
export type Saved = { w: number; h: number; active: number; layers: { id: number; name: string; visible: boolean; opacity: number; png: string; float?: SavedFloat; slots?: true }[] }
export type Encoded = { png: string; layers: string }

const known = new WeakMap<Pixels, Promise<string>>()
/** Base64, kept for as long as the pixels live: most saves change one layer.
 *  shortcut: a canvas stores colours multiplied by their opacity, so a nearly invisible pixel may shift a shade when saved; write the PNG by hand if that ever shows. */
function pngOf(img: Image): Promise<string> {
  let png = known.get(img.px)
  if (!png) known.set(img.px, png = write(img))
  return png
}
async function write({ w, h, px }: Image) {
  const data = new ImageData(px as Uint8ClampedArray<ArrayBuffer>, w, h)
  if (typeof OffscreenCanvas === 'undefined') {
    const c = document.createElement('canvas'); c.width = w; c.height = h
    c.getContext('2d')!.putImageData(data, 0, 0)
    return c.toDataURL('image/png').split(',')[1]
  }
  const c = new OffscreenCanvas(w, h)
  c.getContext('2d')!.putImageData(data, 0, 0)
  const blob = await c.convertToBlob({ type: 'image/png' })
  return new Promise<string>((ok, fail) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = () => fail(r.error); r.readAsDataURL(blob) })
}

export async function encodeDoc(d: Doc): Promise<Encoded> {
  const png = await pngOf({ w: d.w, h: d.h, px: compose(d) })
  if (isFlat(d)) return { png, layers: '' }
  const layers = await Promise.all(d.layers.map(async ({ px, float, ...l }) => {
    const own = { ...l, png: isUntouched(px) ? '' : await pngOf({ w: d.w, h: d.h, px }) }
    if (!float) return own
    const { src, ...rest } = float
    return { ...own, float: { ...rest, png: await pngOf(src) } }
  }))
  return { png, layers: JSON.stringify({ w: d.w, h: d.h, active: d.active, layers } satisfies Saved) }
}
