import { useEffect, useId, useRef } from 'react'
import { Plus, X } from 'lucide-react'
import { SERIES_PER_ITEM_MAX } from '@betel/shared'
import { Menu, MenuContent, MenuItem, MenuTrigger } from '../../../ui/Menu'
import { Tooltip } from '../../../ui/Tooltip'
import type { AdminSeries } from '../../api/client'
import { FIELD_HINT, FieldLabel } from '../ui/form'

function label(s: AdminSeries): string {
  return s.state === 'published' ? s.name : `${s.name} (ciornă)`
}

/**
 * "Serii" field of the content form (spec 10, FR-118): chosen series as removable chips
 * and an add menu listing every other series; it stops offering once two are chosen.
 */
export default function SeriesPicker({ value, series, onChange }: {
  value: string[]
  series: AdminSeries[]
  onChange: (ids: string[]) => void
}) {
  const addRef = useRef<HTMLButtonElement>(null)
  const lastRemoveRef = useRef<HTMLButtonElement>(null)
  const moveFocus = useRef(false)
  const hintId = useId()
  const full = value.length >= SERIES_PER_ITEM_MAX
  const options = series.filter(s => !value.includes(s.id))

  // Adding or removing a series can take away the button that had focus: once the new chips are
  // there, focus goes to the add button, or to the last chip's when no more can be added.
  useEffect(() => {
    if (!moveFocus.current) return
    moveFocus.current = false
    ;(addRef.current ?? lastRemoveRef.current)?.focus()
  }, [value])
  const change = (ids: string[]) => { moveFocus.current = true; onChange(ids) }

  return (
    <div data-testid="series-field">
      <FieldLabel note={`(cel mult ${SERIES_PER_ITEM_MAX})`}>Serii</FieldLabel>
      <div className="flex flex-wrap items-center gap-2">
        {value.map((id, i) => {
          const s = series.find(x => x.id === id)
          const text = s ? label(s) : 'Serie necunoscută'
          return (
            <span key={id} data-testid={`series-chip-${id}`}
              className="inline-flex items-center gap-1.5 pl-3 pr-1 min-h-10 bg-(--surface-2) text-xs font-content">
              {text}
              <Tooltip label={`Scoate din seria ${s?.name ?? ''}`.trim()}>
                <button type="button" ref={i === value.length - 1 ? lastRemoveRef : undefined}
                  onClick={() => change(value.filter(v => v !== id))}
                  data-testid={`series-chip-remove-${id}`}
                  aria-label={`Scoate din seria ${s?.name ?? ''}`.trim()}
                  className="inline-flex items-center justify-center size-8 text-(--muted) hover:text-(--danger) transition-colors">
                  <X size={12} aria-hidden="true" />
                </button>
              </Tooltip>
            </span>
          )
        })}
        {!full && (
          <Menu>
            <MenuTrigger ref={addRef} aria-describedby={hintId} data-testid="series-add-btn"
              className="inline-flex items-center gap-1 px-3 min-h-10 theme-secondary text-xs tracking-widest uppercase font-content
                         hover:bg-(--surface-3) hover:text-(--accent) transition-colors">
              <Plus size={12} aria-hidden="true" /> Adaugă serie
            </MenuTrigger>
            <MenuContent wide align="start" aria-label="Serii disponibile" data-testid="series-options">
              {options.length === 0 ? (
                // A disabled item, not plain text: it takes focus, so a screen reader reads it.
                <MenuItem plain disabled>
                  {series.length === 0 ? 'Nicio serie creată încă.' : 'Nicio altă serie.'}
                </MenuItem>
              ) : options.map(s => (
                <MenuItem key={s.id} plain data-testid={`series-option-${s.id}`} onSelect={() => change([...value, s.id])}>
                  {label(s)}
                </MenuItem>
              ))}
            </MenuContent>
          </Menu>
        )}
      </div>
      <p id={hintId} className={FIELD_HINT}>
        Elementul apare pe pagina fiecărei serii publicate, indiferent de locație.
        {full && <span data-testid="series-full-hint"> Ai ales numărul maxim de serii.</span>}
      </p>
    </div>
  )
}
