import { useEffect, useState, type ReactElement } from 'react'
import {
  createTooltipController,
  Tooltip as TooltipRoot,
  TooltipContent,
  TooltipTrigger,
} from '@ui-sdk/react/tooltip'

/** How long the pointer rests before a tooltip opens. Keyboard focus opens it at once. */
const DELAY = 400

type TriggerProps = { 'aria-label'?: string; disabled?: boolean }

/**
 * Hint for one button, on hover and keyboard focus: ui-sdk behaviour in the Betel look (ADR-035).
 * The button keeps its own element and `aria-label`. A label equal to that name is not read twice;
 * any other label is read as a description. A disabled button shows no tooltip.
 *
 * Touch screens never see it, so it must not hold the only copy of something. `toggleable` also
 * opens it by tap or press, for an info button whose only job is the hint.
 */
export function Tooltip({ label, children, side, toggleable, testId }: {
  label: string
  children: ReactElement<TriggerProps>
  side?: 'top' | 'right' | 'bottom' | 'left'
  toggleable?: boolean
  testId?: string
}) {
  const [controller] = useState(() => createTooltipController())
  const [open, setOpen] = useState(false)

  // The focus may be elsewhere, e.g. in a field while the pointer rests on a button. A dialog or
  // the Markdown editor would then take Escape first, so an open tooltip catches it before them.
  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing) return
      event.preventDefault()
      event.stopPropagation()
      controller.close({ reason: 'escape-key', event })
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [open, controller])

  return (
    <TooltipRoot
      controller={controller}
      delay={DELAY}
      disabled={children.props.disabled}
      toggleable={toggleable}
      type={children.props['aria-label'] === label ? 'label' : 'description'}
      onOpenChange={setOpen}
    >
      <TooltipTrigger render={children} />
      <TooltipContent
        side={side}
        sideOffset={6}
        data-testid={testId}
        className="ui-popup theme-overlay max-w-60 text-xs font-content font-normal normal-case tracking-normal text-left whitespace-normal"
      >
        {/* `.ui-popup` sets the popup's own padding. */}
        <span className="block px-3 py-1">{label}</span>
      </TooltipContent>
    </TooltipRoot>
  )
}
