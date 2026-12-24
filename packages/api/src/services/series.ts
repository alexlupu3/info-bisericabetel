// Series (spec 10): create, update, publish, delete, translations and item assignment,
// shared by the admin REST handlers (routes/admin/series.ts, routes/admin/content.ts) and
// the remote MCP endpoint (routes/mcp.ts), so both surfaces return the same errors (ADR-024).
// Public reads (published series, visible items) live in services/public-content.ts.

import type { AdminSeries, SeriesTheme, SeriesTranslation } from '@betel/shared'
import {
  normalizeSeriesTheme, SERIES_ERRORS, SERIES_FEATURED_MAX, validateItemSeriesIds, validateSeriesFields,
  validateSeriesSlug, validateSeriesTheme,
} from '@betel/shared'
import { and, asc, eq, inArray, ne, sql } from 'drizzle-orm'
import { db } from '../db/client.js'
import { contentItems, contentSeries, languages, series, seriesFeaturedItems, seriesTranslations } from '../db/schema.js'
import { logAudit } from '../db/audit.js'
import { isUuid, NotFoundError, ValidationError } from './errors.js'
import { readCoverInfo } from './cover-image.js'
import { countVisibleBySeries, DEFAULT_LOCALE, notEndedFilter, seriesThemeOf } from './public-content.js'
import { scheduleSeriesTranslation, seriesHandEdits, type SeriesTranslatableKey } from './ai-translation.js'

export interface SeriesActor {
  userId?: string | null
  userEmail: string
  via: 'admin' | 'mcp'
}

type SeriesRow = typeof series.$inferSelect

/** A transaction or the db itself: anything that can run the assignment queries. */
type Executor = Pick<typeof db, 'select' | 'insert' | 'delete'>

const NOT_FOUND = 'series not found'

/** Fields a PATCH can change, as named in the audit log. */
const UPDATABLE_FIELDS = ['slug', 'name', 'description', 'coverImage', 'link', 'ctaText', 'theme', 'featuredItemIds']

// PostgreSQL unique violation, possibly wrapped by drizzle (DrizzleQueryError.cause).
function isUniqueViolation(e: unknown): boolean {
  const err = e as { code?: string; cause?: { code?: string } } | null
  return err?.code === '23505' || err?.cause?.code === '23505'
}

async function audit(actor: SeriesActor, action: string, entityId: string, detail: Record<string, unknown> = {}) {
  await logAudit({
    userId: actor.userId ?? undefined,
    userEmail: actor.userEmail,
    action,
    entityType: 'series',
    entityId,
    detail: actor.via === 'mcp' ? { ...detail, via: 'mcp' } : detail,
  })
}

// ── Reads ─────────────────────────────────────────────────────────

function toAdminSeries(
  row: SeriesRow,
  visible: { itemCount: number; upcomingCount: number } | undefined,
  assignmentCount: number,
  featuredItemIds: string[],
): AdminSeries {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    coverImage: row.coverImage,
    coverWidth: row.coverWidth,
    coverHeight: row.coverHeight,
    coverTransparent: row.coverTransparent,
    theme: seriesThemeOf(row),
    link: row.link,
    ctaText: row.ctaText,
    state: row.state,
    firstPublishedAt: row.firstPublishedAt ? row.firstPublishedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    itemCount: visible?.itemCount ?? 0,
    upcomingCount: visible?.upcomingCount ?? 0,
    assignmentCount,
    featuredItemIds,
  }
}

async function assignmentCounts(): Promise<Map<string, number>> {
  const rows = await db
    .select({ seriesId: contentSeries.seriesId, n: sql<number>`count(*)::int` })
    .from(contentSeries)
    .groupBy(contentSeries.seriesId)
  return new Map(rows.map(r => [r.seriesId, Number(r.n)]))
}

async function featuredIds(executor: Executor, seriesId?: string): Promise<Map<string, string[]>> {
  const rows = await executor.select().from(seriesFeaturedItems)
    .where(seriesId === undefined ? undefined : eq(seriesFeaturedItems.seriesId, seriesId))
    .orderBy(asc(seriesFeaturedItems.contentItemId))
  const out = new Map<string, string[]>()
  for (const r of rows) out.set(r.seriesId, [...(out.get(r.seriesId) ?? []), r.contentItemId])
  return out
}

/** Every series (drafts included) with its counts, sorted by name (`GET /api/admin/series`). */
export async function listAdminSeries(): Promise<AdminSeries[]> {
  const [rows, visible, assigned, featured] = await Promise.all([
    db.select().from(series).orderBy(asc(series.name), asc(series.slug)),
    countVisibleBySeries(),
    assignmentCounts(),
    featuredIds(db),
  ])
  return rows.map(row => toAdminSeries(row, visible.get(row.id), assigned.get(row.id) ?? 0, featured.get(row.id) ?? []))
}

/** One series with its counts; NotFoundError when unknown. */
export async function getAdminSeries(id: string): Promise<AdminSeries> {
  const row = await findRow(id)
  const [visible, [{ n }], featured] = await Promise.all([
    countVisibleBySeries(),
    db.select({ n: sql<number>`count(*)::int` }).from(contentSeries).where(eq(contentSeries.seriesId, id)),
    featuredIds(db, id),
  ])
  return toAdminSeries(row, visible.get(row.id), Number(n), featured.get(row.id) ?? [])
}

async function findRow(id: string): Promise<SeriesRow> {
  if (!isUuid(id)) throw new NotFoundError(NOT_FOUND)
  const [row] = await db.select().from(series).where(eq(series.id, id))
  if (!row) throw new NotFoundError(NOT_FOUND)
  return row
}

// ── Input parsing ─────────────────────────────────────────────────

function optionalString(body: Record<string, unknown>, key: string): string | undefined {
  const v = body[key]
  if (v === undefined) return undefined
  if (typeof v !== 'string') throw new ValidationError(`${key} must be a string`)
  return v
}

function optionalNullableString(body: Record<string, unknown>, key: string): string | null | undefined {
  const v = body[key]
  if (v === undefined) return undefined
  if (v === null) return null
  if (typeof v !== 'string') throw new ValidationError(`${key} must be a string or null`)
  return v.trim() === '' ? null : v.trim()
}

/** A cover must be a root-relative path (an upload) or an absolute http(s) URL. */
function validCover(coverImage: string | null | undefined): string | null | undefined {
  if (coverImage == null) return coverImage
  if (/^https?:\/\//i.test(coverImage) || /^\/(?![/\\])/.test(coverImage)) return coverImage
  throw new ValidationError('coverImage must be a root-relative path or an http(s) URL')
}

/** The theme columns to write: undefined when the body leaves `theme` out, all null for `null` (FR-140). */
function themeColumns(theme: unknown) {
  if (theme === undefined) return undefined
  const error = validateSeriesTheme(theme)
  if (error) throw new ValidationError(error)
  const t = theme === null ? null : normalizeSeriesTheme(theme as SeriesTheme)
  return {
    themeLightBackground: t?.light.background ?? null,
    themeLightText: t?.light.text ?? null,
    themeDarkBackground: t?.dark.background ?? null,
    themeDarkText: t?.dark.text ?? null,
  }
}

/**
 * Replaces the featured items of a series (FR-143), inside the series write's transaction.
 * Stored items that no longer count (deleted, ended, or meanwhile a member) are dropped without an
 * error, so a form that sends its whole list back can always be saved; a new one is rejected.
 */
async function setFeaturedItems(tx: Executor, seriesId: string, input: unknown): Promise<string[]> {
  if (!Array.isArray(input) || input.some(id => typeof id !== 'string')) throw new ValidationError(SERIES_ERRORS.featuredShape)
  const ids = [...new Set((input as string[]).map(id => id.toLowerCase()))]
  if (!ids.every(isUuid)) throw new ValidationError(SERIES_ERRORS.featuredUnknown)

  const stored = new Set((await featuredIds(tx, seriesId)).get(seriesId) ?? [])
  const found = ids.length === 0 ? [] : await tx
    .select({ id: contentItems.id, current: notEndedFilter() })
    .from(contentItems)
    .where(and(inArray(contentItems.id, ids), ne(contentItems.state, 'deleted')))
  const current = new Map(found.map(r => [r.id, r.current]))
  const members = ids.length === 0 ? [] : await tx
    .select({ id: contentSeries.contentItemId })
    .from(contentSeries)
    .where(and(eq(contentSeries.seriesId, seriesId), inArray(contentSeries.contentItemId, ids)))
  const memberIds = new Set(members.map(r => r.id))

  const added = ids.filter(id => !stored.has(id))
  if (added.some(id => !current.has(id))) throw new ValidationError(SERIES_ERRORS.featuredUnknown)
  if (added.some(id => memberIds.has(id))) throw new ValidationError(SERIES_ERRORS.featuredMember)
  const kept = ids.filter(id => current.get(id) && !memberIds.has(id))
  if (kept.length > SERIES_FEATURED_MAX) throw new ValidationError(SERIES_ERRORS.featuredTooMany)

  await tx.delete(seriesFeaturedItems).where(eq(seriesFeaturedItems.seriesId, seriesId))
  if (kept.length > 0) await tx.insert(seriesFeaturedItems).values(kept.map(contentItemId => ({ seriesId, contentItemId })))
  return kept.sort()
}

function asBody(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new ValidationError('body must be an object')
  return input as Record<string, unknown>
}

async function assertSlugFree(slug: string, exceptId?: string): Promise<void> {
  const where = exceptId ? and(eq(series.slug, slug), ne(series.id, exceptId)) : eq(series.slug, slug)
  const [row] = await db.select({ id: series.id }).from(series).where(where)
  if (row) throw new ValidationError(SERIES_ERRORS.slugInUse)
}

function translatableSource(row: Pick<SeriesRow, 'name' | 'description' | 'ctaText'>) {
  return { name: row.name, description: row.description, ctaText: row.ctaText }
}

// ── Writes ────────────────────────────────────────────────────────

/** Creates a draft series (FR-116, FR-117). Returns it with its counts. */
export async function createSeries(input: unknown, actor: SeriesActor): Promise<AdminSeries> {
  const body = asBody(input)
  const slug = typeof body.slug === 'string' ? body.slug : ''
  const slugError = validateSeriesSlug(slug)
  if (slugError) throw new ValidationError(slugError)
  if (body.name !== undefined && typeof body.name !== 'string') throw new ValidationError('name must be a string')
  const name = typeof body.name === 'string' ? body.name.trim() : ''
  const description = optionalString(body, 'description') ?? ''
  const coverImage = validCover(optionalNullableString(body, 'coverImage')) ?? null
  const link = optionalNullableString(body, 'link') ?? null
  const ctaText = optionalNullableString(body, 'ctaText') ?? null
  const fieldError = validateSeriesFields({ name, description, link, ctaText })
  if (fieldError) throw new ValidationError(fieldError)
  const theme = themeColumns(body.theme)
  await assertSlugFree(slug)
  const cover = await readCoverInfo(coverImage)

  let row: SeriesRow
  let featured: string[]
  try {
    ;({ row, featured } = await db.transaction(async tx => {
      const [row] = await tx.insert(series)
        .values({ slug, name, description, coverImage, ...cover, ...theme, link, ctaText, state: 'draft' }).returning()
      const featured = body.featuredItemIds === undefined ? [] : await setFeaturedItems(tx, row.id, body.featuredItemIds)
      return { row, featured }
    }))
  } catch (e) {
    if (isUniqueViolation(e)) throw new ValidationError(SERIES_ERRORS.slugInUse)
    throw e
  }
  scheduleSeriesTranslation(row.id, translatableSource(row))
  await audit(actor, 'series.create', row.id, { slug, name })
  return toAdminSeries(row, undefined, 0, featured)
}

/**
 * Partial update (FR-116); `slug` only while the series has never been published (BR-068).
 * The row is locked from the read to the write, so the slug lock and the merged-field rules
 * (a CTA needs a link) hold against a concurrent publish or update.
 */
export async function updateSeries(id: string, input: unknown, actor: SeriesActor): Promise<AdminSeries> {
  const body = asBody(input)
  if (!isUuid(id)) throw new NotFoundError(NOT_FOUND)

  const { existing, row, slug } = await db.transaction(async tx => {
    const [existing] = await tx.select().from(series).where(eq(series.id, id)).for('update')
    if (!existing) throw new NotFoundError(NOT_FOUND)

    const slugInput = body.slug
    let slug: string | undefined
    if (slugInput !== undefined) {
      if (typeof slugInput !== 'string') throw new ValidationError(SERIES_ERRORS.slugPattern)
      if (slugInput !== existing.slug) {
        // FR-117 error order: pattern, length, in use, locked.
        const slugError = validateSeriesSlug(slugInput)
        if (slugError) throw new ValidationError(slugError)
        await assertSlugFree(slugInput, id)
        if (existing.firstPublishedAt) throw new ValidationError(SERIES_ERRORS.slugLocked)
        slug = slugInput
      }
    }

    if (body.name !== undefined && typeof body.name !== 'string') throw new ValidationError('name must be a string')
    const name = typeof body.name === 'string' ? body.name.trim() : undefined
    const description = optionalString(body, 'description')
    const coverImage = validCover(optionalNullableString(body, 'coverImage'))
    const link = optionalNullableString(body, 'link')
    const ctaText = optionalNullableString(body, 'ctaText')

    const merged = {
      name: name ?? existing.name,
      description: description ?? existing.description,
      link: link !== undefined ? link : existing.link,
      ctaText: ctaText !== undefined ? ctaText : existing.ctaText,
    }
    const fieldError = validateSeriesFields(merged)
    if (fieldError) throw new ValidationError(fieldError)
    const theme = themeColumns(body.theme)
    const cover = coverImage !== undefined && coverImage !== existing.coverImage ? await readCoverInfo(coverImage) : undefined
    if (body.featuredItemIds !== undefined) await setFeaturedItems(tx, existing.id, body.featuredItemIds)

    let row: SeriesRow
    try {
      ;[row] = await tx.update(series).set({
        ...(slug !== undefined && { slug }),
        ...(name !== undefined && { name }),
        ...(description !== undefined && { description }),
        ...(coverImage !== undefined && { coverImage }),
        ...cover,
        ...theme,
        ...(link !== undefined && { link }),
        ...(ctaText !== undefined && { ctaText }),
        updatedAt: new Date(),
      }).where(eq(series.id, id)).returning()
    } catch (e) {
      if (isUniqueViolation(e)) throw new ValidationError(SERIES_ERRORS.slugInUse)
      throw e
    }
    return { existing, row, slug }
  })

  const changedKeys = (['name', 'description', 'ctaText'] as SeriesTranslatableKey[])
    .filter(k => (row[k] ?? null) !== (existing[k] ?? null))
  const changedFields = Object.keys(body).filter(k => UPDATABLE_FIELDS.includes(k))
  // Queued before any other await, so translation jobs queue in the order the saves committed.
  if (changedKeys.length > 0) scheduleSeriesTranslation(id, translatableSource(row), changedKeys)
  await audit(actor, 'series.update', id, { fields: changedFields, ...(slug !== undefined && { slug }) })
  return getAdminSeries(id)
}

/** Publishes a series; the first publish sets `first_published_at` and locks the slug (BR-068). */
export async function publishSeries(id: string, actor: SeriesActor): Promise<AdminSeries> {
  await findRow(id)
  await db.update(series).set({
    state: 'published',
    firstPublishedAt: sql`COALESCE(${series.firstPublishedAt}, now())`,
    updatedAt: new Date(),
  }).where(eq(series.id, id))
  await audit(actor, 'series.publish', id)
  return getAdminSeries(id)
}

/** Back to draft: the page, feed and item labels disappear; assignments are kept (BR-067). */
export async function unpublishSeries(id: string, actor: SeriesActor): Promise<AdminSeries> {
  await findRow(id)
  await db.update(series).set({ state: 'draft', updatedAt: new Date() }).where(eq(series.id, id))
  await audit(actor, 'series.unpublish', id)
  return getAdminSeries(id)
}

/** Hard delete; assignments and translations cascade, items stay untouched (BR-069). */
export async function deleteSeries(id: string, actor: SeriesActor): Promise<void> {
  const row = await findRow(id)
  await db.delete(series).where(eq(series.id, id))
  await audit(actor, 'series.delete', id, { slug: row.slug, name: row.name })
}

// ── Translations (FR-119) ─────────────────────────────────────────

function toTranslation(row: typeof seriesTranslations.$inferSelect): SeriesTranslation {
  return { id: row.id, seriesId: row.seriesId, locale: row.locale, name: row.name, description: row.description, ctaText: row.ctaText }
}

export async function listSeriesTranslations(id: string): Promise<SeriesTranslation[]> {
  await findRow(id)
  const rows = await db.select().from(seriesTranslations)
    .where(eq(seriesTranslations.seriesId, id))
    .orderBy(asc(seriesTranslations.locale))
  return rows.map(toTranslation)
}

/**
 * Saves one locale. Empty fields are stored as null (Romanian fallback); the translated name
 * and CTA text follow the same length limits as the Romanian ones. A missing field is set to
 * null in `replace` mode (the admin form sends every field) and kept in `merge` mode.
 */
async function saveSeriesTranslation(
  id: string, locale: string, input: unknown, actor: SeriesActor, mode: 'replace' | 'merge',
): Promise<SeriesTranslation> {
  const body = asBody(input)
  await findRow(id)
  const [lang] = await db.select({ code: languages.code }).from(languages).where(eq(languages.code, locale))
  if (!lang) throw new ValidationError('invalid locale')
  // Public reads of the default locale use the series row and would ignore a translation of it.
  if (locale === DEFAULT_LOCALE) throw new ValidationError('the default locale has no translation; update the series itself')

  const fields: Partial<Record<SeriesTranslatableKey, string | null>> = {}
  for (const key of ['name', 'description', 'ctaText'] as const) {
    const value = optionalNullableString(body, key)
    if (value !== undefined) fields[key] = value
    else if (mode === 'replace') fields[key] = null
  }
  if (Object.keys(fields).length === 0) throw new ValidationError('name, description or ctaText is required')

  // The series row lock orders this save against a background translation of the same series
  // (scheduleSeriesTranslation): a job that is still pending will not overwrite these fields.
  const saved = await db.transaction(async tx => {
    const [row] = await tx.select().from(series).where(eq(series.id, id)).for('update')
    if (!row) throw new NotFoundError(NOT_FOUND)
    // Validate against the Romanian row: a translated name may be empty (fallback), a translated
    // CTA text needs the shared link like the Romanian one.
    const fieldError = validateSeriesFields({ ...fields, name: fields.name ?? row.name, link: row.link })
    if (fieldError) throw new ValidationError(fieldError)

    const values = { ...fields, updatedAt: new Date() }
    const [translation] = await tx.insert(seriesTranslations)
      .values({ seriesId: id, locale, ...values })
      .onConflictDoUpdate({ target: [seriesTranslations.seriesId, seriesTranslations.locale], set: values })
      .returning()
    seriesHandEdits.mark(id, locale, Object.keys(fields))
    return translation
  })
  await audit(actor, 'series.translation.upsert', id, { locale, ...(mode === 'merge' && { fields: Object.keys(fields) }) })
  return toTranslation(saved)
}

/** Creates or replaces one locale (`PUT`). */
export function upsertSeriesTranslation(id: string, locale: string, input: unknown, actor: SeriesActor): Promise<SeriesTranslation> {
  return saveSeriesTranslation(id, locale, input, actor, 'replace')
}

/** Creates one locale or changes only the given fields of it (`PATCH`, MCP). */
export function updateSeriesTranslation(id: string, locale: string, input: unknown, actor: SeriesActor): Promise<SeriesTranslation> {
  return saveSeriesTranslation(id, locale, input, actor, 'merge')
}

export async function deleteSeriesTranslation(id: string, locale: string, actor: SeriesActor): Promise<void> {
  await findRow(id)
  await db.delete(seriesTranslations)
    .where(and(eq(seriesTranslations.seriesId, id), eq(seriesTranslations.locale, locale)))
  await audit(actor, 'series.translation.delete', id, { locale })
}

// ── Item assignment (FR-118) ──────────────────────────────────────

/**
 * Validates an item's series id list: an array of distinct strings (duplicates collapse), at
 * most two, every id an existing series (drafts included). Returns the distinct ids.
 */
export async function normalizeItemSeriesIds(ids: unknown, executor: Executor = db): Promise<string[]> {
  const shapeError = validateItemSeriesIds(ids)
  if (shapeError) throw new ValidationError(shapeError)
  if (!(ids as string[]).every(isUuid)) throw new ValidationError(SERIES_ERRORS.unknownSeries)
  // UUIDs are case-insensitive: canonical lower case, so two spellings of one id collapse.
  const distinct = [...new Set((ids as string[]).map(id => id.toLowerCase()))]
  if (distinct.length === 0) return distinct
  const found = await executor.select({ id: series.id }).from(series).where(inArray(series.id, distinct))
  if (found.length !== distinct.length) throw new ValidationError(SERIES_ERRORS.unknownSeries)
  return distinct
}

/**
 * Replaces an item's series set. Meant to run inside the content write's transaction, so a
 * ValidationError rolls the whole write back.
 */
export async function setItemSeries(tx: Executor, itemId: string, seriesIds: unknown): Promise<string[]> {
  const ids = await normalizeItemSeriesIds(seriesIds, tx)
  await tx.delete(contentSeries).where(eq(contentSeries.contentItemId, itemId))
  if (ids.length > 0) {
    await tx.insert(contentSeries).values(ids.map(seriesId => ({ contentItemId: itemId, seriesId })))
  }
  return ids
}

/** Copies the series of one item to another (duplication, BR-069). */
export async function copyItemSeries(tx: Executor, fromItemId: string, toItemId: string): Promise<void> {
  const rows = await tx.select({ seriesId: contentSeries.seriesId }).from(contentSeries)
    .where(eq(contentSeries.contentItemId, fromItemId))
  if (rows.length > 0) {
    await tx.insert(contentSeries).values(rows.map(r => ({ contentItemId: toItemId, seriesId: r.seriesId })))
  }
}

/**
 * Assigned series (drafts included) per item id, sorted by series name: ids for the admin
 * content API, slugs for the MCP card tools. Items without series are absent from the map.
 */
export async function seriesByItem(itemIds: string[]): Promise<Map<string, Array<{ id: string; slug: string }>>> {
  const out = new Map<string, Array<{ id: string; slug: string }>>()
  if (itemIds.length === 0) return out
  const rows = await db
    .select({ itemId: contentSeries.contentItemId, id: series.id, slug: series.slug })
    .from(contentSeries)
    .innerJoin(series, eq(series.id, contentSeries.seriesId))
    .where(inArray(contentSeries.contentItemId, itemIds))
    .orderBy(asc(series.name), asc(series.slug))
  for (const r of rows) {
    const list = out.get(r.itemId) ?? []
    list.push({ id: r.id, slug: r.slug })
    out.set(r.itemId, list)
  }
  return out
}

/** Adds `seriesIds` (assigned, drafts included) to admin content rows. */
export async function withSeriesIds<T extends { id: string }>(items: T[]): Promise<Array<T & { seriesIds: string[] }>> {
  const map = await seriesByItem(items.map(i => i.id))
  return items.map(i => ({ ...i, seriesIds: (map.get(i.id) ?? []).map(s => s.id) }))
}

/**
 * MCP (FR-127): series slugs (drafts included) → ids, with the FR-118 errors. Duplicates
 * collapse; more than two distinct slugs or an unknown slug is an error.
 */
export async function resolveSeriesSlugs(slugs: unknown): Promise<string[]> {
  if (!Array.isArray(slugs) || slugs.some(s => typeof s !== 'string')) throw new ValidationError('series must be an array of slugs')
  const distinct = [...new Set(slugs as string[])]
  const shapeError = validateItemSeriesIds(distinct)
  if (shapeError) throw new ValidationError(shapeError)
  if (distinct.length === 0) return []
  const rows = await db.select({ id: series.id, slug: series.slug }).from(series).where(inArray(series.slug, distinct))
  if (rows.length !== distinct.length) throw new ValidationError(SERIES_ERRORS.unknownSeries)
  const bySlug = new Map(rows.map(r => [r.slug, r.id]))
  return distinct.map(s => bySlug.get(s)!)
}
