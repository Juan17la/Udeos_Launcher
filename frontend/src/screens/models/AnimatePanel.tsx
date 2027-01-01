import { useEffect, useState } from 'react'
import Button from '../../components/atoms/Button'
import { Checkbox, Input, Label, Select } from '../../components/atoms/Field'
import { Plus, Trash } from '../../components/atoms/icons'
import { useSignal, type Signal } from '../../hooks/useSignal'
import { useApp } from '../../state'
import { idFrom } from '../../utils/modIds'
import { addAnimation, animationWord, CHANNELS, KNOWN, MAX_ANIMATIONS, poseOf, removeAnimation, setKey, withAnimation, type Channel } from '../../utils/mob'
import type { Animation, Model, Picked, Vec } from '../../utils/model'
import { Num, Numbers } from './BuildPanel'

/** The mob's animations, the open one's settings, and the picked group's pose at this moment. */
export default function AnimatePanel({ model, animation: a, picked, time, onOpen, onChange }: { model: Model; animation?: Animation; picked: Picked; time: Signal<number>; onOpen: (id: number | null) => void; onChange: (m: Model) => boolean }) {
  const { t } = useApp()
  const m = t.models.editor.animate, all = model.animations ?? [], group = model.groups.find((g) => g.id === picked.group)
  const free = KNOWN.filter((k) => !all.some((x) => x.name === k))
  const add = (name: string) => { let word = name; for (let n = 2; all.some((x) => x.name === word); n++) word = `${name}_${n}`; const made = addAnimation(model, word); if (onChange(made.model)) onOpen(made.id) }
  return (
    <div className="flex flex-col gap-3">
      <div><Label htmlFor="animation">{m.title}</Label>
        {all.length > 0 && <Select id="animation" value={a?.id ?? ''} onChange={(e) => onOpen(Number(e.target.value))}>{all.map((x) => <option key={x.id} value={x.id}>{animationWord(t.mods.mob.states, x.name)}</option>)}</Select>}
        {all.length < MAX_ANIMATIONS && <div className="mt-2.5 flex flex-wrap gap-2">{free.map((k) => <Button key={k} size="sm" variant="idle" title={m.known[k]} onClick={() => add(k)}><Plus />{t.mods.mob.states[k]}</Button>)}<Button size="sm" variant="idle" title={m.otherHint} onClick={() => add('other')}><Plus />{m.other}</Button></div>}
      </div>
      {a ? <>
        <Name key={a.id} value={a.name} taken={all.filter((x) => x.id !== a.id).map((x) => x.name)} onChange={(name) => onChange(withAnimation(model, a.id, { name }))} />
        <div className="flex items-center gap-2 text-xs text-muted">{m.seconds}<span className="w-16 flex"><Num label={m.seconds} value={a.seconds} min={0.05} max={60} onChange={(n) => { const seconds = Math.max(0.05, Math.round(n * 20) / 20); if (time.get() > seconds) time.set(seconds); return onChange(withAnimation(model, a.id, { seconds })) }} /></span><span className="flex-1" />
          <Button size="sm" square variant="danger" title={m.remove} aria-label={m.remove} onClick={() => { const rest = all.filter((x) => x.id !== a.id); if (onChange(removeAnimation(model, a.id))) onOpen(rest[0]?.id ?? null) }}><Trash size={13} /></Button></div>
        <div className="flex flex-col gap-1.5"><Checkbox className="text-[13px]!" label={m.loop} checked={a.loop} onChange={(e) => onChange(withAnimation(model, a.id, { loop: e.target.checked }))} /><Checkbox className="text-[13px]!" label={m.smooth} title={m.smoothHint} checked={a.smooth} onChange={(e) => onChange(withAnimation(model, a.id, { smooth: e.target.checked }))} /></div>
        <div className="pt-3 shadow-[inset_0_2px_0_var(--color-line)]">{group ? <Pose model={model} animation={a} group={group.id} name={group.name} time={time} onChange={onChange} /> : <p className="m-0 text-xs text-muted">{m.pick}</p>}</div>
      </> : <p className="m-0 text-xs text-muted">{m.empty}</p>}
    </div>
  )
}

/** An animation's name: what a mod knows it by. */
function Name({ value, taken, onChange }: { value: string; taken: string[]; onChange: (v: string) => void }) {
  const { t } = useApp()
  const m = t.models.editor.animate, [text, setText] = useState(value)
  useEffect(() => setText(value), [value])
  const take = () => { const v = idFrom(text).slice(0, 31); if (v && v !== value && !taken.includes(v)) onChange(v); else setText(value) }
  return <div><Label htmlFor="animation-name">{m.name}</Label><Input id="animation-name" className="font-mono" title={m.nameHint} maxLength={31} spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} onBlur={take} onKeyDown={(e) => { if (e.key === 'Enter') take() }} /></div>
}

function Pose({ model, animation: a, group, name, time, onChange }: { model: Model; animation: Animation; group: number; name: string; time: Signal<number>; onChange: (m: Model) => boolean }) {
  const { t } = useApp()
  const m = t.models.editor.animate, now = useSignal(time), pose = poseOf(a, group, now)
  const round = (v: Vec) => v.map((n) => Math.round(n * 100) / 100) as Vec, words: Record<Channel, string> = { move: m.move, turn: t.models.editor.turn, size: m.size }
  return <div className="flex flex-col gap-2.5"><h4 className="m-0 text-[14px]! truncate">{name}</h4>
    <Numbers rows={CHANNELS.map((c) => [words[c], round(pose[c]), (v: Vec) => onChange(setKey(model, a.id, group, c, now, c === 'size' ? (v.map((n) => Math.max(0, n)) as Vec) : v))])} />
    <Button size="sm" variant="secondary" title={m.keepHint} onClick={() => onChange(CHANNELS.reduce((x, c) => (c === 'size' && !a.keys[group]?.size ? x : setKey(x, a.id, group, c, now, pose[c])), model))}><Plus />{m.keep}</Button>
    <p className="m-0 text-xs text-muted">{m.poseHint}</p>
  </div>
}
