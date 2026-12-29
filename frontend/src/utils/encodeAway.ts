import { encodeDoc, type Encoded } from './encode'
import type { Job } from './encode.worker'
import { isUntouched, type Doc, type Pixels } from './pixels'
import EncodeWorker from './encode.worker?worker&inline'

let worker: Worker | null | undefined // null: it does not work here
let count = 0, sent = new Set<number>()
const ids = new WeakMap<Pixels, number>()
const waiting = new Map<number, { ok: (e: Encoded) => void; fail: (e: Error) => void }>()

function start(): Worker | null {
  try {
    const w = new EncodeWorker()
    w.onmessage = ({ data }: MessageEvent<{ n: number; done?: Encoded; error?: string }>) => {
      const job = waiting.get(data.n)
      waiting.delete(data.n)
      if (data.done) job?.ok(data.done)
      else job?.fail(new Error(data.error))
    }
    w.onerror = () => { waiting.forEach((j) => j.fail(new Error('the worker stopped'))); waiting.clear() }
    return w
  } catch { return null }
}

/** encodeDoc on another thread, so packing a large picture never holds up the pointer. Pixels it already has are not sent again. */
export async function encodeAway(d: Doc): Promise<Encoded> {
  if (worker === undefined) worker = start()
  if (!worker) return encodeDoc(d)
  const fresh: Job['fresh'] = [], used = new Set<number>()
  const send = (px: Pixels) => {
    let id = ids.get(px)
    if (!id) ids.set(px, id = ++count)
    if (!sent.has(id) && !used.has(id)) fresh.push([id, isUntouched(px) ? null : px])
    used.add(id)
    return id as unknown as Pixels
  }
  const doc = { ...d, layers: d.layers.map((l) => ({ ...l, px: send(l.px), float: l.float && { ...l.float, src: { ...l.float.src, px: send(l.float.src.px) } } })) }
  sent = used
  const n = ++count
  try {
    return await new Promise<Encoded>((ok, fail) => { waiting.set(n, { ok, fail }); worker!.postMessage({ n, doc, fresh } satisfies Job) })
  } catch {
    worker?.terminate(); worker = null
    return encodeDoc(d)
  }
}
