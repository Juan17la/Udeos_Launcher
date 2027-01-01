import { useEffect, useRef, useState } from 'react'
import { useApp, useContent, useLaunch } from '../../state'
import type { ContentJob } from '../../state'
import { fmt } from '../../i18n/format'
import { useLaunchProgress } from '../../hooks/useLaunchProgress'
import ErrorMessage from '../molecules/ErrorMessage'
import ConflictDialog from './ConflictDialog'
import { playingSince } from '../../state/useLaunchController'
import Button from '../atoms/Button'
import StatusMessage from '../molecules/StatusMessage'
import { ProgressBar, Spinner } from '../atoms/Loader'
import { Pulse, X } from '../atoms/icons'
import ProjectIcon from '../atoms/ProjectIcon'
import PixelIcon from '../atoms/PixelIcon'
import InstanceIcon from '../atoms/InstanceIcon'
import { useSignal } from '../../hooks/useSignal'
import { building, cancelBuild } from '../../state/modBuild'

/** How long a "done" note stays in the strip. Errors stay until closed. */
const STRIP_MS = 4000

/** Everything that runs in the background lives here, in the sidebar, so it
 *  never covers the page: an always-there item (a ring and a count while
 *  something runs), a popover with only downloads, installs and mod builds (every job with Cancel; open games and
 *  servers show on their own cards, not here), and a short notice beside the sidebar announcing a finished
 *  or failed job, or a game that just opened. */
export default function Activity() {
  const { t, instances, nickname } = useApp()
  const { jobs, dismiss, cancel } = useContent()
  const { launch, cancelLaunch } = useLaunch()
  const { inst, pct: launchPct } = useLaunchProgress()
  const launching = launch.status === 'preparing', mod = useSignal(building)
  const [open, setOpen] = useState(false)
  const [strip, setStrip] = useState<ContentJob | null>(null)
  const [options, setOptions] = useState<ContentJob | null>(null) // the failed job whose alternatives are open
  const [hello, setHello] = useState<{ headline: string; detail: string } | null>(null) // a game that just opened or closed
  const announced = useRef(new Set<number>())
  const wasRunning = useRef<Set<string> | null>(null)
  const root = useRef<HTMLDivElement>(null)

  // A game that starts gets one short "have fun" note (not the ones already open at load); one that
  // closes normally gets "GG" with the minutes played (a crash opens its own dialog instead).
  const started = useRef(new Map<string, number>())
  useEffect(() => {
    const before = wasRunning.current
    const now = new Set(instances.filter((i) => i.running && !i.starting).map((i) => i.id))
    now.forEach((id) => started.current.set(id, playingSince(id)))
    wasRunning.current = now
    if (!before) return
    const opened = instances.find((i) => now.has(i.id) && !before.has(i.id))
    const closed = instances.find((i) => !i.running && before.has(i.id))
    if (opened) setHello({ headline: fmt(t.game.welcome, { nick: nickname }), detail: fmt(t.game.welcomeDetail, { name: opened.name }) })
    else if (closed && !(launch.status === 'exited' && launch.instanceId === closed.id)) {
      const mins = Math.floor((Date.now() - (started.current.get(closed.id) ?? Date.now())) / 60000)
      setHello({ headline: fmt(t.game.ended, { nick: nickname }), detail: mins < 1 ? fmt(t.game.endedShort, { name: closed.name }) : fmt(t.game.endedDetail, { n: mins, name: closed.name }) })
    }
    if (closed) started.current.delete(closed.id)
  }, [instances]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!hello) return
    const id = setTimeout(() => setHello(null), STRIP_MS + 1000)
    return () => clearTimeout(id)
  }, [hello])

  // Announce each job once when it finishes; a success clears itself.
  useEffect(() => {
    const fresh = jobs.find((j) => (j.status === 'done' || j.status === 'error') && !announced.current.has(j.id))
    if (!fresh) return
    announced.current.add(fresh.id)
    if (!open) setStrip(fresh)
    if (fresh.status === 'done') {
      const id = setTimeout(() => setStrip((s) => (s?.id === fresh.id ? null : s)), STRIP_MS)
      return () => clearTimeout(id)
    }
  }, [jobs, open])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    const onClick = (e: MouseEvent) => { if (root.current && !root.current.contains(e.target as Node)) setOpen(false) }
    window.addEventListener('keydown', onKey); window.addEventListener('mousedown', onClick)
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('mousedown', onClick) }
  }, [open])

  /** The list or the notice it was in goes, so the keyboard waits on the button while the dialog is open. */
  const choose = (job: ContentJob) => { root.current!.querySelector('button')!.focus(); setOpen(false); setStrip(null); setOptions(job) }
  const active = jobs.filter((j) => j.status === 'queued' || j.status === 'installing')
  const failed = jobs.filter((j) => j.status === 'error')
  const items = jobs.length + (launching ? 1 : 0) + (mod ? 1 : 0)

  const installing = jobs.find((j) => j.status === 'installing')
  const ring = launching ? launchPct : installing ? jobPct(installing) : 0
  const busy = active.length > 0 || launching || !!mod
  const count = active.length + (launching ? 1 : 0) + (mod ? 1 : 0)
  const label = busy ? fmt(t.activity.running, { n: count }) : failed.length ? fmt(t.activity.failed, { n: failed.length }) : items > 0 ? t.activity.done : t.activity.empty

  return (
    <div className="relative" ref={root}>
      <button type="button" aria-expanded={open} title={t.activity.title} onClick={() => { setOpen((v) => !v); setStrip(null) }}
        className={`flex items-center gap-3 w-full h-10 px-3 cursor-pointer text-sm font-medium text-left transition-colors rail:justify-center rail:px-0 ${open ? 'bg-idle text-text' : 'bg-transparent text-muted hover:bg-panel-2 hover:text-text'}`}>
        <span className={`relative flex ${failed.length && !busy ? 'text-error-soft' : ''}`}>
          {busy ? <Spinner /> : failed.length ? <X size={16} /> : <Pulse />}
        </span>
        <span className="flex-1 min-w-0 truncate rail:hidden">{t.activity.title}</span>
        <span className={`font-mono text-xs tabular-nums rail:hidden ${busy ? 'text-primary-hover' : ''}`}>{busy ? (ring > 0 ? `${ring}%` : count) : items > 0 ? (failed.length || '') : ''}</span>
      </button>
      {busy && <div className="px-3 pt-1.5 pb-1 rail:hidden"><ProgressBar value={ring > 0 ? ring : undefined} /></div>}

      {open && (
        <div role="region" aria-label={t.activity.title} className="glass absolute bottom-0 left-[calc(100%+12px)] z-9001 w-85 max-w-[calc(100vw-var(--side-w)-2rem)] max-h-[calc(100vh-2rem)] overflow-y-auto flex flex-col gap-3 p-4">
          <div className="flex items-center justify-between gap-4">
            <span className="font-semibold text-sm">{t.activity.title} <span className="text-muted font-normal">{items > 0 ? `· ${label}` : ''}</span></span>
            <Button variant="ghost" size="sm" square aria-label={t.activity.hide} title={t.activity.hide} onClick={() => setOpen(false)}><X size={12} /></Button>
          </div>
          {items === 0 && (
            <div className="flex flex-col items-center gap-1 py-5 text-center">
              <span aria-hidden className="flex flex-col items-center mb-2">
                <PixelIcon name="lantern" size={32} />
                <span className="mt-1 h-1 w-7 bg-text/15" />
              </span>
              <span className="text-sm font-semibold">{t.activity.empty}</span>
              <span className="text-xs text-muted">{t.activity.emptyHint}</span>
            </div>
          )}
          {launching && inst && <StatusMessage still icon={<InstanceIcon inst={inst} size={32} />} headline={inst.name} aside={`${launchPct}%`} percent={launchPct} onDismiss={cancelLaunch} dismissLabel={t.common.cancel} />}
          {mod && <StatusMessage still icon={<PixelIcon name="redstone_block" size={32} />} headline={fmt(t.mods.building, { name: mod.name })} detail={t.mods.steps[mod.step]} percent={mod.percent >= 0 ? mod.percent : undefined} onDismiss={cancelBuild} dismissLabel={t.common.cancel} />}
          {jobs.map((j) => <JobRow key={j.id} job={j} onDismiss={() => dismiss(j.id)} onCancel={() => cancel(j.id)} onOptions={() => choose(j)} />)}
        </div>
      )}

      {hello && !open && !strip && (
        <div className="fixed bottom-4 left-[calc(var(--side-w)+12px)] z-9100 w-[min(400px,calc(100vw-var(--side-w)-2rem))]">
          <StatusMessage kind="success" headline={hello.headline} detail={hello.detail} onDismiss={() => setHello(null)} />
        </div>
      )}
      {strip && !open && (
        <div className="fixed bottom-4 left-[calc(var(--side-w)+12px)] z-9100 w-[min(400px,calc(100vw-var(--side-w)-2rem))]">
          <JobRow job={strip} onDismiss={() => setStrip(null)} onCancel={() => setStrip(null)} onOptions={() => choose(strip)} compact />
        </div>
      )}
      {options && <ConflictDialog instanceId={options.instanceId} result={options.result} onClose={() => { dismiss(options.id); setOptions(null) }} />}
    </div>
  )
}

const jobPct = (job: ContentJob) => { const p = job.progress; return p && p.total > 0 ? Math.round((p.done / p.total) * 100) : 0 }

/** The job's picture: the mod's or modpack's icon, or the block picked for an instance made from a join file. */
const jobIcon = (job: ContentJob) => job.create?.file ? <PixelIcon name={job.create.icon} size={32} /> : <ProjectIcon url={job.result.iconUrl} size={32} />

/** One job: progress with Cancel, a short success line, or the failure headline. */
function JobRow({ job, onDismiss, onCancel, onOptions, compact }: { job: ContentJob; onDismiss: () => void; onCancel: () => void; onOptions: () => void; compact?: boolean }) {
  const { t, instances, servers } = useApp()
  const name = job.create ? job.create.name || job.result.title : [...instances, ...servers].find((i) => i.id === job.instanceId)?.name ?? ''
  const title = job.result.title
  if (job.status === 'error') {
    // A mod that clashes with an installed one: offer the way out, not just the refusal.
    const clash = /incompatible/i.test(job.message) && !job.create && job.instanceId !== ''
    return <ErrorMessage message={job.message} compact={compact} still={!compact} onDismiss={onDismiss}
      action={clash && <Button variant="secondary" size="sm" onClick={onOptions}>{t.conflict.see}</Button>} />
  }
  if (job.status === 'done') {
    const text = job.create ? fmt(job.create.server ? t.content.createdServer : t.content.created, { name }) : job.count === 0 ? fmt(t.content.alreadyInstalled, { title, name }) : job.count === 1 ? fmt(t.content.doneOne, { title, name }) : fmt(t.content.done, { n: job.count, name })
    return <StatusMessage kind="success" still={!compact} icon={jobIcon(job)} headline={text} onDismiss={onDismiss} />
  }
  const pct = jobPct(job)
  const p = job.progress
  // Where it goes, then how far along: "Into My World · 12 of 140 files · sodium.jar".
  const detail = [
    !job.create && name && fmt(t.content.into, { name }),
    job.status === 'installing' && p && p.total > 0 && fmt(t.content.files, { done: p.done, total: p.total }),
    job.status === 'installing' && p?.current,
  ].filter(Boolean).join(' · ')
  return (
    <StatusMessage still={!compact} icon={jobIcon(job)} headline={job.create ? fmt(t.content.creating, { name }) : title}
      detail={detail ? <span className="block truncate" title={detail}>{detail}</span> : undefined}
      aside={job.status === 'installing' ? `${pct}%` : t.content.queued}
      percent={job.status === 'installing' ? pct : 0} onDismiss={onCancel} dismissLabel={t.common.cancel} />
  )
}
