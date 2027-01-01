import { useState } from 'react'
import { api } from '../../api/bridge'
import Button from '../../components/atoms/Button'
import { Input, Label, Select } from '../../components/atoms/Field'
import { ChevronDown, ImageIcon, Trash, X } from '../../components/atoms/icons'
import SegmentedControl from '../../components/molecules/SegmentedControl'
import { useApp } from '../../state'
import { idFrom } from '../../utils/modIds'
import { readPicture, toPNG } from '../../utils/picture'
import { compose, docOf, lowRes } from '../../utils/pixels'
import { changePiece, FIXED, freeName, layerPiece, MAX_SIDE, removePiece, type Gui, type GuiLook, type Piece } from '../../utils/gui'
import type { GameItem } from '../../api/types'
import Fold from '../development/Fold'
import { Num } from '../models/BuildPanel'
import { ItemDialog, ItemIcon, itemName, type Art, type ModArt } from '../mods/parts'

/** What the picked piece is and does; without one, the GUI itself. */
export default function PiecePanel({ gui, picked, onPick, onChange, onSize, items, mods, onItems, onError }: {
  gui: Gui; picked: string | null; onPick: (name: string | null) => void; onChange: (g: Gui) => void; onSize: (w: number, h: number) => void
  items: GameItem[] | null; /** The mods this GUI is in. */ mods: ModArt[]; /** Asks for the game's items, for Accepts. */ onItems: () => void; onError: (e: unknown) => void
}) {
  const { t } = useApp()
  const e = t.guis.editor, p = gui.pieces.find((x) => x.name === picked)
  if (!p) return <GuiPanel gui={gui} onPick={onPick} onChange={onChange} onSize={onSize} />
  const set = (patch: Partial<Piece>) => onChange(changePiece(gui, p.name, patch))
  const rename = (text: string) => { const want = idFrom(text) || p.kind, name = want === p.name ? want : freeName(gui, want.slice(0, 28)); if (name !== p.name) { onChange(changePiece(gui, p.name, { name })); onPick(name) } }
  const num = (label: string, value: number, key: keyof Piece, min: number, max: number) => <label className="flex flex-col gap-1 min-w-0 text-xs text-muted">{label}<Num label={label} value={value} min={min} max={max} whole onChange={(n) => { set({ [key]: n }); return true }} /></label>
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2"><h4 className="m-0 text-[15px]!">{e.kinds[p.kind]}</h4><Button variant="ghost" size="sm" square title={e.back} aria-label={e.back} onClick={() => onPick(null)}><X size={12} /></Button></div>
      <p className="m-0 -mt-3 text-xs text-muted">{e.kindsHint[p.kind]}</p>
      <div><Label htmlFor="piece-name">{e.name}</Label><Name key={p.name} value={p.name} onChange={rename} /><p className="m-0 mt-1.5 text-xs text-muted">{e.nameHint}</p></div>
      {p.kind === 'label' && <div><Label htmlFor="piece-text">{e.text}</Label><Input id="piece-text" maxLength={256} value={p.text} onChange={(x) => set({ text: x.target.value })} /><p className="m-0 mt-1.5 text-xs text-muted">{e.numberHint}</p></div>}
      {(p.kind === 'button' || p.kind === 'tooltip') && <div><Label htmlFor="piece-text">{e.text}</Label><Input id="piece-text" maxLength={256} value={p.text} onChange={(x) => set({ text: x.target.value })} /></div>}
      {p.kind === 'label' && <div><Label>{e.align}</Label><SegmentedControl aria-label={e.align} value={p.align!} onChange={(align) => set({ align })} options={(['left', 'center', 'right'] as const).map((v) => ({ value: v, label: e.aligns[v] }))} /></div>}
      {p.kind === 'slots' && <>
        <div className="grid grid-cols-2 gap-2.5">{num(e.cols, p.cols!, 'cols', 1, 14)}{num(e.rows, p.rows!, 'rows', 1, 14)}</div>
        <div><Label htmlFor="piece-role">{e.role}</Label><Select id="piece-role" value={p.role} onChange={(x) => set({ role: x.target.value as Piece['role'] })}>{(['storage', 'input', 'output', 'fuel'] as const).map((r) => <option key={r} value={r}>{e.roles[r]}</option>)}</Select><p className="m-0 mt-1.5 text-xs text-muted">{e.rolesHint[p.role!]}</p></div>
        {(p.role === 'storage' || p.role === 'input') && <Accepts piece={p} items={items} mods={mods} onItems={onItems} onChange={(accepts) => set({ accepts })} />}
      </>}
      {p.kind === 'bar' && <>
        <div><Label>{e.shape}</Label><SegmentedControl aria-label={e.shape} value={p.shape!} onChange={(shape) => set({ shape })} options={(['arrow', 'bar'] as const).map((v) => ({ value: v, label: e.shapes[v] }))} /></div>
        <div><Label htmlFor="piece-dir">{e.dir}</Label><Select id="piece-dir" value={p.dir} onChange={(x) => set({ dir: x.target.value as Piece['dir'] })}>{(['right', 'left', 'up', 'down'] as const).map((r) => <option key={r} value={r}>{e.dirs[r]}</option>)}</Select></div>
        <div>{num(e.max, p.max!, 'max', 1, 30000)}<p className="m-0 mt-1.5 text-xs text-muted">{e.maxHint}</p></div>
      </>}
      {(p.kind === 'label' || p.kind === 'bar') && <label className="flex items-center justify-between text-xs text-muted">{e.color}<input type="color" value={p.color} onChange={(x) => set({ color: x.target.value })} className="well w-12 h-8 p-1 cursor-pointer" /></label>}
      {p.kind === 'image' && <Button size="sm" variant="secondary" block onClick={async () => { try { const f = await api.PickImage(); if (!f.url) return; const d = lowRes(docOf(await readPicture(f.url), ''), MAX_SIDE); set({ image: toPNG({ w: d.w, h: d.h, px: compose(d) }), ...(p.image ? {} : { w: Math.min(d.w, gui.w), h: Math.min(d.h, gui.h) }) }) } catch (x) { onError(x) } }}><ImageIcon size={14} />{e.pickImage}</Button>}
      <div className="grid grid-cols-4 gap-2">{num('X', p.x, 'x', -MAX_SIDE, MAX_SIDE)}{num('Y', p.y, 'y', -MAX_SIDE, MAX_SIDE)}{!FIXED.includes(p.kind) && num(e.w, p.w, 'w', 1, MAX_SIDE)}{!FIXED.includes(p.kind) && num(e.h, p.h, 'h', 1, MAX_SIDE)}</div>
      <div><Label>{e.alignTo}</Label><div className="grid grid-cols-3 gap-2">
        {([['x', 0, e.aligns.left], ['x', (gui.w - p.w) / 2, e.aligns.center], ['x', gui.w - p.w, e.aligns.right], ['y', 0, e.top], ['y', (gui.h - p.h) / 2, e.middle], ['y', gui.h - p.h, e.bottom]] as const).map(([axis, to, label]) => <Button key={axis + label} size="sm" variant="idle" className="px-1! text-xs! min-w-0!" onClick={() => set({ [axis]: to })}>{label}</Button>)}
      </div></div>
      <div className="grid grid-cols-2 gap-2.5">
        <Button size="sm" variant="idle" onClick={() => onChange(layerPiece(gui, p.name, 1))}><span className="flex rotate-180"><ChevronDown /></span>{e.forward}</Button>
        <Button size="sm" variant="idle" onClick={() => onChange(layerPiece(gui, p.name, -1))}><ChevronDown />{e.backward}</Button>
      </div>
      <Button size="sm" variant="danger" block onClick={() => { onChange(removePiece(gui, p.name)); onPick(null) }}><Trash />{e.remove}</Button>
    </div>
  )
}

/** A name, taken when the field is left. */
function Name({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [text, setText] = useState(value)
  return <Input id="piece-name" className="font-mono" maxLength={31} spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} onBlur={() => { onChange(text); setText(value) }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} />
}

/** The only items some slots take. */
function Accepts({ piece, items, mods, onItems, onChange }: { piece: Piece; items: GameItem[] | null; mods: ModArt[]; onItems: () => void; onChange: (a: string[]) => void }) {
  const { t } = useApp()
  const e = t.guis.editor, [picking, setPicking] = useState(false), list = piece.accepts ?? []
  const art: Art = { modId: '', elements: [], models: new Map(), pictures: new Map(), guis: new Map(), items }, from = (item: string) => mods.find((x) => item.startsWith(`${x.art.modId}:`))?.art ?? art
  return (
    <div>
      <Label>{e.accepts}</Label>
      <div className="flex flex-wrap gap-2">
        {list.map((a) => <button key={a} type="button" title={`${itemName(a, from(a))} · ${t.common.delete}`} onClick={() => onChange(list.filter((x) => x !== a))} className="flex items-center justify-center w-9 h-9 well cursor-pointer hover:[--edge:var(--color-error)]"><ItemIcon item={a} art={from(a)} size={24} /></button>)}
        <Button size="sm" variant="idle" onClick={() => { onItems(); setPicking(true) }}>{list.length ? '+' : e.anyItem}</Button>
      </div>
      {picking && <ItemDialog art={art} mods={mods} empty={false} onClose={() => setPicking(false)} onPick={(a) => { setPicking(false); if (!list.includes(a)) onChange([...list, a]) }} />}
    </div>
  )
}

function GuiPanel({ gui, onPick, onChange, onSize }: { gui: Gui; onPick: (name: string) => void; onChange: (g: Gui) => void; onSize: (w: number, h: number) => void }) {
  const { t } = useApp()
  const e = t.guis.editor, look = (patch: Partial<GuiLook>) => onChange({ ...gui, look: { ...gui.look, ...patch } })
  return (
    <div className="flex flex-col gap-4">
      <div><h4 className="m-0 mb-1 text-[15px]!">{e.whole}</h4><p className="m-0 text-xs text-muted">{e.wholeHint}</p></div>
      <div className="grid grid-cols-2 gap-2.5">{([['w', e.w], ['h', e.h]] as const).map(([k, label]) => <label key={k} className="flex flex-col gap-1 text-xs text-muted">{label}<Num label={label} value={gui[k]} min={16} max={MAX_SIDE} whole onChange={(n) => { onSize(k === 'w' ? n : gui.w, k === 'h' ? n : gui.h); return true }} /></label>)}</div>
      <div><Label htmlFor="gui-panel">{e.panel}</Label><Select id="gui-panel" value={gui.look.panel} onChange={(x) => look({ panel: x.target.value as GuiLook['panel'] })}>{(['game', 'dark', 'none'] as const).map((v) => <option key={v} value={v}>{e.panels[v]}</option>)}</Select><p className="m-0 mt-1.5 text-xs text-muted">{e.panelHint}</p></div>
      {gui.slots && <div><Label htmlFor="gui-slots">{t.dev.editor.slots.lookAll}</Label><Select id="gui-slots" value={gui.look.slots} onChange={(x) => look({ slots: x.target.value as GuiLook['slots'] })}>{(['classic', 'dark', 'glass', 'outline', 'hidden'] as const).map((v) => <option key={v} value={v}>{t.dev.editor.slots.looks[v]}</option>)}</Select></div>}
      {gui.pieces.length > 0 && <Fold name="pieces" title={e.pieces}><ul className="m-0 p-0 list-none">{[...gui.pieces].reverse().map((p) => <li key={p.name}><button type="button" onClick={() => onPick(p.name)} className="flex justify-between gap-2 w-full h-8 px-2 text-left text-[13px] bg-transparent hover:bg-idle cursor-pointer"><span className="truncate font-mono">{p.name}</span><span className="flex-none text-xs text-muted">{e.kinds[p.kind]}</span></button></li>)}</ul></Fold>}
    </div>
  )
}
