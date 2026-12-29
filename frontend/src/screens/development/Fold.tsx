import type { ReactNode } from 'react'
import { ChevronRight } from '../../components/atoms/icons'
import { useRemembered } from '../../hooks/useRemembered'

/** A part of the options that folds under its title, and stays how the player left it. `note` shows beside the title, folded or not. */
export default function Fold({ name, title, note, closed, children }: { name: string; title: string; note?: ReactNode; /** Folded until the player opens it. */ closed?: boolean; children: ReactNode }) {
  const [open, setOpen] = useRemembered(`udeos.fold.${name}`, !closed)
  return (
    <details open={open} onToggle={(ev) => setOpen(ev.currentTarget.open)} className="shadow-[inset_0_2px_0_var(--color-line)] pt-1.5">
      <summary className="flex items-center gap-2 h-9 px-1 text-[13px] font-bold cursor-pointer select-none hover:bg-idle [&::-webkit-details-marker]:hidden list-none">
        <span className={`flex text-muted transition-transform ${open ? 'rotate-90' : ''}`}><ChevronRight size={14} /></span>
        <span className="flex-1 min-w-0 truncate">{title}</span><span className="flex items-center text-xs font-normal text-muted">{note}</span>
      </summary>
      {open && <div className="pt-1.5 pb-2">{children}</div>}
    </details>
  )
}
