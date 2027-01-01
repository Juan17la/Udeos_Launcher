import { useState } from 'react'
import Button from '../../components/atoms/Button'
import { Checkbox, Select } from '../../components/atoms/Field'
import { Plus, X } from '../../components/atoms/icons'
import { useApp } from '../../state'
import { fmt } from '../../i18n/format'
import { animationWord, DOES, KNOWN } from '../../utils/mob'
import type { ModElement, ModMob } from '../../api/types'
import Fold from '../development/Fold'
import { Amount, Choice, FIELDS, Group, Slot } from './fields'
import { Field, ItemDialog, type Art } from './parts'

/** What a mob is like: strength, behaviour, animations, what it drops and where it appears. */
export default function MobFields({ element: e, art, onChange }: { element: ModElement; art: Art; onChange: (e: ModElement) => void }) {
  const { t } = useApp()
  const m = t.mods, w = m.mob, mob = e.mob, set = (patch: Partial<ModMob>) => onChange({ ...e, mob: { ...mob, ...patch } })
  const does = mob.does ?? [], drops = mob.drops ?? [], biomes = mob.biomes ?? [], plays = mob.plays ?? {}, animations = art.models.get(e.model)?.baked.mob?.animations.map((a) => a.name) ?? []
  const [picking, setPicking] = useState<number | 'follow' | null>(null)
  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])
  const drop = (i: number, patch: Partial<(typeof drops)[number]>) => set({ drops: drops.map((d, j) => (j === i ? { ...d, ...patch } : d)) })
  return <>
    <div className={FIELDS}>
      <Amount label={w.health} hint={w.healthHint} value={mob.health} min={1} max={1024} onChange={(health) => set({ health })} />
      <Amount label={w.damage} hint={w.damageHint} value={mob.damage} min={0} max={1000} onChange={(damage) => set({ damage })} />
      <Amount label={w.speed} hint={w.speedHint} value={mob.speed} min={0} max={2} onChange={(speed) => set({ speed })} />
      <Choice label={w.moves} hint={w.movesHint} words={w.ways} value={mob.moves} onChange={(v) => set({ moves: v as ModMob['moves'] })} />
      <Choice label={w.voice} hint={w.voiceHint} words={w.voices} value={mob.voice} onChange={(voice) => set({ voice })} />
      <Choice label={w.egg} hint={w.eggHint} words={{ own: m.tabs.own, spawn_eggs: m.tabs.spawn_eggs, '': m.tabs[''] }} value={e.tab} onChange={(tab) => onChange({ ...e, tab })} />
    </div>
    <section className="flex flex-col gap-3" aria-label={w.does}>
      <h4 className="m-0 text-[15px]!">{w.does}</h4>
      <div className={FIELDS}>{DOES.map((d) => <div key={d}><Checkbox label={w.doing[d]} checked={does.includes(d)} onChange={() => set({ does: toggle(does, d) })} /><p className="m-0 mt-1 pl-9 text-xs text-muted">{w.doingHint[d]}</p>{d === 'follow' && does.includes(d) && <span className="flex mt-2 pl-9"><Slot item={mob.follow} art={art} label={w.followItem} onClick={() => setPicking('follow')} /></span>}</div>)}</div>
    </section>
    {animations.length > 0 && <section className="flex flex-col gap-3" aria-label={w.plays}>
      <div><h4 className="m-0 text-[15px]!">{w.plays}</h4><p className="m-0 mt-1 text-xs text-muted">{w.playsHint}</p></div>
      <div className={FIELDS}>{KNOWN.map((s) => <Field key={s} label={w.states[s]}><Select value={plays[s] ?? ''} onChange={(x) => { const { [s]: _, ...rest } = plays; set({ plays: x.target.value ? { ...rest, [s]: x.target.value } : rest }) }}>
        <option value="">{animations.includes(s) ? w.states[s] : w.nothing}</option>{animations.filter((a) => a !== s).map((a) => <option key={a} value={a}>{animationWord(w.states, a)}</option>)}{animations.includes(s) && <option value="-">{w.nothing}</option>}
        {plays[s] && plays[s] !== '-' && !animations.includes(plays[s]) && <option value={plays[s]}>{plays[s]}</option>}
      </Select></Field>)}</div>
    </section>}
    <section className="flex flex-col gap-3" aria-label={w.drops}>
      <div className="flex items-center gap-3"><h4 className="m-0 flex-1 text-[15px]!">{w.drops}</h4>{drops.length < 20 && <Button size="sm" variant="secondary" onClick={() => { set({ drops: [...drops, { item: '', min: 1, max: 1, chance: 100 }] }); setPicking(drops.length) }}><Plus />{w.addDrop}</Button>}</div>
      {!drops.length && <p className="m-0 text-xs text-muted">{w.noDrops}</p>}
      {drops.map((d, i) => <div key={i} className="flex items-end gap-3">
        <Slot item={d.item} art={art} label={m.drops.item} onClick={() => setPicking(i)} />
        <span className="w-20"><Amount label={m.fields.min} value={d.min} min={0} max={64} whole onChange={(min) => drop(i, { min, max: Math.max(1, min, d.max) })} /></span>
        <span className="w-20"><Amount label={m.fields.max} value={d.max} min={1} max={64} whole onChange={(max) => drop(i, { max, min: Math.min(max, d.min) })} /></span>
        <span className="w-24"><Amount label={w.chance} value={d.chance} min={0} max={100} onChange={(chance) => drop(i, { chance })} /></span>
        <Button size="sm" square variant="ghost" className="mb-1" title={t.common.delete} aria-label={t.common.delete} onClick={() => set({ drops: drops.filter((_, j) => j !== i) })}><X size={12} /></Button>
      </div>)}
    </section>
    <Fold name="mobPlaces" title={w.places} note={biomes.length ? fmt(w.placesCount, { n: biomes.length }) : w.onlyEgg}>
      <div className="flex flex-col gap-4 pt-1">
        <p className="m-0 text-xs text-muted">{w.placesHint}</p>
        <div className="grid gap-2 grid-cols-[repeat(auto-fill,minmax(150px,1fr))]">{Object.entries(w.biomes).map(([b, name]) => <Checkbox key={b} className="text-[13px]!" label={name} checked={biomes.includes(b)} onChange={() => set({ biomes: toggle(biomes, b) })} />)}</div>
        {biomes.length > 0 && <div className={FIELDS}>
          <Amount label={w.often} hint={w.oftenHint} value={mob.often} min={1} max={200} whole onChange={(often) => set({ often })} />
          <Group label={w.group} hint={w.groupHint}><span className="flex items-center gap-2.5 text-[13px] text-muted"><Amount bare label={m.fields.min} value={mob.min} min={1} max={16} whole onChange={(min) => set({ min, max: Math.max(min, mob.max) })} />{m.fields.max}<Amount bare label={m.fields.max} value={mob.max} min={1} max={16} whole onChange={(max) => set({ max, min: Math.min(max, mob.min) })} /></span></Group>
          {mob.moves !== 'swim' && <Choice label={w.light} hint={w.lightHint} words={w.lights} value={mob.light} onChange={(v) => set({ light: v as ModMob['light'] })} />}
        </div>}
      </div>
    </Fold>
    <Fold name="modMore" closed title={m.fields.more}>
      <div className={FIELDS}>
        <Amount label={w.armor} hint={w.armorHint} value={mob.armor} min={0} max={30} onChange={(armor) => set({ armor })} />
        <Amount label={w.width} hint={w.sizeHint} value={mob.width} min={0} max={16} onChange={(width) => set({ width })} />
        <Amount label={w.height} hint={w.sizeHint} value={mob.height} min={0} max={16} onChange={(height) => set({ height })} />
      </div>
    </Fold>
    {picking !== null && <ItemDialog art={art} empty={false} onClose={() => setPicking(null)} onPick={(item) => { if (picking === 'follow') set({ follow: item }); else drop(picking, { item }); setPicking(null) }} />}
  </>
}
