import type { FastifyInstance } from 'fastify'
import { eq, ne, asc, and, sql } from 'drizzle-orm'
import { db } from '../../db/client.js'
import { contentItems, groups, contentTranslations, languages, sites as sitesTable, analyticsEvents, auditLog } from '../../db/schema.js'
import { logAudit } from '../../db/audit.js'
import { scheduleContentTranslation } from '../../services/ai-translation.js'
import { resortGroupChronologically } from '../../services/group-order.js'
import { parseExpiresAt } from '../../services/time.js'
import { invalidContentData } from '../../services/content-validation.js'
import { applyLocation } from '../../services/event-location.js'
import { dropTranslatedLocation } from '../../services/content-translations.js'
import { copyItemSeries, normalizeItemSeriesIds, setItemSeries, withSeriesIds } from '../../services/series.js'
import { isServiceError } from '../../services/errors.js'

type ItemBody = {
  type: string
  sites?: string[]
  exclusiveSite?: string | null
  groupId?: string | null
  expiresAt?: string | null
  data?: Record<string, unknown>
  /** Spec 10 FR-118: replaces the item's series set; omitted keeps it (PATCH), [] clears it. */
  seriesIds?: unknown
}

// Validate that a non-empty exclusiveSite refers to a real site slug.
async function siteSlugExists(slug: string): Promise<boolean> {
  const [row] = await db.select({ slug: sitesTable.slug })
    .from(sitesTable)
    .where(eq(sitesTable.slug, slug))
  return !!row
}

type OrderBody = { order: string[] }

function adminOnly(req: any, reply: any, done: any) {
  const role = (req.user as any)?.role
  if (role !== 'admin' && role !== 'super-admin') {
    reply.code(403).send({ error: 'Forbidden' })
    return
  }
  done()
}

export async function adminContentRoutes(app: FastifyInstance) {
  const auth = [app.authenticate, adminOnly]

  // List all items (excluding soft-deleted) for the admin
  app.get('/admin/content', { preHandler: auth }, async () => {
    const items = await db.select().from(contentItems)
      .where(ne(contentItems.state, 'deleted'))
      .orderBy(asc(contentItems.orderPosition))
    return { items: await withSeriesIds(items) }
  })

  // List soft-deleted items for the archive page
  app.get('/admin/content/deleted', { preHandler: auth }, async () => {
    const items = await db.select().from(contentItems)
      .where(eq(contentItems.state, 'deleted'))
      .orderBy(asc(contentItems.updatedAt))
    return { items: await withSeriesIds(items) }
  })

  // Create
  app.post<{ Body: ItemBody }>('/admin/content', { preHandler: auth }, async (req, reply) => {
    const { type, sites = [], exclusiveSite = null, groupId = null, expiresAt = null, data = {}, seriesIds } = req.body
    if (!type) return reply.code(400).send({ error: 'type is required' })
    // applyLocation normalises data.location in place (FR-090) before it is stored.
    const dataError = applyLocation(type, data) ?? invalidContentData(type, data)
    if (dataError) return reply.code(400).send({ error: dataError })
    const parsedExpiresAt = expiresAt ? parseExpiresAt(expiresAt) : null
    if (parsedExpiresAt === undefined) return reply.code(400).send({ error: 'invalid expiresAt' })

    // Normalise exclusiveSite: empty string → null. When set, validate the slug
    // and force sites=[] so the two scoping concepts never coexist on one row.
    const normalizedExclusive = exclusiveSite && exclusiveSite.length > 0 ? exclusiveSite : null
    if (normalizedExclusive) {
      if (!(await siteSlugExists(normalizedExclusive))) {
        return reply.code(400).send({ error: 'invalid exclusiveSite' })
      }
    }
    const finalSites = normalizedExclusive ? [] : sites

    // Series (FR-118): validated up front for a clean 400; written inside the insert transaction.
    let finalSeriesIds: string[] = []
    if (seriesIds !== undefined) {
      try {
        finalSeriesIds = await normalizeItemSeriesIds(seriesIds)
      } catch (e) {
        if (isServiceError(e)) return reply.code(e.status).send({ error: e.message })
        throw e
      }
    }

    // Advisory lock 1001 serialises concurrent inserts so MAX+1 is race-free.
    const item = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(1001)`)
      const [{ max }] = await tx.select({ max: sql<number>`COALESCE(MAX(order_position), -1)` })
        .from(contentItems)
      const [row] = await tx.insert(contentItems).values({
        type,
        sites: finalSites,
        exclusiveSite: normalizedExclusive,
        groupId: groupId ?? null,
        expiresAt: parsedExpiresAt,
        data,
        orderPosition: max + 1,
        state: 'draft',
      }).returning()
      if (finalSeriesIds.length > 0) await setItemSeries(tx, row.id, finalSeriesIds)
      return row
    })

    // When inserted into a group, reorder the whole group chronologically by startDate.
    // This ensures programmatic creation (MCP, integrations) places items correctly without
    // requiring a separate reorder call from the caller.
    let finalOrderPosition = item.orderPosition
    if (groupId) {
      // Fall back to the temporary position if the item is somehow missing from the group.
      finalOrderPosition = (await resortGroupChronologically(groupId, item.id)) ?? item.orderPosition
    }

    const actor = req.user as any
    await logAudit({
      userId: actor.sub,
      userEmail: actor.email ?? '',
      action: 'content.create',
      entityId: item.id,
      detail: { type, exclusiveSite: normalizedExclusive, ...(finalSeriesIds.length > 0 && { seriesIds: finalSeriesIds }) },
    })
    if (Object.keys(data).length > 0) scheduleContentTranslation(item.id, data)
    return reply.code(201).send({ ...item, orderPosition: finalOrderPosition, seriesIds: finalSeriesIds })
  })

  // Get single
  app.get<{ Params: { id: string } }>('/admin/content/:id', { preHandler: auth }, async (req, reply) => {
    const [item] = await db.select().from(contentItems).where(eq(contentItems.id, req.params.id))
    if (!item) return reply.code(404).send({ error: 'Not found' })
    const [withSeries] = await withSeriesIds([item])
    return withSeries
  })

  // Update
  app.patch<{ Params: { id: string }; Body: Partial<ItemBody> & { state?: string; pinnedInGroup?: unknown } }>(
    '/admin/content/:id', { preHandler: auth }, async (req, reply) => {
      const { id } = req.params
      const [existing] = await db.select().from(contentItems).where(eq(contentItems.id, id))
      if (!existing) return reply.code(404).send({ error: 'Not found' })

      const { type, sites, exclusiveSite, groupId, expiresAt, data, state, pinnedInGroup, seriesIds } = req.body

      // Series (FR-118): an omitted seriesIds keeps the current set, [] clears it.
      let nextSeriesIds: string[] | undefined
      if (seriesIds !== undefined) {
        try {
          nextSeriesIds = await normalizeItemSeriesIds(seriesIds)
        } catch (e) {
          if (isServiceError(e)) return reply.code(e.status).send({ error: e.message })
          throw e
        }
      }

      // Group pin (FR-103, BR-057): a boolean, only allowed on an item that ends up in a group.
      // Any change of the stored group_id clears it unless this patch pins it in the new group;
      // resending the same groupId (the edit form does on every save) keeps it.
      if (pinnedInGroup !== undefined && typeof pinnedInGroup !== 'boolean') {
        return reply.code(400).send({ error: 'pinnedInGroup must be a boolean' })
      }
      const resultingGroupId = groupId !== undefined ? (groupId || null) : existing.groupId
      if (pinnedInGroup === true && resultingGroupId === null) {
        return reply.code(400).send({ error: 'pinnedInGroup requires a group' })
      }
      const groupChanged = resultingGroupId !== existing.groupId
      const pinPatch: { pinnedInGroup: boolean } | undefined = pinnedInGroup !== undefined
        ? { pinnedInGroup }
        : (groupChanged ? { pinnedInGroup: false } : undefined)

      const parsedExpiresAt = expiresAt ? parseExpiresAt(expiresAt) : null
      if (parsedExpiresAt === undefined) return reply.code(400).send({ error: 'invalid expiresAt' })

      // Normalise exclusiveSite from the request and decide what the resulting state will be.
      // Treat empty string as null; only validate when it's actually changing to a non-null value.
      const exclusiveProvided = exclusiveSite !== undefined
      const normalizedExclusive = exclusiveProvided
        ? (exclusiveSite && exclusiveSite.length > 0 ? exclusiveSite : null)
        : existing.exclusiveSite
      if (exclusiveProvided && normalizedExclusive) {
        if (!(await siteSlugExists(normalizedExclusive))) {
          return reply.code(400).send({ error: 'invalid exclusiveSite' })
        }
      }

      // Clearing exclusivity changes visibility scope: an exclusive row has sites=[], which
      // would otherwise mean "all sites" once exclusiveSite is null. Require the caller to
      // state the new sites scope explicitly so we never silently widen visibility.
      const clearingExclusive = exclusiveProvided
        && normalizedExclusive === null
        && existing.exclusiveSite !== null
      if (clearingExclusive && sites === undefined) {
        return reply.code(400).send({ error: 'sites is required when clearing exclusiveSite' })
      }

      // If the resulting row will be exclusive, sites[] must be empty regardless of what
      // the request asked for. Otherwise, honour an explicit sites field if present.
      const sitesPatch: { sites: string[] } | undefined = normalizedExclusive !== null
        ? { sites: [] }
        : (sites !== undefined ? { sites } : undefined)

      // Merge incoming data fields into the existing JSONB — null values remove the key.
      // This gives true PATCH semantics: unmentioned fields are preserved, not cleared.
      let mergedData: Record<string, unknown> | undefined
      if (data !== undefined) {
        mergedData = { ...(existing.data as Record<string, unknown>) }
        for (const [k, v] of Object.entries(data as Record<string, unknown>)) {
          if (v === null) {
            delete mergedData[k]
          } else {
            mergedData[k] = v
          }
        }
      }

      // Validate the resulting data, not the patch: required field, event dates (a new
      // startDate is checked against the stored endDate and vice versa) and the start
      // time (a PATCH that makes a timed event multi-day must also clear startTime, BR-035).
      // The location rule also runs on the resulting type, so a type change away from card
      // must clear data.location (BR-050); it normalises mergedData in place.
      const resultingType = type ?? existing.type
      const finalData = (mergedData ?? { ...((existing.data ?? {}) as Record<string, unknown>) }) as Record<string, unknown>
      const dataError = applyLocation(resultingType, finalData) ?? invalidContentData(resultingType, finalData)
      if (dataError) return reply.code(400).send({ error: dataError })

      const updated = await db.transaction(async (tx) => {
        const [row] = await tx.update(contentItems).set({
          ...(type    !== undefined && { type }),
          ...(sitesPatch ?? {}),
          ...(exclusiveProvided && { exclusiveSite: normalizedExclusive }),
          ...(groupId !== undefined && { groupId: resultingGroupId }),
          ...(pinPatch ?? {}),
          ...(expiresAt !== undefined && { expiresAt: parsedExpiresAt }),
          ...(mergedData !== undefined && { data: mergedData }),
          ...(state   !== undefined && { state }),
          updatedAt: new Date(),
        }).where(eq(contentItems.id, id)).returning()
        if (nextSeriesIds !== undefined) await setItemSeries(tx, id, nextSeriesIds)
        return row
      })

      const actor = req.user as any
      await logAudit({
        userId: actor.sub,
        userEmail: actor.email ?? '',
        action: 'content.update',
        entityId: id,
        detail: {
          ...(exclusiveProvided && { exclusiveSite: normalizedExclusive }),
          ...(pinnedInGroup !== undefined && { pinnedInGroup }),
          ...(nextSeriesIds !== undefined && { seriesIds: nextSeriesIds }),
        },
      })
      if (data !== undefined && Object.keys(data).length > 0) {
        const oldData = (existing.data ?? {}) as Record<string, unknown>
        const newData = updated.data as Record<string, unknown>
        // Compare stored values (after normalisation); keys the write removed are not sent.
        const changedKeys = Object.keys(data as Record<string, unknown>).filter(
          k => k in newData && JSON.stringify(oldData[k]) !== JSON.stringify(newData[k])
        )
        if (changedKeys.length > 0) scheduleContentTranslation(id, newData, changedKeys)
        if ('location' in oldData && !('location' in newData)) await dropTranslatedLocation(id)
      }
      const [withSeries] = await withSeriesIds([updated])
      return withSeries
    }
  )

  // Soft-delete (move to archive)
  app.delete<{ Params: { id: string } }>('/admin/content/:id', { preHandler: auth }, async (req, reply) => {
    const [item] = await db.select().from(contentItems).where(eq(contentItems.id, req.params.id))
    if (!item) return reply.code(404).send({ error: 'Not found' })
    await db.update(contentItems)
      .set({ state: 'deleted', updatedAt: new Date() })
      .where(eq(contentItems.id, req.params.id))
    const actor = req.user as any
    await logAudit({ userId: actor.sub, userEmail: actor.email ?? '', action: 'content.delete', entityId: req.params.id })
    return reply.code(204).send()
  })

  // Duplicate
  app.post<{ Params: { id: string } }>('/admin/content/:id/duplicate', { preHandler: auth }, async (req, reply) => {
    const [original] = await db.select().from(contentItems).where(eq(contentItems.id, req.params.id))
    if (!original) return reply.code(404).send({ error: 'Not found' })

    const mediaFields: Record<string, string[]> = {
      card:     ['thumbnail'],
      poster:   ['imageUrl'],
    }
    const fieldsToStrip = mediaFields[original.type] ?? []
    const clonedData = { ...(original.data as Record<string, unknown>) }
    for (const f of fieldsToStrip) delete clonedData[f]

    const item = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(1001)`)
      const [{ max }] = await tx.select({ max: sql<number>`COALESCE(MAX(order_position), -1)` })
        .from(contentItems)
      const [row] = await tx.insert(contentItems).values({
        type: original.type,
        sites: original.sites,
        exclusiveSite: original.exclusiveSite,
        groupId: original.groupId,
        // The group pin is never copied (BR-058).
        pinnedInGroup: false,
        expiresAt: original.expiresAt,
        data: clonedData,
        orderPosition: max + 1,
        state: 'draft',
      }).returning()
      // Series assignments are copied (BR-069).
      await copyItemSeries(tx, original.id, row.id)
      return row
    })

    const actor = req.user as any
    await logAudit({
      userId: actor.sub,
      userEmail: actor.email ?? '',
      action: 'content.duplicate',
      entityId: item.id,
      detail: { sourceId: original.id, type: original.type },
    })
    if (Object.keys(clonedData).length > 0) scheduleContentTranslation(item.id, clonedData)
    const [withSeries] = await withSeriesIds([item])
    return reply.code(201).send(withSeries)
  })

  // Restore from archive
  app.post<{ Params: { id: string } }>('/admin/content/:id/restore', { preHandler: auth }, async (req, reply) => {
    const [item] = await db.select().from(contentItems).where(eq(contentItems.id, req.params.id))
    if (!item) return reply.code(404).send({ error: 'Not found' })
    const [updated] = await db.update(contentItems)
      .set({ state: 'draft', groupId: null, pinnedInGroup: false, updatedAt: new Date() })
      .where(eq(contentItems.id, req.params.id))
      .returning()
    const actor = req.user as any
    await logAudit({ userId: actor.sub, userEmail: actor.email ?? '', action: 'content.restore', entityId: req.params.id })
    const [withSeries] = await withSeriesIds([updated])
    return withSeries
  })

  // Permanent delete (from archive)
  app.delete<{ Params: { id: string } }>('/admin/content/:id/permanent', { preHandler: auth }, async (req, reply) => {
    const [item] = await db.select().from(contentItems).where(eq(contentItems.id, req.params.id))
    if (!item) return reply.code(404).send({ error: 'Not found' })
    await db.delete(analyticsEvents).where(eq(analyticsEvents.itemId, req.params.id))
    await db.delete(auditLog).where(eq(auditLog.entityId, req.params.id))
    await db.delete(contentItems).where(eq(contentItems.id, req.params.id))
    const actor = req.user as any
    await logAudit({ userId: actor.sub, userEmail: actor.email ?? '', action: 'content.permanent-delete', entityId: req.params.id })
    return reply.code(204).send()
  })

  // Reorder within-group — accepts ordered array of item IDs; returns all items
  app.put<{ Body: OrderBody }>('/admin/content/order', { preHandler: auth }, async (req, reply) => {
    const { order } = req.body
    if (!Array.isArray(order)) return reply.code(400).send({ error: 'order must be an array' })

    await db.transaction(async tx => {
      for (let i = 0; i < order.length; i++) {
        await tx.update(contentItems)
          .set({ orderPosition: i, updatedAt: new Date() })
          .where(eq(contentItems.id, order[i]))
      }
    })

    const items = await db.select().from(contentItems)
      .where(ne(contentItems.state, 'deleted'))
      .orderBy(asc(contentItems.orderPosition))
    return { items: await withSeriesIds(items) }
  })

  // Reorder root-level — accepts ordered array of { id, kind } entries (items and groups interleaved);
  // returns all items and groups so the client can update its cache without a second GET request.
  app.put<{ Body: { order: Array<{ id: string; kind: string }> } }>(
    '/admin/content/root-order', { preHandler: auth }, async (req, reply) => {
      const { order } = req.body
      if (!Array.isArray(order)) return reply.code(400).send({ error: 'order must be an array' })

      await db.transaction(async tx => {
        for (let i = 0; i < order.length; i++) {
          const { id, kind } = order[i]
          if (kind === 'group') {
            await tx.update(groups)
              .set({ orderPosition: i, updatedAt: new Date() })
              .where(eq(groups.id, id))
          } else {
            await tx.update(contentItems)
              .set({ orderPosition: i, updatedAt: new Date() })
              .where(eq(contentItems.id, id))
          }
        }
      })

      const [items, allGroups] = await Promise.all([
        db.select().from(contentItems)
          .where(ne(contentItems.state, 'deleted'))
          .orderBy(asc(contentItems.orderPosition)),
        db.select().from(groups).orderBy(asc(groups.orderPosition)),
      ])
      return { items: await withSeriesIds(items), groups: allGroups }
    }
  )

  // Publish / archive shortcuts
  app.post<{ Params: { id: string } }>('/admin/content/:id/publish', { preHandler: auth }, async (req, reply) => {
    const [item] = await db.select().from(contentItems).where(eq(contentItems.id, req.params.id))
    if (!item) return reply.code(404).send({ error: 'Not found' })
    const [updated] = await db.update(contentItems)
      .set({ state: 'published', updatedAt: new Date() })
      .where(eq(contentItems.id, req.params.id))
      .returning()
    const actor = req.user as any
    await logAudit({ userId: actor.sub, userEmail: actor.email ?? '', action: 'content.publish', entityId: req.params.id })
    const [withSeries] = await withSeriesIds([updated])
    return withSeries
  })

  app.post<{ Params: { id: string } }>('/admin/content/:id/archive', { preHandler: auth }, async (req, reply) => {
    const [item] = await db.select().from(contentItems).where(eq(contentItems.id, req.params.id))
    if (!item) return reply.code(404).send({ error: 'Not found' })
    const [updated] = await db.update(contentItems)
      .set({ state: 'archived', updatedAt: new Date() })
      .where(eq(contentItems.id, req.params.id))
      .returning()
    const actor = req.user as any
    await logAudit({ userId: actor.sub, userEmail: actor.email ?? '', action: 'content.archive', entityId: req.params.id })
    const [withSeries] = await withSeriesIds([updated])
    return withSeries
  })

  // ── Content translations ──────────────────────────────────────────────

  // List translations for a content item
  app.get<{ Params: { id: string } }>(
    '/admin/content/:id/translations', { preHandler: auth }, async (req, reply) => {
      const [item] = await db.select().from(contentItems).where(eq(contentItems.id, req.params.id))
      if (!item) return reply.code(404).send({ error: 'Not found' })
      const translations = await db.select().from(contentTranslations)
        .where(eq(contentTranslations.contentItemId, req.params.id))
      return { translations }
    }
  )

  // Upsert content translation
  app.put<{ Params: { id: string; locale: string }; Body: { data: Record<string, unknown> } }>(
    '/admin/content/:id/translations/:locale', { preHandler: auth }, async (req, reply) => {
      const { id, locale } = req.params
      const { data } = req.body
      if (!data || typeof data !== 'object') return reply.code(400).send({ error: 'data is required' })

      const [item] = await db.select().from(contentItems).where(eq(contentItems.id, id))
      if (!item) return reply.code(404).send({ error: 'Not found' })

      const [lang] = await db.select().from(languages).where(eq(languages.code, locale))
      if (!lang) return reply.code(400).send({ error: `Locale '${locale}' does not exist` })

      // Same location rule as the item itself (BR-051): empty removes the key → Romanian fallback.
      const locationError = applyLocation(item.type, data)
      if (locationError) return reply.code(400).send({ error: locationError })

      const [translation] = await db.insert(contentTranslations)
        .values({ contentItemId: id, locale, data, updatedAt: new Date() })
        .onConflictDoUpdate({
          target: [contentTranslations.contentItemId, contentTranslations.locale],
          set: { data, updatedAt: new Date() },
        })
        .returning()

      const actor = req.user as any
      await logAudit({ userId: actor.sub, userEmail: actor.email ?? '', action: 'content.translation.upsert', entityType: 'translation', entityId: id, detail: { locale } })
      return translation
    }
  )

  // Delete content translation
  app.delete<{ Params: { id: string; locale: string } }>(
    '/admin/content/:id/translations/:locale', { preHandler: auth }, async (req, reply) => {
      const { id, locale } = req.params
      await db.delete(contentTranslations)
        .where(and(eq(contentTranslations.contentItemId, id), eq(contentTranslations.locale, locale)))
      const actor = req.user as any
      await logAudit({ userId: actor.sub, userEmail: actor.email ?? '', action: 'content.translation.delete', entityType: 'translation', entityId: id, detail: { locale } })
      return reply.code(204).send()
    }
  )
}
