import { useMemo, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { foldText, SERIES_FEATURED_MAX } from '@betel/shared'
import { isItemPast } from '../../../content-expiry'
import { formatCalendarDay } from '../../../dates'
import { Tooltip } from '../../../ui/Tooltip'
import { api, type ContentItem } from '../../api/client'
import { stateLabel, typeLabel } from '../../labels'
import { rowName } from '../content/list-model'
import { FIELD, FIELD_HINT, FieldLabel } from '../ui/form'

const RESULTS_MAX = 8

/** Its last day is over (`expiresAt` aside): it left the page for good. */
const hasEnded = (item: ContentItem) => isItemPast({ data: item.data, expiresAt: null })

/** "Card · 12 mai 2027 · ciornă" */
function details(item: ContentItem): string {
  const start = item.data.startDate
  return [
    typeLabel(item.type),
    typeof start === 'string' && /^\d{4}-\d{2}-\d{2}/.test(start)
      ? formatCalendarDay(start, 'ro-RO', { day: 'numeric', month: 'long', year: 'numeric' })
      : null,
    item.state === 'published' ? null : stateLabel(item.state).toLowerCase(),
    isItemPast(item) ? 'expirat' : null,
  ].filter(Boolean).join(' · ')
}

/**
 * "Recomandate" of the series form (FR-143): items of any type from outside the series. The chosen
 * ones are always listed, because an item without a date stays on the page until it is removed.
 */
export default function FeaturedPicker({ value, onChange, seriesId }: {
  value: string[]
  onChange: (ids: string[]) => void
  /** Absent while the series is being created: nothing belongs to it yet. */
  seriesId?: string
}) {
  const [query, setQuery] = useState('')
  const searchRef = useRef<HTMLInputElement>(null)
  const { data, isError } = useQuery({ queryKey: ['admin-content'], queryFn: api.content.list })

  // Items of the series show as its own (FR-144); a deleted one is in no list. The API drops both on save.
  const outside = useMemo(
    () => (data?.items ?? []).filter(i => !seriesId || !(i.seriesIds ?? []).includes(seriesId)),
    [data, seriesId])
  const chosen = outside.filter(i => value.includes(i.id))
  const full = chosen.filter(i => !hasEnded(i)).length >= SERIES_FEATURED_MAX

  const needle = foldText(query.trim())
  const matches = needle
    ? outside.filter(i => !value.includes(i.id) && !isItemPast(i) && foldText(rowName(i)).includes(needle))
    : []
  // The pressed button disappears with its row, so focus goes back to the search field.
  const change = (ids: string[]) => { onChange(ids); searchRef.current?.focus() }

  return (
    <div data-testid="series-featured">
      <FieldLabel htmlFor="series-featured-search" note={`(cel mult ${SERIES_FEATURED_MAX})`}>Recomandate</FieldLabel>
      <p id="series-featured-hint" className={`${FIELD_HINT} mt-0 mb-2`}>
        Apar pe pagina seriei, fără să facă parte din ea. Un eveniment dispare după ce se încheie; un element fără dată rămâne până îl scoți.
      </p>

      {chosen.length > 0 && (
        <ul className="mb-2 space-y-1">
          {chosen.map(item => (
            <li key={item.id} data-testid={`series-featured-item-${item.id}`}
              className="flex items-center gap-2 pl-3 min-h-10 bg-(--surface-2) font-content">
              <ItemText item={item} />
              <Tooltip label={`Scoate ${rowName(item)}`}>
                <button type="button" onClick={() => change(value.filter(id => id !== item.id))}
                  aria-label={`Scoate ${rowName(item)}`} data-testid={`series-featured-remove-${item.id}`}
                  className="shrink-0 size-10 inline-flex items-center justify-center text-(--muted) hover:text-(--danger) transition-colors">
                  <X size={14} aria-hidden="true" />
                </button>
              </Tooltip>
            </li>
          ))}
        </ul>
      )}

      <input id="series-featured-search" ref={searchRef} type="search" value={query} autoComplete="off"
        onChange={e => setQuery(e.target.value)}
        placeholder="Caută după titlu" aria-describedby="series-featured-hint"
        data-testid="series-featured-search" className={FIELD} />
      <p role="status" className={`${FIELD_HINT} empty:hidden`} data-testid="series-featured-status">
        {isError ? 'Conținutul nu a putut fi încărcat.'
          : full ? `Ai ales deja ${SERIES_FEATURED_MAX} elemente. Scoate unul ca să adaugi altul.`
          : needle && data && matches.length === 0 ? 'Niciun rezultat.'
          : matches.length > RESULTS_MAX ? `Primele ${RESULTS_MAX} din ${matches.length}. Scrie mai mult din titlu.`
          : ''}
      </p>
      {!full && matches.length > 0 && (
        <ul className="mt-1 space-y-1" data-testid="series-featured-results">
          {matches.slice(0, RESULTS_MAX).map(item => (
            <li key={item.id} className="flex items-center gap-2 pl-3 min-h-10 font-content">
              <ItemText item={item} />
              <button type="button" onClick={() => change([...value, item.id])}
                aria-label={`Adaugă ${rowName(item)}`} data-testid={`series-featured-add-${item.id}`}
                className="shrink-0 px-3 min-h-10 theme-secondary text-xs tracking-widest uppercase transition-colors">
                Adaugă
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function ItemText({ item }: { item: ContentItem }) {
  return (
    <span className="flex-1 min-w-0 py-1.5">
      <span className="block text-sm text-(--text) wrap-break-word">{rowName(item)}</span>
      <span className="block text-xs text-(--muted)">{details(item)}</span>
    </span>
  )
}
