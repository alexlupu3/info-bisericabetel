import type { ComponentProps, ReactNode } from 'react'
import {
  Menu,
  MenuContent as MenuContentPart,
  MenuItem as MenuItemPart,
  MenuRadioGroup,
  MenuRadioItem as MenuRadioItemPart,
  MenuTrigger,
} from '@ui-sdk/react/menu'

/**
 * Action menu: ui-sdk behaviour (roles, keys, focus, placement) in the Betel look (ADR-035).
 * Public strings and Romanian admin copy stay with the caller.
 */
export { Menu, MenuRadioGroup, MenuTrigger }

export function MenuContent({ wide, children, ...props }: Omit<ComponentProps<typeof MenuContentPart>, 'className' | 'children'> & {
  /** For names and previews, which need more room than one-word actions. */
  wide?: boolean
  children: ReactNode
}) {
  return (
    <MenuContentPart align="end" sideOffset={4} {...props} className={`ui-popup theme-overlay ${wide ? 'min-w-52' : 'min-w-30'}`}>
      {children}
    </MenuContentPart>
  )
}

const TONES = {
  default: 'text-(--text)',
  success: 'text-(--success)',
  warning: 'text-(--warning)',
  danger: 'text-(--danger)',
}

export function MenuItem({ tone = 'default', plain, ...props }: Omit<ComponentProps<typeof MenuItemPart>, 'className' | 'destructive'> & {
  tone?: keyof typeof TONES
  /** Normal case and size, for names rather than actions. */
  plain?: boolean
}) {
  return (
    <MenuItemPart
      {...props}
      destructive={tone === 'danger'}
      className={`ui-option px-4 py-2 font-content ${plain ? 'text-sm' : 'text-xs tracking-widest uppercase'} ${TONES[tone]}`}
    />
  )
}

/** One choice of a `MenuRadioGroup`; the current one carries the accent bar. Choosing closes the menu. */
export function MenuRadioItem(props: Omit<ComponentProps<typeof MenuRadioItemPart>, 'className'>) {
  return (
    <MenuRadioItemPart
      closeOnSelect
      {...props}
      className="ui-option px-4 py-1.5 text-sm font-content text-(--muted) data-highlighted:text-(--text) data-checked:text-(--text)"
    />
  )
}
