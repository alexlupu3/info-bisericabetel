import type { ComponentProps } from 'react'
import { Switch as SwitchRoot, SwitchThumb } from '@ui-sdk/react/switch'

/**
 * On/off switch: ui-sdk behaviour in the Betel look (ADR-035). Give it a stable `aria-label`: the
 * name says what the setting is, `aria-checked` says whether it is on.
 * On phones and touch screens it answers to a 40 px square around it.
 * Both states clear 3:1 (FR-132): on = --success track, off = --muted edge and knob.
 */
export function Switch({ onKeyDown, ...props }: Omit<ComponentProps<typeof SwitchRoot>, 'className' | 'children' | 'checked' | 'onCheckedChange' | 'aria-label'> & {
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  'aria-label': string
}) {
  return (
    // Positioned, so the hidden native checkbox ui-sdk adds stays next to its button.
    <span className="relative inline-flex shrink-0">
      <SwitchRoot
        {...props}
        onKeyDown={e => {
          onKeyDown?.(e)
          // ui-sdk only toggles on Space; ours also toggles on Enter, like any button (FR-136).
          if (e.key !== 'Enter' || e.defaultPrevented) return
          e.preventDefault()
          if (!e.repeat) e.currentTarget.click()
        }}
        className="relative inline-flex h-5 w-9 p-0.5 shrink-0 rounded-full cursor-pointer transition-colors duration-200
          bg-(--surface-2) shadow-[inset_0_0_0_1px_var(--muted)] data-checked:bg-(--success) data-checked:shadow-none
          max-sm:after:absolute max-sm:after:-inset-x-0.5 max-sm:after:-inset-y-2.5
          pointer-coarse:after:absolute pointer-coarse:after:-inset-x-0.5 pointer-coarse:after:-inset-y-2.5"
      >
        <SwitchThumb
          className="inline-block h-4 w-4 transform rounded-full shadow transition-transform duration-200
            translate-x-0 bg-(--muted) data-checked:translate-x-4 data-checked:bg-(--surface)"
        />
      </SwitchRoot>
    </span>
  )
}
