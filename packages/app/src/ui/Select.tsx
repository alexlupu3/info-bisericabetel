import type { ComponentProps, ReactNode } from 'react'
import {
  Select,
  SelectContent as SelectContentPart,
  SelectItem as SelectItemPart,
  SelectTrigger,
  SelectValue,
} from '@ui-sdk/react/select'

/**
 * Single-choice list: ui-sdk behaviour (roles, keys, focus, placement) in the Betel look (ADR-035).
 * Pass the options to `items` on `Select` too, so the trigger knows its label before the list opens.
 */
export { Select, SelectTrigger, SelectValue }

export function SelectContent({ children, ...props }: Omit<ComponentProps<typeof SelectContentPart>, 'className' | 'children'> & {
  children: ReactNode
}) {
  return (
    <SelectContentPart align="start" sideOffset={4} {...props} className="ui-popup theme-overlay min-w-44">
      {children}
    </SelectContentPart>
  )
}

export function SelectItem(props: Omit<ComponentProps<typeof SelectItemPart>, 'className'>) {
  return (
    <SelectItemPart
      {...props}
      className="ui-option group/option flex items-center gap-2 px-4 py-2 text-xs tracking-widest uppercase text-(--muted) data-highlighted:text-(--text) data-selected:text-(--text)"
    />
  )
}
