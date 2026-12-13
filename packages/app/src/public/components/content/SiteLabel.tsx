import { accentShadeVars, itemSiteSlug, type Site } from '@betel/shared'
import type { CSSProperties } from 'react'
import { useSites } from '../../context/SitesContext'
import type { ContentItem } from '../../api/client'

/**
 * Which rule decides an item's site label:
 *  - `hub`: today's hub rule — only in the all-sites view, for an item scoped to exactly one site;
 *  - `resolved`: series and item pages (spec 10, §6.4) — the item's single resolvable site
 *    (`resolveItemSite(item, null, sites)`: its exclusive site, else its single `sites[]` entry).
 */
export type SiteLabelRule = 'hub' | 'resolved'

/** The site named by an item's label under `rule`, or null for no label. */
export function useLabelSite(item: Pick<ContentItem, 'sites' | 'exclusiveSite'>, rule: SiteLabelRule, showInAllSites: boolean): Site | null {
  const allSites = useSites()
  const slug = rule === 'resolved'
    ? itemSiteSlug(item)
    : showInAllSites && item.sites.length === 1 ? item.sites[0] : null
  return slug ? allSites.find(s => s.slug === slug) ?? null : null
}

interface Props {
  /** The site to name; nothing is rendered without one. */
  site: Site | null
  /** Inside a media collar the label carries no margins of its own. */
  inCollar?: boolean
}

/** A bold label with the site name in its accent colour (the readable ink shade, ADR-033). */
export default function SiteLabel({ site, inCollar = false }: Props) {
  if (!site) return null
  return (
    <div className={inCollar ? 'betel-collar-site' : 'flex flex-wrap gap-x-2 gap-y-0.5 -mt-1 mb-3'} data-testid="site-label">
      <span className="accent-scope text-sm font-bold font-content text-(--accent-ink)" style={accentShadeVars(site.accent) as CSSProperties}>
        {site.name}
      </span>
    </div>
  )
}
