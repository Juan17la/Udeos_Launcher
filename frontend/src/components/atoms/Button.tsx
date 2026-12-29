import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { Spinner } from './Loader'

/** Button variants from the design system (docs/architecture/design-system.md):
 *  primary:   the accent, solid: Play, Create, the one main action of a view
 *  secondary: neutral: the quiet card action (Add, Copy, with a blue glyph)
 *  idle:      a darker neutral, for anything unselected
 *  danger:    destructive actions
 *  ghost:     flat until hovered: menu items, Back, tools beside a title */
export type ButtonVariant = 'primary' | 'secondary' | 'idle' | 'danger' | 'ghost'
export type ButtonSize = 'sm' | 'md' | 'lg'

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant
  size?: ButtonSize
  /** Full width. */
  block?: boolean
  /** Icon-only: equal sides, padding still wider than tall. */
  square?: boolean
  /** Working: disabled, a spinner replaces the leading icon, the label stays. */
  loading?: boolean
  children?: ReactNode
}

/* One control scale shared with fields, the launch strip and the Playing chip: 32/40/48.
   A small square (Stop, Close, Remove) keeps a 40px hit area through its ::after. */
const SIZE: Record<ButtonSize, string> = {
  sm: 'px-3 h-8 text-[13px]',
  md: 'px-4 h-10 text-sm',
  lg: 'px-5 h-12 text-base',
}
const SQUARE: Record<ButtonSize, string> = { sm: "w-8 h-8 after:absolute after:-inset-1 after:content-['']", md: 'w-10 h-10', lg: 'w-12 h-12' }

/* Every filled variant is the same keycap (tokens.css) in another --fill: lit top edge, thick
   lower face, pressed in when held. No transform and no permanent layer: a page of cards has
   dozens of buttons, and one compositing layer each made long lists scroll badly in WebKitGTK. */
const VARIANT: Record<ButtonVariant, string> = {
  primary: 'keycap text-on-primary [--fill:var(--color-primary)] hover:[--fill:var(--color-primary-hover)]',
  secondary: 'keycap text-on-secondary [--fill:var(--color-secondary)] hover:[--fill:var(--color-secondary-hover)]',
  idle: 'keycap text-on-idle [--fill:var(--color-idle)] hover:[--fill:var(--color-idle-hover)]',
  danger: 'keycap text-error-soft [--fill:color-mix(in_srgb,var(--color-error)_22%,var(--color-panel))] hover:[--fill:color-mix(in_srgb,var(--color-error)_34%,var(--color-panel))]',
  ghost: 'edged [--edge:transparent] bg-transparent text-text hover:bg-idle hover:[--edge:var(--color-idle)] active:bg-idle-hover active:[--edge:var(--color-idle-hover)]',
}
const base = 'relative inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer no-underline min-w-fit font-bold leading-none transition-[background-color,box-shadow,color,opacity] disabled:pointer-events-none'
const idleDisabled = 'disabled:opacity-45 disabled:cursor-not-allowed'

export default function Button({ variant = 'idle', size = 'md', block, square, loading, className = '', type = 'button', children, disabled, ...rest }: Props) {
  return (
    <button type={type} disabled={disabled || loading} aria-busy={loading || undefined}
      className={`${base} ${loading ? 'cursor-progress opacity-90' : idleDisabled} ${VARIANT[variant]} ${square ? SQUARE[size] : SIZE[size]} ${block ? 'w-full' : ''} ${className}`} {...rest}>
      {loading && <Spinner />}
      <span className={`inline-flex items-center gap-2 ${loading ? 'opacity-90' : ''}`}>{children}</span>
    </button>
  )
}
