import type { RefObject } from 'react'
import Button from '../../components/atoms/Button'
import { ZoomIn, ZoomOut } from '../../components/atoms/icons'
import { useApp } from '../../state'
import type { CanvasControls } from './PixelCanvas'

/** Nearer, farther and the whole picture, under a canvas. */
export default function ZoomButtons({ canvas }: { canvas: RefObject<CanvasControls | null> }) {
  const { t } = useApp()
  const e = t.dev.editor, z = t.skins.editor
  return (
    <span className="flex gap-2.5">
      <Button size="sm" square variant="idle" title={z.zoomOut} aria-label={z.zoomOut} onClick={() => canvas.current?.zoom(0.8)}><ZoomOut size={14} /></Button>
      <Button size="sm" variant="idle" className="px-2!" title={e.fitView} onClick={() => canvas.current?.fit()}>{e.fitShort}</Button>
      <Button size="sm" square variant="idle" title={z.zoomIn} aria-label={z.zoomIn} onClick={() => canvas.current?.zoom(1.25)}><ZoomIn size={14} /></Button>
    </span>
  )
}
