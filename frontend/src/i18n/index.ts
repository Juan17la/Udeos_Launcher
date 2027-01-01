import en, { Dict } from './en'
import es from './es'

export type Language = 'en' | 'es'
export const LANGUAGES: { code: Language; name: string }[] = [
  { code: 'en', name: 'English' },
  { code: 'es', name: 'Español' },
]
export const DICTS: Record<Language, Dict> = { en, es }
/** The system's language when the launcher has it: the one to start in, before there is a profile. */
export const systemLanguage = (): Language => LANGUAGES.find((l) => navigator.language.startsWith(l.code))?.code ?? 'en'
