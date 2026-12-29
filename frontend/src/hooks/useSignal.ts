import { useSyncExternalStore } from 'react'

/** A value that changes many times a second (the pointer, a stroke under way).
 *  What draws it subscribes and redraws itself; no component renders for it
 *  unless it asks to with useSignal. */
export type Signal<T> = { get: () => T; set: (v: T) => void; subscribe: (fn: () => void) => () => void }
export function signal<T>(value: T): Signal<T> {
  const subs = new Set<() => void>()
  return {
    get: () => value,
    set: (v) => { value = v; subs.forEach((fn) => fn()) },
    subscribe: (fn) => { subs.add(fn); return () => { subs.delete(fn) } },
  }
}
export const useSignal = <T,>(s: Signal<T>) => useSyncExternalStore(s.subscribe, s.get)
