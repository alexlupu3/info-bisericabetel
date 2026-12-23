// Series (spec 10): validation, slug helpers and display helpers shared by the REST API,
// the MCP tools, the admin form and the public UI.

import type { SeriesTheme } from './series-theme.js'

export type SeriesState = 'draft' | 'published'

/** A published series as the public API returns it (name/description/ctaText translated, Romanian fallback). */
export interface PublicSeries {
  slug: string
  name: string
  description: string
  coverImage: string | null
  /** Natural size of an uploaded cover; null when unknown (external URL, missing file). */
  coverWidth: number | null
  coverHeight: number | null
  /** The cover has transparent areas, so it is shown without a frame (FR-139). */
  coverTransparent: boolean
  /** Page colours (FR-140); null = the default look. */
  theme: SeriesTheme | null
  link: string | null
  ctaText: string | null
}

/** A series row as the admin API returns it (`GET /api/admin/series`). */
export interface AdminSeries {
  id: string
  slug: string
  name: string
  description: string
  coverImage: string | null
  /** Natural size of an uploaded cover; null when unknown (external URL, missing file). */
  coverWidth: number | null
  coverHeight: number | null
  /** The cover has transparent areas, so it is shown without a frame (FR-139). */
  coverTransparent: boolean
  /** Page colours (FR-140); null = the default look. */
  theme: SeriesTheme | null
  link: string | null
  ctaText: string | null
  state: SeriesState
  firstPublishedAt: string | null
  createdAt: string
  updatedAt: string
  /** Publicly visible items (BR-066). */
  itemCount: number
  /** Of `itemCount`, the upcoming events. */
  upcomingCount: number
  /** Every assigned item: drafts, expired, archived and soft-deleted included (delete confirmation). */
  assignmentCount: number
  /** Items featured on the page without belonging to the series (FR-143), ended and hidden ones included. */
  featuredItemIds: string[]
}

export interface SeriesTranslation {
  id: string
  seriesId: string
  locale: string
  name: string | null
  description: string | null
  ctaText: string | null
}

/** Body of `POST /api/admin/series`; every field optional on `PATCH` (slug only before the first publish). */
export interface SeriesInput {
  slug: string
  name: string
  description?: string
  coverImage?: string | null
  link?: string | null
  ctaText?: string | null
  /** `null` clears the theme; leaving it out keeps it. */
  theme?: SeriesTheme | null
  /** Replaces the whole set; leaving it out keeps it. */
  featuredItemIds?: string[]
}

export const SERIES_NAME_MAX = 60
export const SERIES_DESCRIPTION_MAX = 5000
export const SERIES_CTA_MAX = 40
export const SERIES_SLUG_MIN = 2
export const SERIES_SLUG_MAX = 60
export const SERIES_PER_ITEM_MAX = 2
export const SERIES_FEATURED_MAX = 12

export const SERIES_ERRORS = {
  slugPattern: 'slug must use lowercase letters, digits and single hyphens',
  slugLength: 'slug must be 2–60 characters',
  slugInUse: 'slug already in use',
  slugLocked: 'slug cannot change after the series was published',
  nameRequired: 'name is required',
  nameLength: 'name must be at most 60 characters',
  descriptionLength: 'description must be at most 5000 characters',
  linkInvalid: 'link must be an http(s) URL',
  ctaLength: 'ctaText must be at most 40 characters',
  ctaRequiresLink: 'ctaText requires link',
  tooManyPerItem: 'an item can belong to at most 2 series',
  unknownSeries: 'unknown series',
  featuredShape: 'featuredItemIds must be an array of strings',
  featuredUnknown: 'unknown featured item',
  featuredMember: 'a featured item cannot belong to the series',
  featuredTooMany: 'a series can have at most 12 featured items',
} as const

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/** True for a syntactically valid series slug (FR-117): pattern and length. */
export function isSeriesSlug(value: unknown): value is string {
  return typeof value === 'string' && validateSeriesSlug(value) === null
}

/**
 * Syntax check of a slug, in the FR-117 error order (pattern, then length). Uniqueness and
 * the publish lock are checked by the API against the database.
 */
export function validateSeriesSlug(slug: string): string | null {
  if (!SLUG_PATTERN.test(slug)) return SERIES_ERRORS.slugPattern
  if (slug.length < SERIES_SLUG_MIN || slug.length > SERIES_SLUG_MAX) return SERIES_ERRORS.slugLength
  return null
}

function stripDiacritics(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '')
}

/** Slug suggestion from a name: diacritics stripped, lowercase, runs of other characters → one hyphen. */
export function slugifySeries(name: string): string {
  return stripDiacritics(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, SERIES_SLUG_MAX)
    .replace(/-+$/g, '')
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

/**
 * Field checks for the non-slug series fields (create: pass every field; update: pass the
 * merged result). Returns the first error, or null.
 */
export function validateSeriesFields(input: {
  name: string
  description?: string | null
  link?: string | null
  ctaText?: string | null
}): string | null {
  const name = input.name.trim()
  if (!name) return SERIES_ERRORS.nameRequired
  if (name.length > SERIES_NAME_MAX) return SERIES_ERRORS.nameLength
  if ((input.description ?? '').length > SERIES_DESCRIPTION_MAX) return SERIES_ERRORS.descriptionLength
  const link = input.link?.trim() || null
  if (link && !isHttpUrl(link)) return SERIES_ERRORS.linkInvalid
  const cta = input.ctaText?.trim() || null
  if (cta && cta.length > SERIES_CTA_MAX) return SERIES_ERRORS.ctaLength
  if (cta && !link) return SERIES_ERRORS.ctaRequiresLink
  return null
}

/** Checks an item's series id list (FR-118): distinct, at most two. Existence is checked by the API. */
export function validateItemSeriesIds(ids: unknown): string | null {
  if (!Array.isArray(ids) || ids.some(id => typeof id !== 'string')) return 'seriesIds must be an array of strings'
  // Ids are UUIDs, case-insensitive: two spellings of one id count once.
  if (new Set(ids.map((id: string) => id.toLowerCase())).size > SERIES_PER_ITEM_MAX) return SERIES_ERRORS.tooManyPerItem
  return null
}

/** Lowercase without diacritics, for searching and comparing Romanian text. */
export function foldText(text: string): string {
  return stripDiacritics(text).toLowerCase()
}

const PREFIX_SEPARATOR = /^\s*[:–—|]\s*/

/**
 * Display title without a leading series name (FR-122 "Title prefix"): when `title` starts with
 * one of `seriesNames` (case- and diacritic-insensitive) followed by `:`, `–`, `—` or `|`, that
 * prefix and separator are removed. Only series actually rendered on the item should be passed.
 * If nothing would remain, the full title is returned.
 */
export function stripSeriesPrefix(title: string, seriesNames: readonly string[]): string {
  const foldedTitle = foldText(title)
  for (const name of seriesNames) {
    const target = foldText(name.trim())
    if (!target || !foldedTitle.startsWith(target)) continue
    // Find the raw prefix length whose folded form equals the folded name (folding can change length).
    for (let k = 1; k <= title.length; k++) {
      const folded = foldText(title.slice(0, k))
      if (folded.length > target.length) break
      if (folded !== target) continue
      const rest = title.slice(k)
      const sep = PREFIX_SEPARATOR.exec(rest)
      // Combining marks fold to nothing: keep extending the prefix past them.
      if (!sep) continue
      const remainder = rest.slice(sep[0].length).trim()
      return remainder ? remainder : title
    }
  }
  return title
}
