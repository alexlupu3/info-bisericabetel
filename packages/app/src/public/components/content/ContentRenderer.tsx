import type { ContentItem } from '../../api/client'
import CardItem from './CardItem'
import RichtextItem from './RichtextItem'
import PosterItem from './PosterItem'
import VideoItem from './VideoItem'
import type { SiteLabelRule } from './SiteLabel'

interface Props {
  item: ContentItem
  accent: string
  cardVariant?: 'stacked' | 'horizontal'
  activeSite?: string | null
  /** Hub rule only: show the label of a single-site item in the all-sites view. */
  showSiteLabel?: boolean
  /** `hub` (default) or `resolved` (series and item pages: the item's single resolvable site). */
  siteLabelRule?: SiteLabelRule
  /** h2 at the feed root, h3 inside a group. */
  headingLevel?: 2 | 3
  /** First image of the page (eager, high priority). */
  eager?: boolean
  /** One of a group's hand tiles on phones (FR-098): adds the tile-only date cover / index. */
  previewTile?: boolean
  /** The deck is collapsed on a phone right now: series names render as plain text (spec 10). */
  collapsedTile?: boolean
}

export default function ContentRenderer({
  item, accent, cardVariant, activeSite = null, showSiteLabel = false, siteLabelRule = 'hub',
  headingLevel = 2, eager = false, previewTile = false, collapsedTile = false,
}: Props) {
  const label = { showSiteLabel, siteLabelRule, collapsedTile }
  switch (item.type) {
    case 'card':     return <CardItem item={item} accent={accent} variant={cardVariant} activeSite={activeSite} {...label} headingLevel={headingLevel} eager={eager} previewTile={previewTile} />
    case 'richtext': return <RichtextItem item={item} {...label} headingLevel={headingLevel} />
    case 'poster':   return <PosterItem item={item} activeSite={activeSite} {...label} eager={eager} />
    case 'video':    return <VideoItem item={item} {...label} headingLevel={headingLevel} />
    default:         return null
  }
}
