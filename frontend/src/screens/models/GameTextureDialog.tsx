import { useEffect, useMemo, useState } from 'react'
import { api, gameTextureURL } from '../../api/bridge'
import Button from '../../components/atoms/Button'
import { Input } from '../../components/atoms/Field'
import { ImageIcon, Search } from '../../components/atoms/icons'
import { Spinner } from '../../components/atoms/Loader'
import Dialog from '../../components/molecules/Dialog'
import ErrorMessage from '../../components/molecules/ErrorMessage'
import { useApp } from '../../state'
import { messageOf } from '../../utils/errors'
import { pretty } from '../../utils/format'

/** The game's block and item textures, to put on a side. blocks: only what a block may show; the game keeps its item pictures on another sheet.
 *  onFile: the texture becomes paint, so it may also come from a file. */
export default function GameTextureDialog({ blocks, onPick, onFile, onClose }: { blocks?: boolean; onPick: (path: string) => void; onFile?: () => void; onClose: () => void }) {
  const { t } = useApp()
  const e = t.models.editor
  const [all, setAll] = useState<{ path: string; name: string }[] | null>(null)
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let done = false
    // Models can only use pictures of the block and item folders.
    api.GameTextures().then((l) => setAll(l.filter((x) => (blocks ? /\/textures\/block\// : /\/textures\/(block|item)\//).test(x.path)).map((x) => ({ path: x.path, name: pretty(x.path) })))).catch((x) => setError(messageOf(x))).finally(() => { done = true })
    return () => { if (!done) api.CancelDownload('models') }
  }, [])
  const shown = useMemo(() => { const words = text.trim().toLowerCase(); return (all ?? []).filter((x) => x.name.toLowerCase().includes(words)).slice(0, 200) }, [all, text])
  return (
    <Dialog title={onFile ? e.texture.title : e.gameTitle} width={560} onClose={onClose} actions={<Button variant="idle" onClick={onClose}>{t.common.cancel}</Button>}>
      <div className="flex flex-col gap-3">
        <p className="m-0 text-xs text-muted">{onFile ? e.texture.hint : e.gameHint}</p>
        <div className="flex gap-2.5">
          <div className="flex-1 min-w-0"><Input autoFocus role="searchbox" icon={<Search />} aria-label={e.gameSearch} placeholder={e.gameSearch} value={text} onChange={(x) => setText(x.target.value)} /></div>
          {onFile && <Button variant="secondary" className="flex-none" onClick={onFile}><ImageIcon size={15} />{e.texture.file}</Button>}
        </div>
        {error && <ErrorMessage message={error} />}
        <ul className="m-0 p-1.5 h-72 overflow-y-auto list-none grid gap-2 content-start" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(88px, 1fr))' }}>
          {!all && !error && <li className="col-span-full flex items-center gap-2 text-muted"><Spinner />{e.loading}</li>}
          {all && !shown.length && <li className="col-span-full text-muted">{t.dev.none}</li>}
          {shown.map((x) => (
            <li key={x.path}><button type="button" title={x.name} onClick={() => onPick(x.path)} className="flex flex-col items-center gap-1.5 w-full p-2 bg-panel-2 edged cursor-pointer hover:[--edge:var(--color-primary)]">
              <img loading="lazy" src={gameTextureURL(x.path)} alt="" className="w-10 h-10 object-cover object-top [image-rendering:pixelated]" /><span className="w-full truncate text-center text-[11px]">{x.name}</span>
            </button></li>
          ))}
        </ul>
      </div>
    </Dialog>
  )
}
