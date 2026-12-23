import { useEffect, useId, useRef, useState } from 'react'
import { Plus, X } from 'lucide-react'
import { SERIES_PER_ITEM_MAX } from '@betel/shared'
import { Tooltip } from '../../../ui/Tooltip'
import type { AdminSeries } from '../../api/client'

function label(s: AdminSeries): string {
  return s.state === 'published' ? s.name : `${s.name} (ciornă)`
}

/**
 * "Serii" field of the content form (spec 10, FR-118): chosen series as removable chips
 * and an add popover listing every other series; it stops offering once two are chosen.
 */
export default function SeriesPicker({ value, series, onChange }: {
  value: string[]
  series: AdminSeries[]
  onChange: (ids: string[]) => void
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const listId = useId()
  const hintId = useId()
  const full = value.length >= SERIES_PER_ITEM_MAX
  const options = series.filter(s => !value.includes(s.id))

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])
  useEffect(() => { if (full) setOpen(false) }, [full])

  const add = (id: string) => { onChange([...value, id]); setOpen(false) }

  return (
    <div data-testid="series-field">
      <span className="block text-xs tracking-widest uppercase text-(--muted) font-content mb-2">
        Serii <span className="normal-case">(cel mult {SERIES_PER_ITEM_MAX})</span>
      </span>
      <div ref={ref} className="relative flex flex-wrap items-center gap-2" aria-describedby={hintId}
        onKeyDown={e => {
          // Esc closes the popover only, not the dialog around it.
          if (e.key !== 'Escape' || !open) return
          e.preventDefault(); e.stopPropagation(); setOpen(false)
        }}>
        {value.map(id => {
          const s = series.find(x => x.id === id)
          const text = s ? label(s) : 'Serie necunoscută'
          return (
            <span key={id} data-testid={`series-chip-${id}`}
              className="inline-flex items-center gap-1.5 pl-3 pr-1 py-1 bg-(--surface-2) text-xs font-content">
              {text}
              <Tooltip label={`Scoate din seria ${s?.name ?? ''}`.trim()}>
                <button type="button" onClick={() => onChange(value.filter(v => v !== id))}
                  data-testid={`series-chip-remove-${id}`}
                  aria-label={`Scoate din seria ${s?.name ?? ''}`.trim()}
                  className="p-0.5 text-(--muted) hover:text-(--danger) transition-colors">
                  <X size={12} aria-hidden="true" />
                </button>
              </Tooltip>
            </span>
          )
        })}
        {!full && (
          <button type="button" onClick={() => setOpen(o => !o)}
            aria-expanded={open} aria-controls={open ? listId : undefined}
            data-testid="series-add-btn"
            className="inline-flex items-center gap-1 px-3 py-1 theme-secondary text-xs tracking-widest uppercase font-content
                       hover:bg-(--surface-3) hover:text-(--accent) transition-colors">
            <Plus size={12} aria-hidden="true" /> Adaugă serie
          </button>
        )}
        {open && (
          <div id={listId} role="listbox" aria-label="Serii disponibile" data-testid="series-options"
            className="absolute left-0 top-full mt-1 z-50 min-w-[220px] max-h-64 overflow-auto theme-overlay py-1">
            {options.length === 0 ? (
              <p className="px-4 py-2 text-xs font-content text-(--muted)">
                {series.length === 0 ? 'Nicio serie creată încă.' : 'Nicio altă serie.'}
              </p>
            ) : options.map(s => (
              <button key={s.id} type="button" role="option" aria-selected={false}
                onClick={() => add(s.id)}
                data-testid={`series-option-${s.id}`}
                className="w-full text-left px-4 py-2 text-sm font-content hover:bg-(--surface-2) transition-colors">
                {label(s)}
              </button>
            ))}
          </div>
        )}
      </div>
      <p id={hintId} className="mt-1 text-xs text-(--muted) font-content">
        Elementul apare pe pagina fiecărei serii publicate, indiferent de locație.
        {full && <span data-testid="series-full-hint"> Ai ales numărul maxim de serii.</span>}
      </p>
    </div>
  )
}
