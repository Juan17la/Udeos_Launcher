import { useState } from 'react'
import Button from '../../components/atoms/Button'
import { Checkbox, Select } from '../../components/atoms/Field'
import { Brush } from '../../components/atoms/icons'
import { useApp } from '../../state'
import { ARMOR, gearLike, isArmor, materialsOf, TOOLS, type Material } from '../../utils/gear'
import type { GearKind, ModElement, ModGear } from '../../api/types'
import { Amount, Choice, FIELDS, Group, Slot } from './fields'
import { ItemDialog, type Art } from './parts'

/** What makes an item a tool, a weapon or a piece of armor. It starts as good as one of the game's, and every number can be changed. */
export default function GearFields({ element: e, art, onChange, onPaint }: { element: ModElement; art: Art; onChange: (e: ModElement) => void; /** Paint how it looks when worn. */ onPaint: () => void }) {
  const { t } = useApp()
  const m = t.mods, w = m.gear, g = e.gear, set = (patch: Partial<ModGear>) => onChange({ ...e, gear: { ...g, ...patch } }), [picking, setPicking] = useState(false)
  const start = (what: string, material: Material) => onChange(what ? { ...e, ...gearLike(what as GearKind, material, g), stack: 1 } : { ...e, gear: { ...g, what: '' } })
  const armor = isArmor(g.what)
  /** The one it is as good as, while no number was changed. */
  const like = g.what && materialsOf(g.what).find((x) => { const { gear, durability } = gearLike(g.what as GearKind, x, g); return durability === e.durability && (['level', 'speed', 'damage', 'attack', 'protection', 'toughness', 'enchant'] as const).every((k) => gear[k] === g[k]) })
  return (
    <section className="flex flex-col gap-4" aria-label={w.what}>
      <div className={FIELDS}>
        <Choice label={w.what} hint={w.whatHint} words={Object.fromEntries(['', ...TOOLS, ...ARMOR].map((k) => [k, w.kinds[k as keyof typeof w.kinds]]))} value={g.what} onChange={(v) => start(v, 'iron')} />
        {g.what && <Choice label={w.like} hint={w.likeHint} words={{ ...(like ? {} : { '': w.changed }), ...Object.fromEntries(materialsOf(g.what).map((k) => [k, w.materials[k]])) }} value={like || ''} onChange={(v) => { if (v) start(g.what, v as Material) }} />}
      </div>
      {g.what && <div className={FIELDS}>
        {armor ? <>
          <Amount label={w.protection} hint={w.protectionHint} value={g.protection} min={0} max={30} whole onChange={(protection) => set({ protection })} />
          <Amount label={w.toughness} hint={w.toughnessHint} value={g.toughness} min={0} max={20} onChange={(toughness) => set({ toughness })} />
        </> : <>
          <Amount label={w.damage} hint={w.damageHint} value={g.damage} min={0} max={1000} onChange={(damage) => set({ damage })} />
          <Amount label={w.attack} hint={w.attackHint} value={g.attack} min={0.1} max={20} onChange={(attack) => set({ attack })} />
          {g.what !== 'sword' && <><Amount label={w.speed} hint={w.speedHint} value={g.speed} min={0} max={100} onChange={(speed) => set({ speed })} /><Choice label={w.level} hint={w.levelHint} words={w.levels} value={g.level} onChange={(level) => set({ level })} /></>}
        </>}
        <Amount label={w.enchant} hint={w.enchantHint} value={g.enchant} min={1} max={50} whole onChange={(enchant) => set({ enchant })} />
        <Group label={w.repair} hint={w.repairHint}><span className="flex"><Slot item={g.repair} art={art} label={w.repair} onClick={() => setPicking(true)} onClear={() => set({ repair: '' })} /></span></Group>
        {armor && <Group label={w.worn} hint={w.wornHint}><span className="flex flex-col items-start gap-2.5">
          <span className="w-full"><Select aria-label={w.worn} value={g.worn} onChange={(x) => set({ worn: x.target.value })}>{materialsOf('boots').map((k) => <option key={k} value={k}>{w.materials[k]}</option>)}<option value="own">{w.own}</option></Select></span>
          {g.worn === 'own' ? <Button size="sm" variant="secondary" onClick={onPaint}><Brush size={14} />{m.picture.paint}</Button> : <span className="flex items-center gap-3"><Checkbox className="text-[13px]!" label={w.tint} checked={!!g.color} onChange={(x) => set({ color: x.target.checked ? '#c03040' : '' })} />{g.color && <input type="color" aria-label={w.tint} value={g.color} onChange={(x) => set({ color: x.target.value })} className="w-9 h-7 p-0.5 bg-idle edged cursor-pointer" />}</span>}
        </span></Group>}
      </div>}
      {picking && <ItemDialog art={art} empty onClose={() => setPicking(false)} onPick={(repair) => { setPicking(false); set({ repair }) }} />}
    </section>
  )
}
