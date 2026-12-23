import type { CSSProperties } from 'react'
import ReactMarkdown from 'react-markdown'
import { accentShadeVars, itemWhen, readLocation, tileDate, tileTint } from '@betel/shared'
import type { ContentItem } from '../../api/client'
import SiteLabel, { useLabelSite, type SiteLabelRule } from './SiteLabel'
import SeriesNames from './SeriesNames'
import FeedImage from './FeedImage'
import EventLocation from './EventLocation'
import { CalendarIcon, META_ROW_CLASS } from './meta-icons'
import { track } from '../../api/track'
import { useLanguage } from '../../context/LanguageContext'
import { useSites } from '../../context/SitesContext'
import { displayTitle, useItemSeries } from '../../context/SeriesContext'

type CardData = {
  title: string
  description?: string
  thumbnail?: string
  startDate?: string
  date?: string       // legacy field — new cards use startDate
  endDate?: string
  startTime?: string  // HH:mm, Romania wall clock; single-day events only (BR-035)
  location?: string   // free-text venue, ≤ 70 characters (BR-050)
  link?: string
  cta?: string
  siteLinks?: Record<string, string>
}

function ExternalLinkIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M3 13L13 3M13 3H6M13 3V10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  )
}

export default function CardItem({
  item,
  accent: _accent,
  variant = 'stacked',
  activeSite = null,
  showSiteLabel = false,
  siteLabelRule = 'hub',
  headingLevel = 2,
  eager = false,
  previewTile = false,
  collapsedTile = false,
}: {
  item: ContentItem
  accent: string
  variant?: 'stacked' | 'horizontal'
  activeSite?: string | null
  showSiteLabel?: boolean
  siteLabelRule?: SiteLabelRule
  /** h2 at the feed root, h3 inside a group (FR-072: no skipped heading levels). */
  headingLevel?: 2 | 3
  /** First image of the page: loaded eagerly with high priority (LCP). */
  eager?: boolean
  /** A hand tile on phones (FR-098): renders the date cover / corner index, shown only in the hand. */
  previewTile?: boolean
  /** In a collapsed phone deck right now: the series line is plain text (spec 10, ADR-026). */
  collapsedTile?: boolean
}) {
  const d = item.data as CardData
  const resolvedLink = (activeSite && d.siteLinks?.[activeSite]) || d.link
  const { dateLocale } = useLanguage()
  const allSites = useSites()
  const series = useItemSeries(item)
  const labelSite = useLabelSite(item, siteLabelRule, showSiteLabel)
  // Same date line as the server-rendered snapshot (spec 03): text + ISO for <time> (spec 04).
  const when = itemWhen(item.data, dateLocale)
  const location = readLocation(item.data)
  const Heading = headingLevel === 3 ? 'h3' : 'h2'
  const horizontal = variant === 'horizontal'
  // Hand tile without an image: a decorative date cover (the date row says it in words).
  const tile = previewTile && !d.thumbnail ? tileDate(item.data, dateLocale) : null
  const tint = tile ? tileTint(item.sites, allSites) : null
  const title = displayTitle(d.title ?? '', series)
  const arrow = !!resolvedLink && !d.cta
  // Without an image the card opens with a rule in the page's accent, or its labelled site's own.
  const ownShade = !d.thumbnail && labelSite ? accentShadeVars(labelSite.accent) as CSSProperties : undefined

  // Reading order (spec 10, FR-122): title → series → location → date · time → site label →
  // description → CTA / link arrow. Keep in sync with render-snapshot.ts (ADR-022).
  const locationRow = (
    <EventLocation location={location} className={when ? 'mb-1' : 'mb-2'} />
  )

  const dateLine = when && (
    <p data-tile="meta" className={`${META_ROW_CLASS} mb-2`}>
      <CalendarIcon />
      {when.dateTime ? <time dateTime={when.dateTime}>{when.text}</time> : <span>{when.text}</span>}
    </p>
  )

  const cta = resolvedLink && d.cta && (
    <span data-tile="hide" className="self-start inline-block px-4 py-2 text-xs tracking-widest uppercase font-content theme-secondary text-(--text)">
      {d.cta}
    </span>
  )

  // Padding: the corner arrow (12–28 px from the bottom) never touches the last row.
  const bodyClass = horizontal
    ? `p-5 flex flex-col justify-between flex-1 gap-3${arrow ? ' pb-8' : ''}`
    : `p-4${arrow ? ' pb-6' : ''}`

  return (
    <article
      data-item-id={item.id}
      className={[
        'relative theme-card bg-(--surface) overflow-hidden',
        horizontal ? 'flex flex-col sm:flex-row sm:items-start' : '',
        resolvedLink ? 'betel-card-link' : '',
        d.thumbnail ? '' : 'betel-card-ruled',
        ownShade ? 'accent-scope' : '',
      ].filter(Boolean).join(' ')}
      style={ownShade}
    >
      {d.thumbnail && (
        <div className={`relative aspect-video overflow-hidden bg-(--surface)${horizontal ? ' sm:w-1/2 shrink-0' : ''}`}>
          <FeedImage src={d.thumbnail} alt="" width={1600} height={900} eager={eager} className="w-full h-full object-cover" />
        </div>
      )}
      {!d.thumbnail && tile && (
        // Day over the full month, on a washed gradient tinted by the item's own site (or neutral).
        <div
          data-tile="cover"
          aria-hidden="true"
          hidden
          style={tint ? { '--tile-tint': tint } as CSSProperties : undefined}
        >
          <span className="betel-title-bold">{tile.day}</span>
          <span className="betel-title-condensed">{tile.month}</span>
        </div>
      )}
      <div className={bodyClass}>
        <div>
          <Heading data-tile="title" className={`betel-title-bold ${d.thumbnail ? 'text-xl' : 'text-2xl'} leading-tight ${series.length ? 'mb-0' : 'mb-2'}`}>
            {resolvedLink ? (
              // The card's link, stretched over the whole card (::after); the series links sit above it.
              <a
                href={resolvedLink}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => track('link_click', activeSite, item.id, resolvedLink)}
                className="betel-stretched-link"
              >
                {title}
              </a>
            ) : title}
          </Heading>
          <SeriesNames series={series} plain={collapsedTile} className="mb-3" />
          {locationRow}
          {dateLine}
          <SiteLabel site={labelSite} />
          {d.description && (
            <div data-tile="desc" className={`font-content text-sm text-(--muted) leading-relaxed prose prose-sm max-w-none${horizontal ? '' : ' mb-4'}`}>
              <ReactMarkdown>{d.description}</ReactMarkdown>
            </div>
          )}
        </div>
        {cta}
      </div>
      {arrow && (
        <span data-tile="hide" className="betel-card-arrow absolute bottom-3 right-3 text-(--muted) transition-colors duration-200" aria-hidden="true">
          <ExternalLinkIcon />
        </span>
      )}
    </article>
  )
}
