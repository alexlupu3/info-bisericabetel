import type { ContentItem } from '../../api/client'
import { useLabelSite, type SiteLabelRule } from './SiteLabel'
import MediaCollar, { hasCollar } from './MediaCollar'
import { displayTitle, useItemSeries } from '../../context/SeriesContext'

type VideoData = { url?: string; youtubeId?: string; title?: string }

function extractYoutubeId(raw: string | undefined): string | null {
  if (!raw) return null
  const match = raw.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/
  )
  return match?.[1] ?? (raw.length === 11 ? raw : null)
}

/**
 * A video: its optional title above the player, then the player and, with a series or a site
 * label, the collar under it, both in one frame (spec 10, §6.4.1). Keep in sync with
 * render-snapshot.ts (ADR-022).
 */
export default function VideoItem({ item, showSiteLabel = false, siteLabelRule = 'hub', headingLevel = 2, collapsedTile = false }: {
  item: ContentItem
  showSiteLabel?: boolean
  siteLabelRule?: SiteLabelRule
  headingLevel?: 2 | 3
  /** In a collapsed phone deck right now: the collar's series are plain text (spec 10). */
  collapsedTile?: boolean
}) {
  const Heading = headingLevel === 3 ? 'h3' : 'h2'
  const d = item.data as VideoData
  const videoId = extractYoutubeId(d.url ?? d.youtubeId)
  const series = useItemSeries(item)
  const site = useLabelSite(item, siteLabelRule, showSiteLabel)

  if (!videoId) return null

  const player = (
    <div className="relative w-full aspect-video bg-[var(--surface)]">
      <iframe
        src={`https://www.youtube.com/embed/${videoId}`}
        title={d.title ?? 'Video'}
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        allowFullScreen
        className="absolute inset-0 w-full h-full"
        loading="lazy"
      />
    </div>
  )

  return (
    <article data-item-id={item.id} data-tile="text">
      {d.title && (
        <Heading className="betel-title-bold text-lg leading-tight mb-2">{displayTitle(d.title, series)}</Heading>
      )}
      {/* One wrapper in both states: the collar can appear after the series names load, and
          re-parenting the iframe would reload the player mid-playback. */}
      <div className={hasCollar(series, site) ? 'theme-card betel-media-frame' : undefined}>
        {player}
        <MediaCollar series={series} site={site} plainSeries={collapsedTile} />
      </div>
    </article>
  )
}
