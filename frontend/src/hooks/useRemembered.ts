import { useState } from 'react'

/** A yes/no choice about the page (a panel open or folded), kept between sessions. */
export function useRemembered(key: string, fallback: boolean): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(() => { try { const v = localStorage.getItem(key); return v ? v === '1' : fallback } catch { return fallback } })
  return [on, (v) => { setOn(v); try { localStorage.setItem(key, v ? '1' : '0') } catch { /* the choice just is not remembered */ } }]
}
