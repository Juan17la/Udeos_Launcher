import { encodeDoc } from './encode'
import { freshPixels, type Doc, type Pixels } from './pixels'

/** What encodeAway sends: the doc with a number in place of every pixel array, and the arrays not sent before (null: an empty layer). */
export type Job = { n: number; doc: Doc; fresh: [number, Pixels | null][] }

let known = new Map<number, Pixels>()
onmessage = async ({ data: { n, doc, fresh } }: MessageEvent<Job>) => {
  try {
    for (const [id, px] of fresh) known.set(id, px ?? freshPixels(doc.w, doc.h))
    const used = new Map<number, Pixels>()
    const get = (id: unknown) => { const px = known.get(id as number)!; used.set(id as number, px); return px }
    const d = { ...doc, layers: doc.layers.map((l) => ({ ...l, px: get(l.px), float: l.float && { ...l.float, src: { ...l.float.src, px: get(l.float.src.px) } } })) }
    known = used // the page counts on the same: only the last doc's pixels are kept
    postMessage({ n, done: await encodeDoc(d) })
  } catch (e) { postMessage({ n, error: String(e) }) }
}
