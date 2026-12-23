import { Children, type ReactNode } from 'react'
import { isItemPast } from '../../../content-expiry'
import type { ContentItem, Site } from '../../api/client'
import { countLabel, stateLabel } from '../../labels'
import SiteNames from './SiteNames'
import { stateColor } from './list-model'

/** The quiet second line of a row or group header: facts separated by "·", then the sites. It wraps. */
function MetaLine({ children, sites, testId }: { children: ReactNode; sites: ReactNode; testId?: string }) {
  const parts = Children.toArray(children)
  return (
    <div data-testid={testId} className="admin-row-meta flex flex-wrap items-center gap-x-2 text-[0.8125rem] leading-5 font-content text-(--muted)">
      {parts.map((part, i) => (
        <span key={i} className="inline-flex items-center gap-2">
          {part}
          {(i < parts.length - 1 || sites) && <span aria-hidden="true">·</span>}
        </span>
      ))}
      {sites}
    </div>
  )
}

/** "Publicat · Expirat · ● Centru ● Vest" */
export function ItemMeta({ item, availableSites }: { item: ContentItem; availableSites: Site[] }) {
  const hasSites = item.exclusiveSite !== null || item.sites.length > 0
  return (
    <MetaLine
      sites={hasSites && <SiteNames sites={item.sites} exclusiveSite={item.exclusiveSite} availableSites={availableSites} />}
    >
      <span data-testid={`content-state-${item.id}`} className={stateColor(item.state)}>{stateLabel(item.state)}</span>
      {isItemPast(item) && (
        <span data-testid={`past-badge-${item.id}`} title="Conținut din trecut" className="text-(--warning)">Expirat</span>
      )}
    </MetaLine>
  )
}

/** "2 elemente · 1 ciornă · ● Centru" */
export function GroupMeta({ id, items, sites, availableSites }: { id: string; items: ContentItem[]; sites: string[]; availableSites: Site[] }) {
  const drafts = items.filter(i => i.state === 'draft').length
  return (
    <MetaLine
      testId={`group-summary-${id}`}
      sites={sites.length > 0 && <SiteNames sites={sites} exclusiveSite={null} availableSites={availableSites} />}
    >
      <span>{countLabel(items.length, 'element', 'elemente')}</span>
      {drafts > 0 && <span>{countLabel(drafts, 'ciornă', 'ciorne')}</span>}
    </MetaLine>
  )
}
