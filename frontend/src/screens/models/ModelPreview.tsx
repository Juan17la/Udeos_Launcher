import { useEffect, useRef } from 'react'
import { draw, sceneOf, startCamera } from '../../utils/model3d'
import { elementsOf, OWN, readModel } from '../../utils/model'
import { readPicture } from '../../utils/picture'
import type { MadeModel } from '../../api/types'
import { gamePaths, portrait, readGameTextures } from './work'

/** A model drawn once, for its card. Nothing shows for a damaged one: opening it says so. */
export default function ModelPreview({ model }: { model: MadeModel }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let off = false
    const run = async () => {
      const m = readModel(model.shape), [own, game] = await Promise.all([readPicture(model.png), readGameTextures(gamePaths(m))])
      const c = ref.current
      if (off || !c) return
      const g = c.getContext('2d')!, image = g.createImageData(c.width, c.height), textures = new Map(game.pictures).set(OWN, own)
      const { elements } = elementsOf(m, true)
      draw(image.data, c.width, c.height, { ...sceneOf({ name: '', layers: [], elements }, textures, game.animated), ...portrait(m) }, textures, startCamera(false), false)
      g.putImageData(image, 0, 0)
    }
    run().catch(() => {})
    return () => { off = true }
  }, [model])
  return <canvas ref={ref} width={320} height={240} aria-hidden className="well w-full aspect-[4/3] object-contain" />
}
