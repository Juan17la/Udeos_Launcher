import { useEffect, useRef } from 'react'
import type { MadeModel } from '../../api/types'
import { pictureOf } from './work'

/** A model drawn once, for its card. Nothing shows for a damaged one: opening it says so. */
export default function ModelPreview({ model, className = 'well w-full aspect-[4/3]', size = 320 }: { model: MadeModel; className?: string; /** Width in pixels; small ones are square. */ size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let off = false
    const { width, height } = ref.current!
    pictureOf(model, width, height).then((image) => { if (!off) ref.current?.getContext('2d')!.putImageData(image, 0, 0) }).catch(() => {})
    return () => { off = true }
  }, [model])
  return <canvas ref={ref} width={size} height={size >= 160 ? size * 0.75 : size} aria-hidden className={`object-contain ${className}`} />
}
