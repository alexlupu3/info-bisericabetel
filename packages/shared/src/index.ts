import type { SiteHeaderImage } from './header-image.js'

export interface Site {
  slug: string
  name: string
  accent: string
  /** Free-text address label (display line and `PostalAddress.streetAddress` fallback). */
  address?: string | null
  // Structured address (migration 0013_site_address_fields), used by the site's
  // schema.org `Church` markup (spec 03). All optional.
  streetAddress?: string | null
  postalCode?: string | null
  addressLocality?: string | null
  addressRegion?: string | null
  /** ISO 3166-1 alpha-2; `SEO_DEFAULT_COUNTRY` applies when absent. */
  addressCountry?: string | null
  latitude?: number | null
  longitude?: number | null
  telephone?: string | null
  email?: string | null
  /** The photo behind the hero of the site's own page (spec 17); absent in older cached responses = none. */
  headerImage?: SiteHeaderImage | null
}

export type ContentType = 'card' | 'richtext' | 'poster' | 'video'
export type PublishState = 'draft' | 'published' | 'archived' | 'deleted'

export interface ContentItem {
  id: string
  type: ContentType
  state: PublishState
  sites: string[] | null  // null = all sites
  order: number
  groupId: string | null
  createdAt: string
  updatedAt: string
  expiresAt: string | null
}

export interface ApiHealth {
  status: 'ok'
  version: string
  timestamp: string
}

export interface Language {
  code: string
  name: string
  isDefault: boolean
  enabled: boolean
}

export interface UiTranslation {
  locale: string
  key: string
  value: string
}

export interface ContentTranslation {
  id: string
  contentItemId: string
  locale: string
  data: Record<string, unknown>
}

export interface GroupTranslation {
  id: string
  groupId: string
  locale: string
  title: string
}

/** What a link-preview crawler gets at `/s/:code` (spec 06, FR-088): the item's preview or the destination's. */
export type ShortLinkPreviewMode = 'content' | 'destination'
export const SHORT_LINK_PREVIEW_MODES: readonly ShortLinkPreviewMode[] = ['content', 'destination']

export interface ShortLink {
  id: string
  code: string
  label: string
  contentItemId: string
  siteSlug: string | null
  createdAt: string
  clickCount: number
  previewMode: ShortLinkPreviewMode
}

/** Why a preview request falls back to the destination's own preview (`willPreview: false`). */
export type ShortLinkPreviewReason = 'mode-destination' | 'no-title-no-image' | 'item-missing'

/**
 * Resolved link-preview metadata of a short link in one language (spec 06, FR-086), as
 * `GET /api/admin/content/:id/short-links/:shortLinkId/preview` returns it.
 */
export interface ShortLinkPreview {
  mode: ShortLinkPreviewMode
  /** True when a preview request gets the HTML page; false → the 302 (destination preview). */
  willPreview: boolean
  reason: ShortLinkPreviewReason | null
  /** Language code the fields were resolved in. */
  locale: string
  /** og:site_name. */
  siteName: string
  title: string
  /** Null when the description chain is empty (no og:description). */
  description: string | null
  /** Absolute URL of the JPEG share-image derivative (`/uploads/og/*.jpg`). */
  imageUrl: string
  imageWidth: number
  imageHeight: number
  /** Canonical short URL (og:url), with `?lang=` for a non-default language. */
  url: string
  /** Resolved destination (BR-012), `/` when the item has no link. */
  destination: string
}

/** A short link with its absolute public URL (`PUBLIC_BASE_URL` + `/s/<code>`), spec 05. */
export interface ShortLinkWithUrl extends ShortLink {
  url: string
  /** `data.title` of the item the link points to (null when the item has none). */
  itemTitle: string | null
}

/** Response of short-link creation (REST `POST …/short-links` and MCP `create_short_link`). */
export interface CreatedShortLink extends ShortLinkWithUrl {
  /** BR-012 resolution at creation time (`data.siteLinks[siteSlug] ?? data.link`); informational. */
  destination: string | null
  /** Present when the item has no link: the short link redirects to `/` until one is set. */
  warning?: string
}

// ── Range analytics (spec 05, BR-040) ─────────────────────────────

export type AnalyticsGranularity = 'day' | 'week' | 'month'

export interface AnalyticsRange {
  from: string            // YYYY-MM-DD, inclusive
  to: string              // YYYY-MM-DD, inclusive
  days: number
  timeZone: string        // the effective IANA zone
  granularity: AnalyticsGranularity
}

export interface OverviewStats {
  range: AnalyticsRange
  site: string | null
  totals: { views: number; clicks: number; byEventType: Record<string, number> }
  /** null when compare=false; each *ChangePct is null when its own previous value is 0. */
  previous: {
    from: string
    to: string
    views: number
    clicks: number
    viewsChangePct: number | null
    clicksChangePct: number | null
  } | null
  bySite: { site: string | null; name: string | null; views: number; clicks: number }[]
  series: { bucket: string; views: number; clicks: number }[]
}

/** Identity of an item in analytics output; event fields as stored, null when absent. */
export interface AnalyticsItemIdentity {
  type: string
  title: string | null
  state: string
  startDate: string | null
  startTime: string | null
  location: string | null
}

export interface ItemStats {
  item: AnalyticsItemIdentity & { id: string; link: string | null }
  range: AnalyticsRange
  site: string | null
  totals: { clicks: number; websiteClicks: number; shortLinkClicks: number }
  previous: { from: string; to: string; clicks: number; clicksChangePct: number | null } | null
  allTime: { clicks: number; websiteClicks: number; shortLinkClicks: number; firstClickAt: string | null }
  bySite: { site: string | null; clicks: number }[]
  bySource: (
    | { source: 'website'; clicks: number }
    | { source: 'short_link'; shortLinkId: string; code: string; label: string; siteSlug: string | null; url: string; clicks: number }
  )[]
  series: { bucket: string; clicks: number; websiteClicks: number; shortLinkClicks: number }[]
}

export interface TopItems {
  range: AnalyticsRange
  site: string | null
  totalClicks: number
  items: (AnalyticsItemIdentity & {
    itemId: string
    clicks: number
    websiteClicks: number
    shortLinkClicks: number
    sharePct: number
  })[]
}

export interface ShortLinkStats {
  range: AnalyticsRange
  shortLinks: {
    id: string
    code: string
    label: string
    url: string
    contentItemId: string
    itemTitle: string | null
    siteSlug: string | null
    createdAt: string
    clicks: number
    allTimeClicks: number
    /** Only when a single `code` was requested. */
    series?: { bucket: string; clicks: number }[]
  }[]
}

export interface SqlQueryRequest {
  query: string
  readOnly: boolean
}

export interface SqlQueryColumn {
  name: string
  typeOid: number
}

export interface SqlQueryResult {
  command: string
  columns: SqlQueryColumn[]
  rows: Record<string, unknown>[]
  /** Rows affected or returned; when `truncated`, only the number shown (more exist) */
  rowCount: number
  truncated: boolean
  durationMs: number
}

/**
 * `invalid`  — malformed input caught before reaching the database
 * `blocked`  — rejected by the dangerous-command filter
 * `database` — PostgreSQL refused the statement (syntax, missing table, ...)
 * `read_only`— a write was attempted in read-only mode
 * `timeout`  — the statement exceeded the time limit
 * `unavailable` — the console's database role is not set up
 */
export type SqlQueryErrorKind = 'invalid' | 'blocked' | 'database' | 'read_only' | 'timeout' | 'unavailable'

export interface SqlQueryError {
  error: string
  kind: SqlQueryErrorKind
  /** 1-based character offset into the query, when known */
  position?: number
  line?: number
  column?: number
  hint?: string
  detail?: string
  pgCode?: string
}

export * from './event-time.js'
export * from './event-location.js'
export * from './i18n-defaults.js'
export * from './seo.js'
export * from './section-preview.js'
export * from './series.js'
export * from './series-cover.js'
export * from './series-theme.js'
export * from './accent.js'
export * from './hero-title.js'
export * from './password.js'
export * from './email.js'
export * from './header-image.js'
