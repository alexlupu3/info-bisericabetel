import type { CSSProperties } from 'react'
import { accentShadeVars, type Site } from '@betel/shared'
import type { RenderedSeries } from '../../context/SeriesContext'
import SeriesNames from './SeriesNames'
import SiteLabel from './SiteLabel'

/**
 * The collar of a poster or video (spec 10, FR-122, §6.4.1): a flush band on the bottom edge
 * of the media, inside the item's frame, with the series on the left and the site label on
 * the right (stacking when they do not fit); with a site, an 8px bar in its accent (ink shade) on the left edge. Renders nothing when there is neither — the
 * caller then drops the frame too. Mirrored by render-snapshot.ts (ADR-022).
 */
export default function MediaCollar({ series, site, plainSeries = false }: {
  series: RenderedSeries[]
  site: Site | null
  plainSeries?: boolean
}) {
  if (series.length === 0 && !site) return null
  return (
    <div
      className={site ? 'betel-collar betel-collar-accented accent-scope' : 'betel-collar'}
      data-testid="media-collar"
      data-collar={series.length && site ? 'both' : series.length ? 'series' : 'site'}
      // The site's accent: an 8px bar on the collar's left edge (only with a site).
      style={site ? (accentShadeVars(site.accent) as CSSProperties) : undefined}
    >
      <SeriesNames series={series} plain={plainSeries} inCollar />
      <SiteLabel site={site} inCollar />
    </div>
  )
}

/** True when an item gets a collar (and so a frame). */
export function hasCollar(series: RenderedSeries[], site: Site | null): boolean {
  return series.length > 0 || !!site
}
