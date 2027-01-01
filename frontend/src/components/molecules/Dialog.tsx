import { ReactNode, useLayoutEffect, useRef } from 'react'
import Button from '../atoms/Button'
import { WindowBar } from './WindowBar'
import { useApp } from '../../state'

type Props = { title: string; children: ReactNode; actions: ReactNode; onClose: () => void; width?: number }

/** Modal dialog: a native <dialog> (top layer, focus trap, Escape) on a dimmed
 *  backdrop, as a raised sheet; clicking the backdrop closes it, until something was
 *  typed or chosen in it: a click beside a form must not throw it away. What is typed
 *  to look for something (role searchbox) is no loss. */
export default function Dialog({ title, children, actions, onClose, width = 440 }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  /** Something was filled in; where the button of the mouse went down, which is in the dialog when text was selected up to the backdrop. */
  const filled = useRef(false), pressed = useRef<EventTarget | null>(null)
  // Closed before it leaves the page (a layout effect ends then): that is when the browser gives the keyboard back to what opened it.
  useLayoutEffect(() => { const d = ref.current!; d.showModal(); return () => d.close() }, [])
  return (
    // React also tells this one about the Escape and the clicks of a dialog opened from it.
    // Only onClose takes it away: one that has to stay (an update being installed) must not be closed by the browser.
    <dialog ref={ref} onCancel={(e) => { if (e.target === ref.current) { e.preventDefault(); onClose() } }} onMouseDown={(e) => { pressed.current = e.target }} onClick={(e) => { if (e.target === ref.current && pressed.current === ref.current && !filled.current) onClose() }}
      onInput={(e) => { if (e.target instanceof Element && e.target.closest('dialog') === ref.current && e.target.role !== 'searchbox') filled.current = true }}
      // The browser does not let a second Escape in a row be prevented: one that had to stay comes back.
      onClose={() => { const d = ref.current; if (d?.isConnected && !d.open) d.showModal() }}
      // An Enter that closes the dialog from a field would go on to press the button that gets the keyboard back.
      onKeyDown={(e) => { if (e.key === 'Enter' && e.target instanceof HTMLInputElement && e.target.type !== 'color' && !e.target.form) e.preventDefault() }}
      className="glass p-0 m-auto max-w-[calc(100%-2rem)] text-text backdrop:bg-black/55"
      style={{ width }}>
      {/* The padding lives on an inner block so a click on it is not a click on the backdrop. */}
      <div className="flex flex-col gap-5 p-6">
        <div className="text-lg font-semibold tracking-tight leading-[1.2]">{title}</div>
        <div className="text-sm">{children}</div>
        <div className="flex justify-end gap-2">{actions}</div>
      </div>
      <WindowBar />
    </dialog>
  )
}

type ConfirmProps = { title: string; body: string; confirmLabel: string; onConfirm: () => void; onClose: () => void; danger?: boolean; busy?: boolean }

/** Yes/no question; `danger` paints the confirm button red (deletes), `busy`
 *  spins it while the answer is being carried out. */
export function ConfirmDialog({ title, body, confirmLabel, onConfirm, onClose, danger, busy }: ConfirmProps) {
  const { t } = useApp()
  return (
    <Dialog title={title} onClose={onClose} actions={<>
      <Button variant="idle" disabled={busy} onClick={onClose}>{t.common.cancel}</Button>
      <Button variant={danger ? 'danger' : 'primary'} loading={busy} onClick={onConfirm}>{confirmLabel}</Button>
    </>}>
      {body}
    </Dialog>
  )
}
