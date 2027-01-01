import type { ReactNode } from 'react'
import { Select } from '../../components/atoms/Field'
import { Plus } from '../../components/atoms/icons'
import { Num } from '../models/BuildPanel'
import { Field, ItemIcon, itemName, type Art } from './parts'

/* The pieces the forms of blocks, items, mobs and recipes are made of. */

export const FIELDS = 'grid gap-x-6 gap-y-5 grid-cols-[repeat(auto-fill,minmax(210px,1fr))]'
/** Several controls under one title. A Field is a label, which can only hold one. */
export const Group = ({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) => <div role="group" aria-label={label} className="flex flex-col gap-1.5"><span className="text-xs font-medium text-muted">{label}</span>{children}{hint && <span className="text-xs text-muted">{hint}</span>}</div>
/** A list to choose from, with the words the launcher has for each. */
export function Choice({ label, hint, words, value, onChange }: { label: string; hint?: string; words: Record<string, string>; value: string; onChange: (v: string) => void }) {
  return <Field label={label} hint={hint}><Select value={value} onChange={(e) => onChange(e.target.value)}>{Object.entries(words).map(([v, w]) => <option key={v} value={v}>{w}</option>)}</Select></Field>
}
export function Amount({ label, hint, bare, ...num }: { /** Only the number, inside a Group that says what it is. */ bare?: boolean; label: string; hint?: string; value: number; min: number; max: number; whole?: boolean; onChange: (n: number) => void }) {
  const input = <span className={`flex [&>input]:h-10 [&>input]:px-3.5 [&>input]:text-sm ${bare ? 'flex-1' : ''}`}><Num label={label} {...num} onChange={(n) => { num.onChange(n); return true }} /></span>
  return bare ? input : <Field label={label} hint={hint}>{input}</Field>
}

/** A place for an item, like in the game. The right button empties it. */
export function Slot({ item, art, label, onClick, onClear }: { item: string; art: Art; label: string; onClick: () => void; onClear?: () => void }) {
  const name = item && itemName(item, art)
  return <button type="button" title={name || label} aria-label={name ? `${label}: ${name}` : label} onClick={onClick} onContextMenu={(e) => { if (onClear) { e.preventDefault(); onClear() } }}
    className="flex-none flex items-center justify-center w-14 h-14 well cursor-pointer hover:[--edge:var(--color-primary)]">{item ? <ItemIcon item={item} art={art} size={36} /> : <span aria-hidden className="flex text-muted"><Plus size={16} /></span>}</button>
}
