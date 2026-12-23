// The data a server-rendered public page is built from (spec 03 §6.3), and the
// pure rules that derive it: feed grouping and Event eligibility (§6.2.3).
// No database access here, so renderers and tests can build a model from fixtures.

import type { Language, PublicSeries, Site } from '@betel/shared'
import { itemDisplayTitle, itemSiteSlug } from '@betel/shared'
import { selectUpcomingEvents } from '../upcoming-events.js'
import type { SeoConfig } from './organization.js'
import type { OgImage } from '../og-image.js'

/** A `sites` row as GET /api/sites returns it. */
export type PublicSite = Site & { createdAt?: string | Date }

/** An item as GET /api/content returns it. */
export interface FeedItem {
  id: string
  type: string
  state: string
  sites: string[]
  exclusiveSite: string | null
  orderPosition: number
  groupId: string | null
  groupTitle: string | null
  /** Leads the group's phone preview (FR-097); absent reads as false. */
  pinnedInGroup?: boolean
  /** The group's section-preview switch; absent or null reads as on. */
  groupPreview?: boolean | null
  expiresAt: string | Date | null
  data: Record<string, unknown>
  createdAt: string | Date
  updatedAt: string | Date
  /** Slugs of the item's published series (spec 10, FR-120); absent reads as none. */
  series?: string[]
}

export type PageKind = 'hub' | 'site' | 'item' | 'series' | 'not-found' | 'gone'

/**
 * The three lists of a series page (BR-066, BR-071): upcoming events, featured items from outside
 * the series, then its other visible items.
 */
export interface SeriesContent {
  events: FeedItem[]
  featured: FeedItem[]
  items: FeedItem[]
}

/** An item that is marked up as a schema.org Event, with the site it takes place at. */
export interface EventEntry {
  item: FeedItem
  site: PublicSite
}

export interface PageModel {
  kind: PageKind
  /** Request path without query string, e.g. "/", "/centru", "/i/<uuid>". */
  path: string
  status: number
  baseUrl: string
  /** Default language code (`languages.is_default`), used for <html lang>. */
  lang: string
  config: SeoConfig
  sites: PublicSite[]
  languages: Language[]
  /** The site of a site page, or the resolved site of an item page; null otherwise. */
  site: PublicSite | null
  /** Feed of a hub page (display order); empty on other pages. */
  items: FeedItem[]
  /** The item of an item page. */
  item: FeedItem | null
  /** Eligible events (§6.2.3): ItemList entries on hub pages, the Event on an item page. */
  events: EventEntry[]
  /** Crawler-safe share image of an item or series page (spec 06 FR-087); null when there is no upload. */
  shareImage: OgImage | null
  /** The series of a series page (spec 10); null otherwise. */
  series: PublicSeries | null
  /** The lists of a series page (`items` then holds the series' own, events first); null otherwise. */
  seriesContent: SeriesContent | null
  /** Published slug → name for the series named on the rendered items (and the page's own series). */
  seriesNames: Record<string, string>
  /** True for a not-found model of a `/serie/:slug` path (series wording instead of the item's). */
  seriesNotFound: boolean
}

const CALENDAR_DAY = /^\d{4}-\d{2}-\d{2}$/

/**
 * Which site an item takes place at (§6.2.3): its exclusive site; else the site page
 * being rendered; else the single entry of its `sites[]` surfacing hint; else none.
 */
export function resolveItemSite(item: FeedItem, pageSite: PublicSite | null, sites: PublicSite[]): PublicSite | null {
  const bySlug = (slug: string) => sites.find(s => s.slug === slug) ?? null
  if (item.exclusiveSite) return bySlug(item.exclusiveSite)
  if (pageSite) return pageSite
  const own = itemSiteSlug(item)
  return own ? bySlug(own) : null
}

/**
 * BR-030: a visible Card with a valid `data.startDate`, a title, and exactly one
 * resolvable site is an Event. Richtext/Poster/Video items never are.
 */
export function eventSiteFor(item: FeedItem, pageSite: PublicSite | null, sites: PublicSite[]): PublicSite | null {
  if (item.type !== 'card') return null
  const start = item.data.startDate
  if (typeof start !== 'string' || !CALENDAR_DAY.test(start)) return null
  if (!itemDisplayTitle(item)) return null
  return resolveItemSite(item, pageSite, sites)
}

/** Eligible events among visible items, chronological (spec 02's selectUpcomingEvents). */
export function selectEvents(items: FeedItem[], pageSite: PublicSite | null, sites: PublicSite[], limit?: number): EventEntry[] {
  const entries: EventEntry[] = []
  for (const item of selectUpcomingEvents(items, limit)) {
    const site = eventSiteFor(item, pageSite, sites)
    if (site) entries.push({ item, site })
  }
  return entries
}

export type FeedBlock =
  | { kind: 'group'; groupId: string; title: string; items: FeedItem[]; preview: boolean }
  | { kind: 'item'; item: FeedItem }

/**
 * Collapses items into blocks exactly like the SPA's HomePage `Feed`: an item with a
 * group pulls every item of that group (in order) into one block.
 */
export function groupFeed(items: FeedItem[]): FeedBlock[] {
  const blocks: FeedBlock[] = []
  let i = 0
  while (i < items.length) {
    const item = items[i]
    if (item.groupId) {
      const groupItems = items.filter(it => it.groupId === item.groupId)
      blocks.push({ kind: 'group', groupId: item.groupId, title: item.groupTitle ?? '', items: groupItems, preview: item.groupPreview !== false })
      i += groupItems.length
    } else {
      blocks.push({ kind: 'item', item })
      i++
    }
  }
  return blocks
}

export interface PageModelInput {
  kind: PageKind
  path: string
  status?: number
  baseUrl: string
  config: SeoConfig
  sites: PublicSite[]
  languages: Language[]
  /** Site page slug (kind 'site'). */
  siteSlug?: string | null
  items?: FeedItem[]
  item?: FeedItem | null
  /** The item's or series cover's `/uploads/og/` derivative, resolved by page-data.ts. */
  shareImage?: OgImage | null
  /** Kind 'series': the series and its lists. */
  series?: PublicSeries | null
  seriesContent?: SeriesContent | null
  /** Published slug → translated name (every published series is fine; it is narrowed to the page). */
  seriesNames?: Record<string, string>
}

/** The slug → name map narrowed to the series named on `items` (plus `extra`). */
export function pageSeriesNames(all: Record<string, string>, items: FeedItem[], extra: string[] = []): Record<string, string> {
  const out: Record<string, string> = {}
  const add = (slug: string) => { if (typeof all[slug] === 'string') out[slug] = all[slug] }
  for (const item of items) for (const slug of item.series ?? []) add(slug)
  extra.forEach(add)
  return out
}

export function buildPageModel(input: PageModelInput): PageModel {
  const lang = input.languages.find(l => l.isDefault)?.code ?? 'ro'
  const pageSite = input.kind === 'site' && input.siteSlug
    ? input.sites.find(s => s.slug === input.siteSlug) ?? null
    : null
  const base = {
    kind: input.kind,
    path: input.path,
    baseUrl: input.baseUrl,
    lang,
    config: input.config,
    sites: input.sites,
    languages: input.languages,
    seriesNotFound: false,
  }
  const allNames = input.seriesNames ?? {}
  const noSeries = { series: null, seriesContent: null }

  if (input.kind === 'series' && input.series && input.seriesContent) {
    const { events, featured, items } = input.seriesContent
    const all = [...events, ...items]
    return {
      ...base, status: input.status ?? 200, site: null, items: all, item: null,
      // FR-124: subEvent lists only the BR-030-eligible events of the upcoming list, site resolved with no page site.
      // Uncapped like the series API's own list, so the client and the snapshot agree.
      events: selectEvents(events, null, input.sites, Number.POSITIVE_INFINITY),
      shareImage: input.shareImage ?? null,
      series: input.series,
      seriesContent: { events, featured, items },
      // Featured items are named too, but stay out of `items` and `events` (BR-072).
      seriesNames: pageSeriesNames(allNames, [...all, ...featured], [input.series.slug]),
    }
  }

  if (input.kind === 'item' && input.item) {
    const item = input.item
    const site = resolveItemSite(item, null, input.sites)
    const eventSite = eventSiteFor(item, null, input.sites)
    return {
      ...base, status: input.status ?? 200, site, items: [], item,
      events: eventSite ? [{ item, site: eventSite }] : [],
      shareImage: input.shareImage ?? null,
      ...noSeries,
      seriesNames: pageSeriesNames(allNames, [item]),
    }
  }

  if (input.kind === 'hub' || input.kind === 'site') {
    const items = input.items ?? []
    return {
      ...base, status: input.status ?? 200, site: pageSite, items, item: null,
      events: selectEvents(items, pageSite, input.sites),
      shareImage: null,
      ...noSeries,
      seriesNames: pageSeriesNames(allNames, items),
    }
  }

  return {
    ...base, status: input.status ?? (input.kind === 'gone' ? 410 : 404),
    site: null, items: [], item: null, events: [], shareImage: null,
    ...noSeries, seriesNames: {},
    seriesNotFound: input.path.startsWith('/serie/'),
  }
}
