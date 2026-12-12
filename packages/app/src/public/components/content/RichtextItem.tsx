import ReactMarkdown from 'react-markdown'
import { NO_H1 } from './markdown-components'
import type { ContentItem } from '../../api/client'
import SiteLabel, { useLabelSite, type SiteLabelRule } from './SiteLabel'
import SeriesNames from './SeriesNames'
import { displayTitle, useItemSeries } from '../../context/SeriesContext'

type RichtextData = { body: string; title?: string }

export default function RichtextItem({ item, showSiteLabel = false, siteLabelRule = 'hub', headingLevel = 2, collapsedTile = false }: {
  item: ContentItem
  showSiteLabel?: boolean
  siteLabelRule?: SiteLabelRule
  headingLevel?: 2 | 3
  /** In a collapsed phone deck right now: the series line is plain text (spec 10). */
  collapsedTile?: boolean
}) {
  const Heading = headingLevel === 3 ? 'h3' : 'h2'
  const d = item.data as RichtextData
  const series = useItemSeries(item)
  const labelSite = useLabelSite(item, siteLabelRule, showSiteLabel)

  // Expand isolated single newlines into paragraph breaks for markdown rendering.
  // Avoids lookbehind regex which is unsupported in Safari < 16.4.
  const body = d.body.replace(/\n+/g, match => match.length === 1 ? '\n\n' : match)

  // Series line under the title, or at the top without one (spec 10, FR-122).
  return (
    <article data-item-id={item.id} data-tile="text" className="theme-card pl-4 pr-4 py-3">
      {d.title && (
        <Heading className={`betel-title-bold text-lg leading-tight ${series.length ? 'mb-0' : 'mb-2'}`}>{displayTitle(d.title, series)}</Heading>
      )}
      <SeriesNames series={series} plain={collapsedTile} className="mb-3" />
      <SiteLabel site={labelSite} />
      <div className="prose-betel">
        <ReactMarkdown components={NO_H1}>{body}</ReactMarkdown>
      </div>
    </article>
  )
}
