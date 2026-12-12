import { Fragment } from 'react'
import { Link } from 'react-router-dom'
import { useLanguage } from '../../context/LanguageContext'
import type { RenderedSeries } from '../../context/SeriesContext'
import { UI_DEFAULTS, UI_KEYS } from '../../i18n/keys'

interface Props {
  /** From useItemSeries(): known names only, the open series page's one already left out. */
  series: RenderedSeries[]
  /**
   * Plain text instead of links: a tile of a collapsed phone deck (ADR-026), so tile gestures
   * keep their meaning. Keyed on the collapsed phone state, not on `previewTile`.
   */
  plain?: boolean
  /** Inside a media collar (no outer margins). */
  inCollar?: boolean
  className?: string
}

/**
 * The series line of an item (spec 10, FR-122, §6.4.1): each name a link to `/serie/<slug>`,
 * joined by a muted " · ", after a visually hidden "Serie:" label. A `<p>` beside the heading,
 * never inside it. Mirrored by render-snapshot.ts (ADR-022).
 */
export default function SeriesNames({ series, plain = false, inCollar = false, className = '' }: Props) {
  const { t } = useLanguage()
  if (series.length === 0) return null
  return (
    <p
      data-tile="series"
      data-testid="series-names"
      className={['betel-series', inCollar ? 'betel-collar-series' : '', className].filter(Boolean).join(' ')}
    >
      <span className="sr-only">{t(UI_KEYS.SERIES_LINE_LABEL, UI_DEFAULTS[UI_KEYS.SERIES_LINE_LABEL])} </span>
      {series.map((s, i) => (
        <Fragment key={s.slug}>
          {i > 0 && <span className="betel-series-sep"> · </span>}
          {plain
            ? <span className="betel-series-name">{s.name}</span>
            : <Link to={`/serie/${s.slug}`} className="betel-series-name betel-series-link">{s.name}</Link>}
        </Fragment>
      ))}
    </p>
  )
}
