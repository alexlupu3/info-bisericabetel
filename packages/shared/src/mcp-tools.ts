// The MCP tool contract (spec 05, FR-084, ADR-024): names, descriptions, zod input
// schemas and annotations of every tool, declared once and registered from here by
// both servers — the stdio server (`packages/mcp`, calls the REST API) and the remote
// endpoint (`packages/api/src/routes/mcp.ts`, calls services). No handlers here.
//
// Exported from the `@betel/shared/mcp-tools` entry (not the root) so `packages/app`
// keeps importing only types from `@betel/shared`.

import { z } from 'zod'
import { CHURCH_TIME_ZONE, isClockTime } from './event-time.js'
import { SERIES_CTA_MAX, SERIES_DESCRIPTION_MAX, SERIES_NAME_MAX, SERIES_SLUG_MAX, SERIES_SLUG_MIN } from './series.js'

/** The default analytics zone, documented to agents. Equals CHURCH_TIME_ZONE (ADR-017). */
export const DEFAULT_TIME_ZONE = CHURCH_TIME_ZONE
export const MAX_RANGE_DAYS = 366
export const DEFAULT_RANGE_DAYS = 30

// ── Field schemas ───────────────────────────────────────────────

// Media library URLs are relative (/uploads/<uuid>.webp); external absolute URLs are also accepted.
const thumbnailSchema = z.string().refine(
  v => v.startsWith('/uploads/') || URL.canParse(v),
  'must be a media library path (/uploads/...) or an absolute URL',
)

// Event dates are calendar days in Romania (YYYY-MM-DD); impossible dates such as
// 2026-02-30 are rejected (same rule as isCalendarDay in packages/api/src/services/time.ts).
function isCalendarDayString(v: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v)
  if (!m) return false
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
  return d.toISOString().slice(0, 10) === v
}
const calendarDaySchema = z.string().refine(isCalendarDayString, 'must be a calendar date in YYYY-MM-DD format')

/** Event start time (spec 04 §6.2, BR-035): a 24-hour "HH:mm" clock time. */
export const clockTimeSchema = z.string().refine(isClockTime, 'must be a 24-hour clock time in HH:mm format')

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'use YYYY-MM-DD')

export const dateRangeShape = {
  from: isoDate.optional().describe('Start date (inclusive), YYYY-MM-DD, calendar day in "tz". Default: 29 days before "to".'),
  to: isoDate.optional().describe(`End date (inclusive), YYYY-MM-DD in "tz". Default: today. Must be >= from and <= today. Max span ${MAX_RANGE_DAYS} days.`),
  tz: z.string().min(1).optional().describe(`IANA time zone that defines the calendar days, e.g. ${DEFAULT_TIME_ZONE} (the default, church local time). Numeric offsets such as +02:00 are rejected. Same parameter as the admin analytics endpoints.`),
}
export const granularity = z.enum(['day', 'week', 'month'])
  .optional().describe('Bucket size of the time series. Default: day for ranges up to 92 days, week otherwise. Weeks start on Monday; buckets are labelled with their first day (the first bucket is clamped to "from").')
export const compare = z.boolean().optional()
  .describe('Include the previous period of equal length ending the day before "from" (default true).')
export const siteSlug = z.string().min(1).optional()
  .describe('Restrict to one church site (slug from list_sites). Omit for all sites.')

// Series slugs on the card tools (spec 10 FR-127): the whole set, at most two, drafts allowed.
const seriesSchema = z.array(z.string()).describe('Series slugs (from list_series, draft series included) this card belongs to; replaces the whole set. At most 2. Pass [] to remove every series; omit to keep the current set.')

// Series fields (FR-134). Formats and limits are checked by services/series.ts, not by zod,
// so both surfaces return the same messages as the admin REST API.
const seriesSlugRule = `${SERIES_SLUG_MIN}–${SERIES_SLUG_MAX} characters: lowercase letters, digits and single hyphens`
const seriesNameSchema = z.string().describe(`Series name in Romanian (max ${SERIES_NAME_MAX} characters)`)
const seriesDescriptionSchema = z.string().describe(`Description in Romanian, shown on the series page — supports Markdown (max ${SERIES_DESCRIPTION_MAX} characters)`)

const readOnly = { readOnlyHint: true } as const
const write = { readOnlyHint: false } as const

// ── The contract ────────────────────────────────────────────────

export const toolContract = {
  list_sites: {
    description: 'List all church sites (slugs, names, accent colours). Use slugs when scoping cards to specific sites.',
    input: {},
    annotations: readOnly,
  },
  list_groups: {
    description: 'List all content groups. Use group IDs when attaching a card to a group.',
    input: {},
    annotations: readOnly,
  },
  list_series: {
    description: 'List every series (ministries or recurring gatherings such as "Girls Gathering"), published and draft, with id, every editable field (slug, name, description, coverImage, link, ctaText), state, firstPublishedAt (the slug is locked once set), itemCount (publicly visible items), upcomingCount (of which upcoming events) and assignmentCount (every assigned item, hidden ones included). Use ids with update_series / publish_series and slugs in the "series" field of create_card / update_card. Published series have a public page /serie/<slug>.',
    input: {},
    annotations: readOnly,
  },
  create_series: {
    description: 'Create a new series (starts as draft, not public until publish_series). Returns the created series with its ID. Attach cards to it with the "series" field of create_card / update_card.',
    input: {
      slug: z.string().describe(`URL slug of the public page /serie/<slug>: ${seriesSlugRule}. Must be unique; cannot change after the first publish.`),
      name: seriesNameSchema,
      description: seriesDescriptionSchema.optional(),
      coverImage: z.string().optional().describe('Cover image URL from the media library (as returned by upload_media / list_media, e.g. /uploads/<id>.webp) or an absolute http(s) URL'),
      link: z.string().optional().describe('Action URL (http or https) of the button on the series page'),
      ctaText: z.string().optional().describe(`Button label in Romanian (max ${SERIES_CTA_MAX} characters); requires link`),
    },
    annotations: { readOnlyHint: false, idempotentHint: false },
  },
  update_series: {
    description: 'Update fields on an existing series, draft or published. Only the provided fields are changed; changes to a published series are public immediately.',
    input: {
      id: z.string().uuid().describe('Series ID to update (from list_series)'),
      slug: z.string().optional().describe(`New URL slug: ${seriesSlugRule}. Rejected once the series has been published, even if it is a draft again.`),
      name: seriesNameSchema.optional(),
      description: seriesDescriptionSchema.optional().describe(`New description in Romanian — supports Markdown (max ${SERIES_DESCRIPTION_MAX} characters); pass an empty string to clear`),
      coverImage: z.string().nullable().optional().describe('New cover image (media library path /uploads/... or absolute http(s) URL), or null to clear'),
      link: z.string().nullable().optional().describe('New action URL (http or https), or null to clear. Clearing it requires clearing ctaText too.'),
      ctaText: z.string().nullable().optional().describe(`New button label (max ${SERIES_CTA_MAX} characters; requires link), or null to clear`),
    },
    annotations: { readOnlyHint: false, idempotentHint: true },
  },
  publish_series: {
    description: 'Publish a series: its public page /serie/<slug> and feed go live and its name appears on its items. The first publish locks the slug permanently.',
    input: {
      id: z.string().uuid().describe('Series ID to publish (from list_series)'),
    },
    annotations: { readOnlyHint: false, idempotentHint: true },
  },
  unpublish_series: {
    description: 'Take a series back to draft: its public page and feed return 404 and its name disappears from its items. Card assignments, translations and the locked slug are kept; publish_series brings it back.',
    input: {
      id: z.string().uuid().describe('Series ID to unpublish (from list_series)'),
    },
    annotations: { readOnlyHint: false, idempotentHint: true },
  },
  list_series_translations: {
    description: 'List the stored translations of one series, per locale: name, description and ctaText. A null field falls back to the Romanian text (see list_series).',
    input: {
      id: z.string().uuid().describe('Series ID (from list_series)'),
    },
    annotations: readOnly,
  },
  update_series_translation: {
    description: 'Create the translation of a series in one language, or update fields of it. Only the provided fields are changed (at least one). Edit the Romanian text with update_series instead; when a Romanian field changes later, automatic translation (if enabled) overwrites that field here, so update the Romanian text first.',
    input: {
      id: z.string().uuid().describe('Series ID (from list_series)'),
      locale: z.string().min(1).refine(v => v !== '.' && v !== '..', 'invalid locale').describe('Language code configured in the admin, e.g. "en"; not the Romanian default'),
      name: z.string().nullable().optional().describe(`Translated name (max ${SERIES_NAME_MAX} characters), or null to show the Romanian one`),
      description: z.string().nullable().optional().describe(`Translated description — supports Markdown (max ${SERIES_DESCRIPTION_MAX} characters), or null to show the Romanian one`),
      ctaText: z.string().nullable().optional().describe(`Translated button label (max ${SERIES_CTA_MAX} characters; requires the series to have a link, and is shown only when the Romanian ctaText is set too), or null to show the Romanian one`),
    },
    annotations: { readOnlyHint: false, idempotentHint: true },
  },
  list_media: {
    description: 'List images in the media library. Use the returned URLs as thumbnail values when creating cards.',
    input: {},
    annotations: readOnly,
  },
  upload_media: {
    description: 'Upload an image (max 5 MB decoded) to the media library from base64-encoded data. Returns the uploaded image ID and its relative URL (e.g. /uploads/<id>.webp). Pass that URL as-is as the thumbnail when creating or updating cards.',
    input: {
      imageData: z.string().describe('Base64-encoded image data (raw bytes, without a data: URI prefix)'),
      filename: z.string().optional().describe('Original filename e.g. "photo.jpg" — used for reference only'),
      mimeType: z.string().optional().describe('MIME type of the image e.g. "image/jpeg" or "image/png". Defaults to "image/jpeg"; only image/* types are accepted. The image is converted to WebP either way.'),
    },
    annotations: { readOnlyHint: false, idempotentHint: false },
  },
  list_cards: {
    description: 'List all card content items (including drafts and archived). Returns id, state, data, site scoping and series (assigned series slugs, draft series included).',
    input: {},
    annotations: readOnly,
  },
  create_card: {
    description: 'Create a new card content item (starts as draft). Returns the created item with its ID.',
    input: {
      title: z.string().describe('Card title (required)'),
      description: z.string().optional().describe('Card body text — supports Markdown'),
      thumbnail: thumbnailSchema.optional().describe('Image URL from the media library (as returned by upload_media / list_media, e.g. /uploads/<id>.webp)'),
      startDate: calendarDaySchema.optional().describe('Visibility start date, YYYY-MM-DD (Romania calendar day), e.g. 2024-06-01'),
      endDate: calendarDaySchema.optional().describe('Visibility end date, YYYY-MM-DD; the card stays visible until the end of this day in Romania'),
      startTime: clockTimeSchema.optional().describe('Start time HH:mm (24-hour, Romania local time). Only for single-day events: requires startDate and no endDate (or endDate equal to startDate).'),
      location: z.string().optional().describe('Where the event takes place, as free text (max 70 characters), e.g. "Sala mare, etaj 1". Shown under the date on the card and used by feeds, previews and notifications. Leave out for no explicit place.'),
      link: z.string().url().optional().describe('Primary action URL opened when the card is tapped'),
      cta: z.string().optional().describe('Call-to-action button label, e.g. "Read more"'),
      sites: z.array(z.string()).optional().describe('Site slugs to show this card on; omit or pass [] for all sites'),
      exclusiveSite: z.string().optional().describe('Restrict card to exactly one site (mutually exclusive with sites[])'),
      groupId: z.string().uuid().optional().describe('ID of the group to attach this card to'),
      series: seriesSchema.optional(),
    },
    annotations: { readOnlyHint: false, idempotentHint: false },
  },
  update_card: {
    description: 'Update fields on an existing card. Only the provided fields are changed.',
    input: {
      id: z.string().uuid().describe('Card ID to update'),
      title: z.string().optional().describe('New title'),
      description: z.string().optional().describe('New description (Markdown)'),
      thumbnail: thumbnailSchema.optional().describe('New thumbnail URL (media library path /uploads/... or absolute URL)'),
      startDate: calendarDaySchema.optional().describe('New start date, YYYY-MM-DD'),
      endDate: calendarDaySchema.optional().describe('New end date, YYYY-MM-DD'),
      startTime: clockTimeSchema.nullable().optional().describe('New start time HH:mm (Romania local time), or null to clear. Only for single-day events.'),
      location: z.string().nullable().optional().describe('New location text (max 70 characters), or null to clear.'),
      link: z.string().url().optional().describe('New action URL'),
      cta: z.string().optional().describe('New CTA label'),
      sites: z.array(z.string()).optional().describe('New site slugs array'),
      exclusiveSite: z.string().optional().describe('New exclusive site slug; pass empty string to clear'),
      series: seriesSchema.optional(),
    },
    annotations: { readOnlyHint: false, idempotentHint: true },
  },
  publish_card: {
    description: 'Publish a card (transition from draft → published so it appears on the public site).',
    input: {
      id: z.string().uuid().describe('Card ID to publish'),
    },
    annotations: { readOnlyHint: false, idempotentHint: false },
  },

  get_analytics_overview: {
    description: 'Hub-wide analytics for a date range: views (site visits) and link clicks, a count per event type, per-site breakdown, time series and comparison with the previous period. Dates are calendar days in "tz" (default Europe/Bucharest). Percentage changes are null when the previous period has no events of that kind.',
    input: { ...dateRangeShape, site: siteSlug, granularity, compare },
    annotations: readOnly,
  },
  get_item_stats: {
    description: 'Click statistics for one content item (e.g. an event card) over a date range: total clicks split by website vs short link, per short link, per site, time series, previous-period comparison and all-time totals, plus the item\'s startDate, startTime and location as stored (null when unset). Note: per-item views are not tracked, only clicks; clicks of a deleted short link count as website clicks.',
    input: {
      itemId: z.string().uuid().describe('Content item id (from list_cards or get_top_items)'),
      ...dateRangeShape, site: siteSlug, granularity, compare,
    },
    annotations: readOnly,
  },
  get_top_items: {
    description: 'Content items ranked by link clicks in a date range, with website/short-link split and share of all clicks. Items with zero clicks in the range are not listed.',
    input: {
      ...dateRangeShape,
      site: siteSlug,
      type: z.enum(['card', 'poster', 'richtext', 'video']).optional().describe('Only items of this type'),
      limit: z.number().int().min(1).max(50).optional().describe('Default 10'),
    },
    annotations: readOnly,
  },
  get_short_link_stats: {
    description: 'Clicks per short link in a date range plus all-time clicks. Select one link by code, all links of an item by itemId, or omit both for every short link (max 50, ranked by clicks). A daily/weekly series is included only when a single code is given.',
    input: {
      code: z.string().min(1).optional().describe('Short link code (the part after /s/)'),
      itemId: z.string().uuid().optional().describe('Content item id: every short link of that item'),
      ...dateRangeShape,
      granularity,
    },
    annotations: readOnly,
  },
  create_short_link: {
    description: 'Create a tracked short link (https://<host>/s/<code>) for a content item and a distribution channel label such as "WhatsApp Mănăștur" or "QR flyer". The destination is resolved at redirect time from the item\'s link (per-site override when siteSlug is set). Returns the full public URL.',
    input: {
      itemId: z.string().uuid().describe('Content item the link points to'),
      label: z.string().trim().min(1).max(100).describe('Channel label shown in analytics'),
      siteSlug: z.string().min(1).optional().describe('Use this site\'s link override (data.siteLinks[siteSlug]) and attribute clicks to this site'),
      previewMode: z.enum(['content', 'destination']).optional().describe('What messaging apps show when the link is shared: "content" (default) — the item\'s image and title; "destination" — the destination page\'s own preview'),
    },
    annotations: { readOnlyHint: false, idempotentHint: false },
  },
  list_short_links: {
    description: 'List short links with their public URL and all-time click count. Filter by itemId and/or site.',
    input: {
      itemId: z.string().uuid().optional().describe('Only links of this content item'),
      site: siteSlug,
      limit: z.number().int().min(1).max(500).optional().describe('Default 100, newest first'),
    },
    annotations: readOnly,
  },
} as const satisfies Record<string, {
  description: string
  input: z.ZodRawShape
  annotations: { readOnlyHint: boolean; idempotentHint?: boolean }
}>

export type ToolName = keyof typeof toolContract

/** Every tool name, in contract order. */
export const toolNames = Object.keys(toolContract) as ToolName[]

/** The parsed arguments a handler of tool `N` receives. */
export type ToolArgs<N extends ToolName> = z.infer<z.ZodObject<(typeof toolContract)[N]['input']>>

/** What every handler returns: one JSON (or plain) text block. */
export interface ToolResult {
  [key: string]: unknown
  content: { type: 'text'; text: string }[]
  isError?: boolean
}

/** A complete handler table; a missing tool is a type error (ADR-024 rule 1). */
export type ToolHandlers = { [N in ToolName]: (args: ToolArgs<N>) => Promise<ToolResult> }
