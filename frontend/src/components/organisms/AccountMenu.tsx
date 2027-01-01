import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, Globe, Moon, Shield, Sun, User } from '../atoms/icons'
import { ThemeDialog } from './ThemePicker'
import Button from '../atoms/Button'
import { useApp } from '../../state'
import { LANGUAGES } from '../../i18n'
import ProfileDialog from './ProfileDialog'
import { SkinFace } from '../atoms/SkinView'

/** Nickname button at the foot of the sidebar that opens a popover above it: Switch profile
 *  (opens the profiles modal), theme, language and the privacy & terms dialog. */
export default function AccountMenu() {
  const { t, scheme, language, setLanguage, nickname, setPrivacyOpen, skins } = useApp()
  const face = skins?.skins.find((k) => k.id === skins.equipped[nickname])?.png
  const [open, setOpen] = useState(false)
  const [langOpen, setLangOpen] = useState(false)
  const [profilesOpen, setProfilesOpen] = useState(false)
  const [themeOpen, setThemeOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const currentLanguage = LANGUAGES.find((l) => l.code === language)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    const onClick = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    window.addEventListener('keydown', onKey)
    window.addEventListener('mousedown', onClick)
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('mousedown', onClick) }
  }, [open])

  useEffect(() => { if (!open) setLangOpen(false) }, [open])
  /** A dialog gives the keyboard back to what had it. The menu closes, so that is the button it hangs from. */
  const show = (dialog: (open: boolean) => void) => { ref.current!.querySelector('button')!.focus(); setOpen(false); dialog(true) }

  return (
    <div className="relative flex-none" ref={ref}>
      <button type="button" title={nickname} aria-expanded={open} onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-3 w-full h-12 px-2 bg-transparent text-text cursor-pointer text-left transition-colors hover:bg-panel-2 rail:justify-center">
        <span className="flex-none flex w-8 justify-center"><SkinFace png={face} size={24} /></span>
        <span className="flex-1 min-w-0 flex flex-col leading-tight rail:hidden">
          <span className="truncate text-sm font-semibold">{nickname || '?'}</span>
          <span className="text-xs text-muted">{t.profiles.switch}</span>
        </span>
        <span className="text-muted rail:hidden"><ChevronDown size={14} /></span>
      </button>
      {open && (
        <div role="menu" className="glass absolute bottom-[calc(100%+8px)] left-0 z-9001 w-72 flex flex-col gap-1 p-2">
          <Button variant="ghost" block className="justify-start" onClick={() => show(setProfilesOpen)}>
            <User size={16} /> {t.profiles.switch}
          </Button>
          <div className="h-0.5 bg-line my-1" />
          <Button variant="ghost" block className="justify-start" onClick={() => show(setThemeOpen)}>
            {scheme === 'dark' ? <Moon size={16} /> : <Sun size={16} />}
            {t.nav.theme}
          </Button>
          <div className="h-0.5 bg-line my-1" />
          <Button variant="ghost" block className="justify-start" onClick={() => setLangOpen((v) => !v)}>
            <Globe size={16} />
            {currentLanguage?.name ?? language}
            <span className={`ml-auto inline-flex transition-transform ${langOpen ? 'rotate-180' : ''}`}><ChevronDown size={14} /></span>
          </Button>
          {langOpen && (
            <div className="flex flex-col gap-2 max-h-40 overflow-y-auto pl-4">
              {LANGUAGES.map((l) => (
                <Button variant="ghost" size="sm" block className="justify-start" key={l.code} onClick={() => { setLanguage(l.code); setLangOpen(false) }}>
                  <span className="w-3.5 flex-none inline-flex">{language === l.code && <Check size={12} />}</span>
                  {l.name}
                </Button>
              ))}
            </div>
          )}
          <div className="h-0.5 bg-line my-1" />
          <Button variant="ghost" block className="justify-start" onClick={() => show(setPrivacyOpen)}>
            <Shield size={16} /> {t.nav.privacy}
          </Button>
        </div>
      )}
      {profilesOpen && <ProfileDialog onClose={() => setProfilesOpen(false)} />}
      {themeOpen && <ThemeDialog onClose={() => setThemeOpen(false)} />}
    </div>
  )
}
