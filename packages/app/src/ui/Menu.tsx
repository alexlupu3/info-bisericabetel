import type { ComponentProps, ReactNode } from 'react'
import {
  Menu,
  MenuContent as MenuContentPart,
  MenuItem as MenuItemPart,
  MenuTrigger,
} from '@ui-sdk/react/menu'

/**
 * Action menu: ui-sdk behaviour (roles, keys, focus, placement) in the Betel look (ADR-035).
 * Public strings and Romanian admin copy stay with the caller.
 */
export { Menu, MenuTrigger }

export function MenuContent({ children, ...props }: Omit<ComponentProps<typeof MenuContentPart>, 'className' | 'children'> & {
  children: ReactNode
}) {
  return (
    <MenuContentPart align="end" sideOffset={4} {...props} className="ui-popup theme-overlay min-w-30">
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

export function MenuItem({ tone = 'default', ...props }: Omit<ComponentProps<typeof MenuItemPart>, 'className' | 'destructive'> & {
  tone?: keyof typeof TONES
}) {
  return (
    <MenuItemPart
      {...props}
      destructive={tone === 'danger'}
      className={`ui-option px-4 py-2 text-xs font-content tracking-widest uppercase ${TONES[tone]}`}
    />
  )
}
