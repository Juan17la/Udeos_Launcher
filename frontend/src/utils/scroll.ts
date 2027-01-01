/** The page body: the one element that scrolls (the window never does). */
export const scroller = () => document.querySelector<HTMLElement>('#root > main')
/** As a ref: what just opened comes into view, and its list moves no more than that takes. */
export const intoView = (el: HTMLElement | null) => el?.scrollIntoView({ block: 'nearest' })
/** As a ref: the keyboard goes to the first field in it, or to the last of its buttons. */
export const intoFocus = (el: HTMLElement | null) => el?.querySelector<HTMLElement>('select, input, button:last-of-type')?.focus()
