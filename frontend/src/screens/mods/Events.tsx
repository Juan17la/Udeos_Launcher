import { Fragment, useEffect, useState, type ReactNode } from 'react'
import { gameLocales } from '../../utils/words'
import { api } from '../../api/bridge'
import Button from '../../components/atoms/Button'
import { Checkbox, Input, Select } from '../../components/atoms/Field'
import { ChevronDown, Code, Pencil, Plus, Trash, X } from '../../components/atoms/icons'
import StatusMessage from '../../components/molecules/StatusMessage'
import { useApp } from '../../state'
import { fmt } from '../../i18n/format'
import { ACTIONS, CONDITIONS, EVENTS, fits, GROUPS, incomplete, KEY, missing, moveTo, newEvent, newStep, numbersOf, PARTICLES, PLACES, SOUNDS, type Field, type StepKind } from '../../utils/events'
import { numbersIn } from '../../utils/gui'
import { animationWord } from '../../utils/mob'
import { idFrom } from '../../utils/modIds'
import { intoFocus, intoView } from '../../utils/scroll'
import type { GameNames, MadeGui, ModElement, ModEvent, ModSpot, ModStep } from '../../api/types'
import { Num } from '../models/BuildPanel'
import { designOf } from '../guis/work'
import { fileName } from './Code'
import { ItemDialog, ItemIcon, itemName, nameOf, type Art } from './parts'

const names = new Map<string, Promise<GameNames>>()
function gameNames(): Promise<GameNames> {
  const locales = gameLocales(), key = locales.join()
  if (!names.has(key)) names.set(key, api.GameNames(locales).catch((e) => { names.delete(key); throw e }))
  return names.get(key)!
}

export type EventTools = { /** The GUIs of the library, to open one that is not in the mod yet. */ library: MadeGui[]; /** Puts it in the mod and returns its element. */ onAddGui: (id: string, name: string) => Promise<string | null>; /** Makes a new one for this event. */ onNewGui: (then: (element: string) => void) => void; /** Stored numbers in use, to choose from. */ numbers: string[]; /** The events this element handles in code. */ code: ModSpot[]; /** Puts an event's method in the creator's class and opens it. */ onWrite: (on: string) => void; onOpenCode: (at: ModSpot) => void }

/** What just opened, in view and with the keyboard in it. */
const opened = (el: HTMLElement | null) => { intoView(el); intoFocus(el) }

/** When something happens, if all that holds, do these: one sentence per event, that opens into its parts. off: it is not interactable, so only what is in code happens. */
export default function Events({ element: e, art, tools, off, onChange }: { off?: boolean; element: ModElement; art: Art; tools: EventTools; onChange: (events: ModEvent[]) => void }) {
  const { t } = useApp()
  const m = t.mods.events, kind = e.kind as keyof typeof EVENTS, list = off ? [] : e.events ?? []
  const [open, setOpen] = useState<number | null>(null)
  /** Where the keyboard goes when what had it is gone: the event just closed or brought back, or the button that adds one. */
  const [back, setBack] = useState<number | 'add' | null>(null)
  /** The event just deleted, and its place, while it can still come back. */
  const [gone, setGone] = useState<{ event: ModEvent; at: number } | null>(null)
  useEffect(() => { if (!gone) return; const timer = setTimeout(() => { if (document.activeElement?.closest('[data-gone]')) setBack('add'); setGone(null) }, 5000); return () => clearTimeout(timer) }, [gone])
  const custom = (on: string) => tools.code.find((s) => s.on === on)
  const put = (i: number, ev: ModEvent) => onChange(list.map((x, j) => (j === i ? ev : x)))
  const add = () => { onChange([...list, newEvent(kind === 'gui' ? 'pressed' : 'use')]); setOpen(list.length); setBack(null) }
  /** quiet: nothing was chosen in it, so nothing is lost. */
  const remove = (at: number, quiet?: boolean) => { if (!quiet) setGone({ event: list[at], at }); onChange(list.filter((_, j) => j !== at)); setOpen(null); setBack(quiet ? 'add' : null) }
  const undo = ({ event, at }: { event: ModEvent; at: number }) => { onChange([...list.slice(0, at), event, ...list.slice(at)]); setGone(null); setBack(at); if (open !== null && open >= at) setOpen(open + 1) }
  const only = tools.code.filter((s) => !list.some((ev) => ev.on === s.on)) // in code, and nothing chosen here
  if (off && !only.length) return null
  const rows = list.map((ev, i) => (open === i
    ? <Editor key={i} event={ev} kind={kind} element={e} art={art} tools={tools} onChange={(x) => put(i, x)} onDone={() => { setOpen(null); setBack(i) }} onDelete={(quiet) => remove(i, quiet)} />
    : <div key={i} ref={back === i ? intoFocus : undefined} className={`flex items-center gap-3 pl-4 pr-3 py-2 bg-panel-2 edged ${incomplete(ev, kind) ? '[--edge:var(--color-error)]' : ''}`}>
        <div className="flex-1 min-w-0 flex gap-3 text-[13.5px] leading-[1.9]"><span className="flex-none font-mono text-muted">{i + 1}</span><div className="flex-1 min-w-0">{custom(ev.on) && <><Custom at={custom(ev.on)!} kind={kind} /><span className="block text-xs text-muted">{custom(ev.on)!.super ? m.codeAlso : m.codeInstead}</span></>}<Sentence event={ev} kind={kind} art={art} />{incomplete(ev, kind) && <span className="block text-xs text-error-soft">{m.incomplete}</span>}</div></div>
        {custom(ev.on) && <Button size="sm" variant="idle" onClick={() => tools.onOpenCode(custom(ev.on)!)}><Code size={14} />{t.mods.code.open}</Button>}
        <Button size="sm" square variant="idle" title={m.edit} aria-label={m.edit} onClick={() => { setOpen(i); setBack(null) }}><Pencil size={13} /></Button>
      </div>))
  if (gone && !off) rows.splice(gone.at, 0, <div key="gone" data-gone ref={opened}><StatusMessage headline={<span className="flex items-center justify-between gap-3">{fmt(t.instance.removed, { name: `"${(m.names[kind] as Record<string, string>)[gone.event.on]}"` })}
    <Button variant="secondary" size="sm" onClick={() => undo(gone)}>{t.instance.undo}</Button></span>} /></div>)
  return (
    <section className="flex flex-col gap-3" aria-label={m.title}>
      {!off && <div className="flex items-center gap-3"><h4 className="m-0 flex-1 text-[15px]!">{m.title}</h4><span ref={back === 'add' ? intoFocus : undefined} className="flex"><Button size="sm" variant="secondary" onClick={add}><Plus />{m.add}</Button></span></div>}
      {!off && !list.length && !only.length && <p className="m-0 text-xs text-muted">{m.empty}</p>}
      {rows}
      {only.map((s) => <div key={s.on} className="flex items-center gap-3 pl-4 pr-3 py-2 bg-panel-2 edged">
        <div className="flex-1 min-w-0 text-[13.5px] leading-[1.9]"><Custom at={s} kind={kind} /><span className="block text-xs text-muted">{m.codeOnly}</span></div>
        <Button size="sm" variant="idle" onClick={() => tools.onOpenCode(s)}><Code size={14} />{t.mods.code.open}</Button>
      </div>)}
    </section>
  )
}

/** An event that the creator's own code handles, and where. */
function Custom({ at, kind }: { at: ModSpot; kind: keyof typeof EVENTS }) {
  const { t } = useApp()
  return <>{(t.mods.events.names[kind] as Record<string, string>)[at.on]} <span className="tag bg-tag-gray mx-1">{t.mods.code.custom}</span> <code className="text-xs" title={at.file}>{fileName(at.file)}:{at.line}</code></>
}

/** What the box beside it is for. */
const Said = ({ children }: { children: ReactNode }) => <span className="text-[13px] text-muted">{children}</span>

/** A template with {things} in it, each thing in a box. */
function Words({ text, values }: { text: string; values: Record<string, ReactNode> }) {
  return <>{text.split(/(\{\w+\})/).map((part, i) => { const v = /^\{\w+\}$/.test(part) ? values[part.slice(1, -1)] : undefined; return v === undefined ? part : <b key={i} className="inline-flex items-center gap-1.5 px-1.5 mx-0.5 bg-well edged leading-[1.6]">{v}</b> })}</>
}

function useWords(art: Art, kind?: string) {
  const { t } = useApp()
  const m = t.mods.events, blank = <span className="text-error-soft">{m.choose}</span>
  const [game, setGame] = useState<GameNames | null>(null)
  useEffect(() => { let off = false; gameNames().then((n) => { if (!off) setGame(n) }).catch(() => {}); return () => { off = true } }, [])
  const mob = (id: string) => { const own = art.elements.find((x) => x.kind === 'mob' && id === `${art.modId}:${x.id}`); return own ? nameOf(own) : game?.mobs.find((x) => x.id === id)?.name ?? id }
  const byID = (table: Record<string, string>, id: string, words: Record<string, string>) => { const k = Object.keys(table).find((x) => `minecraft:${table[x]}` === id); return k ? words[k] : id }
  const item = (id: string) => (id ? <><ItemIcon item={id} art={art} size={16} /><span className="self-baseline">{itemName(id, art)}</span></> : null)
  const gui = (id: string) => { const g = art.elements.find((x) => x.id === id); return g ? nameOf(g) : id }
  const slot = (v: string) => { const [g, p] = v.split('/'); return v ? `${gui(g)} · ${p}` : null }
  return { game, values: (s: ModStep): Record<string, ReactNode> => ({
    item: item(s.item) ?? (s.is === 'slotHas' || s.is === 'slotTake' ? m.anything : blank), block: item(s.block) ?? blank, text: s.text ? `"${s.text}"` : blank, number: s.number || blank, gui: s.gui ? gui(s.gui) : blank, slot: slot(s.slot) ?? blank,
    where: m.places[s.where as keyof typeof m.places] ?? blank, mode: m.modes[s.mode as keyof typeof m.modes] ?? s.mode, n: s.n, m: s.m, x: s.x, y: s.y, z: s.z, them: s.them ? (kind === 'mob' ? m.itself : m.them) : m.player, animation: s.animation ? animationWord(t.mods.mob.states, s.animation) : blank,
    mob: s.id ? mob(s.id) : blank, effect: s.id ? game?.effects.find((x) => x.id === s.id)?.name ?? s.id : blank,
    sound: s.id ? byID(SOUNDS, s.id, m.sounds) : blank, particle: s.id ? byID(PARTICLES, s.id, m.particles) : blank,
  }) }
}

function Sentence({ event: ev, kind, art }: { event: ModEvent; kind: keyof typeof EVENTS; art: Art }) {
  const { t } = useApp()
  const m = t.mods.events, { values } = useWords(art, kind), blank = <span className="text-error-soft">{m.choose}</span>
  const on = (m.on[kind] as Record<string, string>)[ev.on]
  return <>
    <Words text={on} values={{ piece: ev.piece || blank, number: ev.number || blank, n: ev.seconds }} />
    {ev.if.map((s, i) => <span key={i}>{i ? ` ${m.and} ` : `, ${m.if} `}{s.not && `${m.not} `}<Words text={(m.conditions as Record<string, string>)[s.is]} values={values(s)} /></span>)}
    {': '}
    {ev.do.length ? ev.do.map((s, i) => <span key={i}>{i > 0 && `, ${m.then} `}<Words text={(m.actions as Record<string, string>)[s.is]} values={values(s)} /></span>) : blank}
  </>
}

function Editor({ event: ev, kind, element, art, tools, onChange, onDone, onDelete }: { event: ModEvent; kind: keyof typeof EVENTS; element: ModElement; art: Art; tools: EventTools; onChange: (e: ModEvent) => void; onDone: () => void; onDelete: (quiet?: boolean) => void }) {
  const { t } = useApp()
  const m = t.mods.events, field = EVENTS[kind][ev.on]?.field, other = !!EVENTS[kind][ev.on]?.other
  const own = kind === 'gui' ? art.guis.get(element.gui) : undefined
  const pieces = own?.pieces.filter((p) => (ev.on === 'pressed' ? p.kind === 'button' || p.kind === 'switch' : p.kind === 'slots')) ?? []
  const row = (label: string, children: ReactNode, end?: ReactNode) => <div className="flex items-start gap-3"><span className="flex-none w-16 pt-2.5 text-[13px] text-muted">{label}</span><div className="flex-1 min-w-0 flex flex-wrap items-center gap-2.5">{children}</div>{end}</div>
  const steps = (key: 'if' | 'do', table: Record<string, StepKind>) => {
    const list = ev[key], words = (key === 'if' ? m.conditionNames : m.actionNames) as Record<string, string>, set = (s: ModStep[]) => onChange({ ...ev, [key]: s })
    const usable = Object.keys(table).filter((k) => fits(table[k], kind, ev.on))
    return list.map((s, i) => (
      <div key={i}>{row(key === 'if' ? (i ? m.andWord : m.ifWord) : i ? m.thenWord : m.doWord, <>
        <span className="max-w-full"><Select aria-label={key === 'if' ? m.condition : m.action} value={s.is} onChange={(x) => set(list.map((o, j) => (j === i ? newStep(x.target.value, table[x.target.value]) : o)))}>
          {key === 'if' ? usable.map((k) => <option key={k} value={k}>{words[k]}</option>) : GROUPS.map((g) => { const in_ = usable.filter((k) => ACTIONS[k].group === g); return in_.length > 0 && <optgroup key={g} label={m.groups[g]}>{in_.map((k) => <option key={k} value={k}>{words[k]}</option>)}</optgroup> })}
        </Select></span>
        {key === 'if' && <Checkbox className="text-[13px]! gap-1.5!" label={m.notWord} checked={s.not} onChange={(x) => set(list.map((o, j) => (j === i ? { ...o, not: x.target.checked } : o)))} />}
        <Fields step={s} kind={table[s.is]} other={other} element={element} art={art} tools={tools} onChange={(n) => set(list.map((o, j) => (j === i ? n : o)))} />
      </>, <span className="flex-none flex gap-1 pt-1">
        {key === 'do' && i > 0 && <Button size="sm" square variant="ghost" title={m.earlier} aria-label={m.earlier} onClick={() => { const n = [...list]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; set(n) }}><span className="flex rotate-180"><ChevronDown size={13} /></span></Button>}
        <Button size="sm" square variant="ghost" title={t.common.delete} aria-label={t.common.delete} onClick={() => set(list.filter((_, j) => j !== i))}><X size={12} /></Button>
      </span>)}</div>
    ))
  }
  const firstOf = (table: Record<string, StepKind>) => Object.keys(table).find((k) => fits(table[k], kind, ev.on))!
  return (
    <div ref={opened} className="scroll-my-1 flex flex-col gap-3.5 p-4 bg-panel-2 edged [--edge:var(--color-primary-hover)]">
      {row(m.whenWord, <>
        <span className="max-w-full"><Select aria-label={m.event} value={ev.on} onChange={(x) => onChange(moveTo(ev, kind, x.target.value))}>{Object.keys(EVENTS[kind]).map((k) => <option key={k} value={k}>{(m.names[kind] as Record<string, string>)[k]}</option>)}</Select></span>
        {field === 'piece' && (pieces.length ? <span className="w-44"><Select aria-label={m.piece} value={ev.piece} onChange={(x) => onChange({ ...ev, piece: x.target.value })}><option value="" disabled>{m.choose}</option>{pieces.map((p) => <option key={p.name} value={p.name}>{p.kind === 'button' && p.text ? `${p.text} (${p.name})` : p.name}</option>)}</Select></span> : <span className="text-xs text-error-soft">{ev.on === 'pressed' ? m.noButtons : m.noSlots}</span>)}
        {field === 'number' && <NumberName value={ev.number} suggestions={tools.numbers} onChange={(number) => onChange({ ...ev, number })} />}
        {field === 'seconds' && <><span className="w-20"><Amount label={m.seconds} value={ev.seconds} lo={1} hi={3600} onChange={(seconds) => onChange({ ...ev, seconds })} /></span><Said>{m.seconds}</Said></>}
      </>)}
      {steps('if', CONDITIONS)}{steps('do', ACTIONS)}
      <div className="flex flex-wrap items-center gap-3 pl-19">
        <Button size="sm" variant="idle" onClick={() => onChange({ ...ev, if: [...ev.if, newStep(firstOf(CONDITIONS), CONDITIONS[firstOf(CONDITIONS)])] })}><Plus />{m.condition}</Button>
        <Button size="sm" variant="idle" onClick={() => onChange({ ...ev, do: [...ev.do, newStep(firstOf(ACTIONS), ACTIONS[firstOf(ACTIONS)])] })}><Plus />{m.action}</Button>
        <Button size="sm" variant="ghost" title={m.writeHint} onClick={() => { if (incomplete(ev, kind)) onDelete(!ev.if.length && !ev.do.length && !ev.piece && !ev.number); else onDone(); tools.onWrite(ev.on) }}><Code size={14} />{tools.code.some((s) => s.on === ev.on) ? t.mods.code.open : m.write}</Button>
        <span className="flex-1" />
        <Button size="sm" variant="danger" onClick={() => onDelete()}><Trash />{t.common.delete}</Button><Button size="sm" variant="primary" onClick={onDone}>{m.done}</Button>
      </div>
    </div>
  )
}

const Amount = ({ label, value, lo, hi, onChange }: { label: string; value: number; lo: number; hi: number; onChange: (n: number) => void }) => <span className="flex [&>input]:h-10 [&>input]:px-3 [&>input]:text-sm"><Num label={label} value={value} min={lo} max={hi} onChange={(n) => { onChange(n); return true }} /></span>

/** The name of a stored number: one in use, or a new one. */
function NumberName({ value, suggestions, onChange }: { value: string; suggestions: string[]; onChange: (v: string) => void }) {
  const { t } = useApp()
  const m = t.mods.events, [text, setText] = useState(value)
  useEffect(() => setText(value), [value])
  return <span className="w-40"><Input className="font-mono" list="mod-numbers" aria-label={m.number} title={m.numberHint} placeholder={m.number} maxLength={31} spellCheck={false} value={text} onChange={(e) => { setText(e.target.value); if (suggestions.includes(e.target.value)) onChange(e.target.value) }} onBlur={() => { const v = idFrom(text).slice(0, 31); setText(v); if (v !== value) onChange(v) }} /><datalist id="mod-numbers">{suggestions.map((s) => <option key={s} value={s} />)}</datalist></span>
}

/** What a condition or action asks for, in order. */
function Fields({ step: s, kind: k, other, element, art, tools, onChange }: { step: ModStep; kind: StepKind; other: boolean; element: ModElement; art: Art; tools: EventTools; onChange: (s: ModStep) => void }) {
  const { t } = useApp()
  const m = t.mods.events, { game } = useWords(art), [picking, setPicking] = useState<'item' | 'block' | null>(null)
  const set = (patch: Partial<ModStep>) => onChange({ ...s, ...patch }), lacks = missing(s, k)
  const mark = (f: Field) => (lacks.includes(f) ? '[&_select]:[--edge:var(--color-error)] [&_input]:[--edge:var(--color-error)]' : '')
  const choice = (f: Field, value: string, options: [string, string][], label: string, width = 'max-w-full') => <span key={f} className={`${width} ${mark(f)}`}><Select aria-label={label} value={value} onChange={(e) => set({ [KEY[f] ?? f]: e.target.value })}>{KEY[f] && !value && <option value="" disabled>{m.choose}</option>}{value && !options.some(([v]) => v === value) && <option value={value}>{value}</option>}{options.map(([v, w]) => <option key={v} value={v}>{w}</option>)}</Select></span>
  const listed = (table: Record<string, string>, words: Record<string, string>): [string, string][] => Object.entries(table).map(([key, id]): [string, string] => [`minecraft:${id}`, words[key]]).sort((a, b) => a[1].localeCompare(b[1]))
  const screens = art.elements.filter((e) => e.kind === 'gui'), inMod = new Set(screens.map((e) => e.gui))
  const slots = screens.filter((e) => element.kind !== 'gui' || e.id === element.id).flatMap((e): [string, string][] => (art.guis.get(e.gui)?.pieces ?? []).filter((p) => p.kind === 'slots').map((p) => [`${e.id}/${p.name}`, `${nameOf(e)} · ${p.name}`]))
  const one: Record<Field, () => ReactNode> = {
    item: () => <PickItem key="item" item={s.item} art={art} bad={lacks.includes('item')} label={k.optional?.includes('item') ? m.anything : m.item} onClick={() => setPicking('item')} />,
    block: () => <PickItem key="block" item={s.block} art={art} bad={lacks.includes('block')} label={m.block} onClick={() => setPicking('block')} />,
    mob: () => choice('mob', s.id, [...art.elements.filter((e) => e.kind === 'mob').map((e): [string, string] => [`${art.modId}:${e.id}`, nameOf(e)]), ...(game?.mobs ?? []).map((x): [string, string] => [x.id, x.name])], m.mob), effect: () => choice('effect', s.id, (game?.effects ?? []).map((x) => [x.id, x.name]), m.effect),
    sound: () => choice('sound', s.id, listed(SOUNDS, m.sounds), m.sound), particle: () => choice('particle', s.id, listed(PARTICLES, m.particles), m.particle),
    text: () => <span key="text" className={`flex-1 min-w-52 ${mark('text')}`}><Input aria-label={m.text} placeholder={s.is === 'command' ? '/say hi' : m.text} title={s.is === 'message' ? m.textHint : undefined} maxLength={1000} value={s.text} onChange={(e) => set({ text: e.target.value })} /></span>,
    number: () => <span key="number" className={mark('number')}><NumberName value={s.number} suggestions={tools.numbers} onChange={(number) => set({ number })} /></span>,
    gui: () => <Fragment key="gui"><span className={`w-52 ${mark('gui')}`}><Select aria-label={t.nav.guis} value={s.gui} onChange={async (e) => {
      const v = e.target.value
      if (v === '+') { tools.onNewGui((gui) => set({ gui })); return }
      if (v.startsWith('+')) { const g = tools.library.find((x) => x.id === v.slice(1))!, id = await tools.onAddGui(g.id, g.name); if (id) set({ gui: id }); return }
      set({ gui: v })
    }}><option value="" disabled>{m.choose}</option>{screens.map((e) => <option key={e.id} value={e.id}>{nameOf(e)}</option>)}{tools.library.filter((g) => !inMod.has(g.id)).map((g) => <option key={g.id} value={`+${g.id}`}>{g.name}</option>)}<option value="+">{m.newGui}</option></Select></span>{art.guis.get(screens.find((e) => e.id === s.gui)?.gui ?? '')?.pieces.some((p) => p.kind === 'slots') && element.kind !== 'gui' && <span className="basis-full text-xs text-muted">{element.kind === 'block' ? m.keeps : m.returns}</span>}</Fragment>,
    slot: () => (slots.length ? choice('slot', s.slot, slots, m.slot, 'w-52') : <span key="slot" className="text-xs text-error-soft">{m.noSlotsAnywhere}</span>),
    where: () => choice('where', s.where, PLACES.map((p) => [p, m.places[p]]), m.where), mode: () => choice('mode', s.mode, (k.modes ?? []).map((v) => [v, m.modes[v as keyof typeof m.modes]]), m.how),
    animation: () => { const all = art.models.get(element.model)?.baked.mob?.animations ?? []; return all.length ? choice('animation', s.animation, all.map((a) => [a.name, animationWord(t.mods.mob.states, a.name)]), m.animation) : <span key="animation" className="text-xs text-error-soft">{m.noAnimations}</span> },
    them: () => other && <span key="them" className="w-40"><Select aria-label={m.whom} value={s.them ? 'them' : 'me'} onChange={(e) => set({ them: e.target.value === 'them' })}><option value="me">{m.player}</option><option value="them">{element.kind === 'mob' ? m.itself : m.them}</option></Select></span>,
    // A stored number is compared with it, and the list before it says how.
    n: () => { const unit = (m.units as Record<string, string>)[s.is], word = s.is === 'explode' ? m.strength : m.amount; return <span key="n" className="inline-flex items-center gap-2">{!unit && s.is !== 'number' && <Said>{word}</Said>}<span className="w-20"><Amount label={unit ?? word} value={s.n} lo={k.lo ?? 0} hi={k.hi ?? 100} onChange={(n) => set({ n })} /></span>{unit && <Said>{unit}</Said>}</span> },
    m: () => <span key="m" className="inline-flex items-center gap-2"><Said>{m.strength}</Said><span className="w-16"><Amount label={m.strength} value={s.m} lo={1} hi={10} onChange={(v) => set({ m: Math.round(v) })} /></span></span>,
    xyz: () => <span key="xyz" className="inline-flex items-center gap-2">{(['x', 'y', 'z'] as const).map((a) => <Fragment key={a}><Said>{a.toUpperCase()}</Said><span className="w-20"><Amount label={a.toUpperCase()} value={s[a]} lo={-3e7} hi={3e7} onChange={(v) => set({ [a]: v })} /></span></Fragment>)}{s.mode === 'by' && <Said>{m.blocks}</Said>}</span>,
  }
  return <>{k.fields.map((f) => one[f]())}
    {picking && <ItemDialog art={art} blocks={picking === 'block'} empty={!!k.optional?.includes('item')} onClose={() => setPicking(null)} onPick={(id) => { set({ [picking]: id }); setPicking(null) }} />}</>
}

function PickItem({ item, art, bad, label, onClick }: { item: string; art: Art; bad: boolean; label: string; onClick: () => void }) {
  return <button type="button" onClick={onClick} aria-label={label} className={`inline-flex items-center gap-2 h-10 px-3 max-w-56 well cursor-pointer text-sm hover:[--edge:var(--color-primary)] ${bad ? '[--edge:var(--color-error)]' : ''}`}>{item ? <><ItemIcon item={item} art={art} size={20} /><span className="truncate">{itemName(item, art)}</span></> : <span className="text-muted">{label}…</span>}</button>
}

/** Which stored number each bar and switch of a GUI shows: its own name, unless another is written here. */
export function Links({ element: e, art, numbers, onChange }: { element: ModElement; art: Art; numbers: string[]; onChange: (links: Record<string, string>) => void }) {
  const { t } = useApp()
  const m = t.mods.events, g = art.guis.get(e.gui), pieces = g?.pieces.filter((p) => p.kind === 'bar' || p.kind === 'switch') ?? []
  if (!g || !pieces.length) return null
  return <section className="flex flex-col gap-2.5"><h4 className="m-0 text-[15px]!">{m.links}</h4><p className="m-0 text-xs text-muted">{m.linksHint}</p>
    {pieces.map((p) => <div key={p.name} className="flex items-center gap-3 text-[13px]"><span className="w-56 truncate"><b>{p.name}</b> <span className="text-muted">{t.guis.editor.kinds[p.kind]}</span></span>{m.shows}<NumberName value={e.links?.[p.name] || p.name} suggestions={numbers} onChange={(v) => { const { [p.name]: _, ...rest } = e.links ?? {}; onChange(v && v !== p.name ? { ...rest, [p.name]: v } : rest) }} /></div>)}
  </section>
}
/** Every stored number the mod knows of: used in events, or shown on a GUI. */
export const knownNumbers = (all: ModElement[], guis: Map<string, MadeGui>) => [...new Set([...numbersOf(all), ...all.flatMap((e) => { const g = guis.get(e.gui); return g ? numbersIn(designOf(g), e.links ?? {}) : [] })])].sort()
