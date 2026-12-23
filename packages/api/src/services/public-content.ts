// Server-side "visible items" query of the public hub, shared by GET /api/content,
// the server-rendered pages and sitemap (spec 03) and the RSS feed (spec 02).
// Extracted unchanged in behaviour from routes/content.ts (spec 02 §6.3).
// Series pages and feeds (spec 10) use listSeriesContent from this module: it shares
// visibilityFilter() but not siteFilter() — the only place the BR-006 series exception lives.

import { and, asc, eq, isNull, or, gt, sql, getTableColumns, type SQL } from 'drizzle-orm'
import type { PublicSeries, SeriesTheme } from '@betel/shared'
import { isSeriesSlug } from '@betel/shared'
import { db } from '../db/client.js'
import { contentItems, groups, contentTranslations, groupTranslations, series, seriesTranslations, contentSeries } from '../db/schema.js'
import { CHURCH_TIME_ZONE } from './time.js'
import { selectUpcomingEvents as selectUpcoming } from './upcoming-events.js'

import { DEFAULT_LOCALE } from './locale.js'

export { DEFAULT_LOCALE }

export interface PublicContentOptions { site: string | null; locale: string }

/**
 * A row of content_items plus `groupTitle` and `groupPreview` (the group's section-preview
 * switch; null for ungrouped items), with `data` merged with the locale's translation, and
 * `series`: the slugs of its published series sorted by name (spec 10 FR-120).
 */
export type PublicContentItem = typeof contentItems.$inferSelect & {
  groupTitle: string | null
  groupPreview: boolean | null
  data: Record<string, unknown>
  series: string[]
}

// Slugs of the item's published series, sorted by name; '{}' when none (spec 10 §6.2).
// Drafts never appear (BR-067).
const seriesSlugsColumn = sql<string[]>`COALESCE((
  SELECT array_agg(s.slug ORDER BY s.name, s.slug)
  FROM content_series cs
  JOIN series s ON s.id = cs.series_id
  WHERE cs.content_item_id = ${contentItems.id} AND s.state = 'published'
), '{}'::text[])`

// Site-exclusive items belong to exactly one site and are hidden from the all-sites view.
// When a site is selected: include items exclusive to that site OR non-exclusive items
// whose surfacing hint matches (sites[] empty or contains the site).
// When no site is selected (all-sites view): hide every exclusive item.
function siteFilter(site: string | null): SQL | undefined {
  return site
    ? or(
        eq(contentItems.exclusiveSite, site),
        and(
          isNull(contentItems.exclusiveSite),
          or(
            sql`${contentItems.sites} = '{}'`,
            sql`${site} = ANY(${contentItems.sites})`
          )
        )
      )
    : isNull(contentItems.exclusiveSite)
}

// Published and not expired. For all content types: filter out past items based on endDate
// or startDate in JSONB data. endDate is authoritative if present; fallback to startDate; no
// date = permanent (always shown). Event dates are calendar days in the church's timezone
// (Europe/Bucharest): an item stays visible until the end of its last day in Romania,
// regardless of the server's own timezone. Compare the YYYY-MM-DD prefix as text rather than
// casting to ::date, so one malformed legacy value cannot make the whole query fail.
function visibilityFilter(): SQL | undefined {
  return and(
    eq(contentItems.state, 'published'),
    or(isNull(contentItems.expiresAt), gt(contentItems.expiresAt, new Date())),
    notEndedFilter(),
  )
}

/** The date part of the visibility rule: the item has no date, or its last day is not over. */
export function notEndedFilter(): SQL<boolean> {
  const todayLocal = sql`to_char(NOW() AT TIME ZONE ${CHURCH_TIME_ZONE}, 'YYYY-MM-DD')`
  return sql<boolean>`(
    CASE
      WHEN ${contentItems.data}->>'endDate' IS NOT NULL
        THEN left(${contentItems.data}->>'endDate', 10) >= ${todayLocal}
      WHEN ${contentItems.data}->>'startDate' IS NOT NULL
        THEN left(${contentItems.data}->>'startDate', 10) >= ${todayLocal}
      ELSE TRUE
    END
  )`
}

async function queryVisible(where: SQL | undefined, locale: string): Promise<PublicContentItem[]> {
  const needsTranslation = locale && locale !== DEFAULT_LOCALE

  // LEFT JOIN groups so we can sort grouped items by their group's root orderPosition,
  // then by their own within-group orderPosition. Positions are not unique, so the order
  // ends on unique keys: the SPA snapshot, sitemap and feeds (and their ETags) must not
  // depend on the order Postgres happens to return ties in.
  const orderByClause = [
    // Root position: use group's orderPosition for grouped items, item's for standalone
    asc(sql`COALESCE(${groups.orderPosition}, ${contentItems.orderPosition})`),
    // Keeps each group's items together when root positions tie (standalone items: NULL, last)
    asc(groups.id),
    // Within-group position, then the item id as the final unique key
    asc(contentItems.orderPosition),
    asc(contentItems.id),
  ] as const

  if (needsTranslation) {
    const rawRows = await db
      .select({
        ...getTableColumns(contentItems),
        groupTitle: groups.title,
        groupPreview: groups.sectionPreview,
        series: seriesSlugsColumn,
        translatedData: contentTranslations.data,
        translatedGroupTitle: groupTranslations.title,
      })
      .from(contentItems)
      .leftJoin(groups, eq(contentItems.groupId, groups.id))
      .leftJoin(contentTranslations, and(
        eq(contentTranslations.contentItemId, contentItems.id),
        eq(contentTranslations.locale, locale)
      ))
      .leftJoin(groupTranslations, and(
        eq(groupTranslations.groupId, groups.id),
        eq(groupTranslations.locale, locale)
      ))
      .where(where)
      .orderBy(...orderByClause)

    // Merge translated text fields into data. The schedule always comes from the base item: a
    // translation may still hold a date the base no longer has (removed keys are not re-sent).
    return rawRows.map(row => {
      const translatedData = row.translatedData as Record<string, unknown> | null
      const data = row.data as Record<string, unknown>
      return {
        ...row,
        data: translatedData ? { ...data, ...withoutSchedule(translatedData) } : data,
        groupTitle: row.translatedGroupTitle ?? row.groupTitle,
        translatedData: undefined,
        translatedGroupTitle: undefined,
      }
    })
  }

  const rows = await db
    .select({
      ...getTableColumns(contentItems),
      groupTitle: groups.title,
      groupPreview: groups.sectionPreview,
      series: seriesSlugsColumn,
    })
    .from(contentItems)
    .leftJoin(groups, eq(contentItems.groupId, groups.id))
    .where(where)
    .orderBy(...orderByClause)
  return rows as PublicContentItem[]
}

/** The items the public hub shows for a scope (`site = null` → all-sites view), in display order. */
export async function listPublicContent(opts: PublicContentOptions): Promise<PublicContentItem[]> {
  return queryVisible(and(visibilityFilter(), siteFilter(opts.site)), opts.locale)
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value)
}

export type PublicItemLookup =
  | { status: 'visible'; item: PublicContentItem }
  | { status: 'gone' }       // soft-deleted
  | { status: 'not-found' }  // unknown id, draft, archived or expired

/**
 * One item if it is visible on the public hub in some view (published, not expired —
 * the same rule as listPublicContent, without the site scope). Drafts never leak.
 */
export async function findPublicItem(id: string, locale: string): Promise<PublicItemLookup> {
  if (!isUuid(id)) return { status: 'not-found' }
  const [item] = await queryVisible(and(visibilityFilter(), eq(contentItems.id, id)), locale)
  if (item) return { status: 'visible', item }
  const [row] = await db.select({ state: contentItems.state }).from(contentItems).where(eq(contentItems.id, id))
  return row?.state === 'deleted' ? { status: 'gone' } : { status: 'not-found' }
}

// Pure, DB-free implementation lives in upcoming-events.ts so renderers and tests can use it
// without a database connection.
export { selectUpcomingEvents } from './upcoming-events.js'

const SCHEDULE_KEYS = ['startDate', 'endDate', 'startTime'] as const

function withoutSchedule(data: Record<string, unknown>): Record<string, unknown> {
  const rest = { ...data }
  for (const k of SCHEDULE_KEYS) delete rest[k]
  return rest
}

// ── Series (spec 10) ──────────────────────────────────────────────

export interface SeriesContentLists {
  events: PublicContentItem[]
  featured: PublicContentItem[]
  items: PublicContentItem[]
}

/** Upcoming events in chronological order, then every other item in hub display order. */
function splitEvents(visible: PublicContentItem[]): { events: PublicContentItem[]; items: PublicContentItem[] } {
  const events = selectUpcoming(visible, Number.POSITIVE_INFINITY)
  const eventIds = new Set(events.map(e => e.id))
  return { events, items: visible.filter(it => !eventIds.has(it.id)) }
}

/**
 * The visible items of one series page (BR-066), from every site: no siteFilter(), which is the
 * BR-006 exception for series (§6.2.1). `events` and `items` are the series' own; `featured` are
 * items from outside it (BR-071), events first, never one that is a member. No list is capped.
 */
export async function listSeriesContent(opts: { seriesId: string; locale: string }): Promise<SeriesContentLists> {
  const inSeries = sql`EXISTS (
    SELECT 1 FROM content_series cs
    WHERE cs.content_item_id = ${contentItems.id} AND cs.series_id = ${opts.seriesId}
  )`
  const isFeatured = sql`EXISTS (
    SELECT 1 FROM series_featured_items sf
    WHERE sf.content_item_id = ${contentItems.id} AND sf.series_id = ${opts.seriesId}
  )`
  const [own, featured] = await Promise.all([
    queryVisible(and(visibilityFilter(), inSeries), opts.locale),
    queryVisible(and(visibilityFilter(), isFeatured, sql`NOT ${inSeries}`), opts.locale),
  ])
  const outside = splitEvents(featured)
  return { ...splitEvents(own), featured: [...outside.events, ...outside.items] }
}

type SeriesRow = typeof series.$inferSelect

/** The stored theme; the four columns are all set or all null (database check). */
export function seriesThemeOf(row: SeriesRow): SeriesTheme | null {
  const { themeLightBackground, themeLightText, themeDarkBackground, themeDarkText } = row
  if (themeLightBackground === null || themeLightText === null || themeDarkBackground === null || themeDarkText === null) return null
  return {
    light: { background: themeLightBackground, text: themeLightText },
    dark: { background: themeDarkBackground, text: themeDarkText },
  }
}

/** Field-wise translation merge with Romanian fallback (FR-119): empty translated values fall back. */
function toPublicSeries(row: SeriesRow, tr: { name: string | null; description: string | null; ctaText: string | null } | null): PublicSeries {
  const pick = (translated: string | null | undefined, base: string) =>
    typeof translated === 'string' && translated.trim() !== '' ? translated : base
  return {
    slug: row.slug,
    name: pick(tr?.name, row.name),
    description: pick(tr?.description, row.description),
    coverImage: row.coverImage,
    coverWidth: row.coverWidth,
    coverHeight: row.coverHeight,
    coverTransparent: row.coverTransparent,
    theme: seriesThemeOf(row),
    link: row.link,
    // No Romanian CTA text means none in any language (the UI then uses series.ctaDefault).
    ctaText: row.ctaText === null ? null : pick(tr?.ctaText, row.ctaText),
  }
}

async function queryPublishedSeries(locale: string, slug?: string): Promise<Array<{ row: SeriesRow; pub: PublicSeries }>> {
  const where = slug === undefined
    ? eq(series.state, 'published')
    : and(eq(series.state, 'published'), eq(series.slug, slug))
  if (!locale || locale === DEFAULT_LOCALE) {
    const rows = await db.select().from(series).where(where)
    return rows.map(row => ({ row, pub: toPublicSeries(row, null) }))
  }
  const rows = await db
    .select({
      row: series,
      trName: seriesTranslations.name,
      trDescription: seriesTranslations.description,
      trCtaText: seriesTranslations.ctaText,
    })
    .from(series)
    .leftJoin(seriesTranslations, and(eq(seriesTranslations.seriesId, series.id), eq(seriesTranslations.locale, locale)))
    .where(where)
  return rows.map(r => ({
    row: r.row,
    pub: toPublicSeries(r.row, { name: r.trName, description: r.trDescription, ctaText: r.trCtaText }),
  }))
}

const roCollator = new Intl.Collator('ro', { sensitivity: 'base' })

/** Published series with translated texts (Romanian fallback), sorted by translated name (Romanian collation). */
export async function listPublicSeries(locale: string): Promise<PublicSeries[]> {
  const rows = await queryPublishedSeries(locale)
  return rows
    .map(r => r.pub)
    .sort((a, b) => roCollator.compare(a.name, b.name) || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
}

/** A published series merged with its translation (field-wise Romanian fallback), or null (unknown or draft). */
export async function findSeriesBySlug(slug: string, locale: string): Promise<(PublicSeries & { id: string; updatedAt: Date }) | null> {
  if (!isSeriesSlug(slug)) return null
  const [found] = await queryPublishedSeries(locale, slug)
  return found ? { ...found.pub, id: found.row.id, updatedAt: found.row.updatedAt } : null
}

/**
 * Per series id: `itemCount` (publicly visible items, BR-066) and `upcomingCount` (of which
 * items with a startDate, i.e. upcoming or in-progress events). Kept here so the visibility
 * rule stays in one module (BR-025). Series without visible items are absent.
 */
export async function countVisibleBySeries(): Promise<Map<string, { itemCount: number; upcomingCount: number }>> {
  const rows = await db
    .select({
      seriesId: contentSeries.seriesId,
      itemCount: sql<number>`count(*)::int`,
      upcomingCount: sql<number>`count(*) FILTER (WHERE coalesce(trim(${contentItems.data}->>'startDate'), '') <> '')::int`,
    })
    .from(contentItems)
    .innerJoin(contentSeries, eq(contentSeries.contentItemId, contentItems.id))
    .where(visibilityFilter())
    .groupBy(contentSeries.seriesId)
  return new Map(rows.map(r => [r.seriesId, { itemCount: Number(r.itemCount), upcomingCount: Number(r.upcomingCount) }]))
}
