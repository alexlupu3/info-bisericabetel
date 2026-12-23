// Admin REST endpoints of series (spec 10 FR-116, FR-119, §6.3). Any admin role.
// Thin adapters over services/series.ts, which the remote MCP endpoint shares.

import type { FastifyInstance, FastifyRequest } from 'fastify'
import { sendServiceError } from '../../services/errors.js'
import {
  createSeries,
  deleteSeries,
  deleteSeriesTranslation,
  listAdminSeries,
  listSeriesTranslations,
  publishSeries,
  unpublishSeries,
  updateSeries,
  updateSeriesTranslation,
  upsertSeriesTranslation,
  type SeriesActor,
} from '../../services/series.js'

function adminOnly(req: any, reply: any, done: any) {
  const role = (req.user as any)?.role
  if (role !== 'admin' && role !== 'super-admin') {
    reply.code(403).send({ error: 'Forbidden' })
    return
  }
  done()
}

function actorOf(req: FastifyRequest): SeriesActor {
  const user = req.user as { sub?: string; email?: string } | undefined
  return { userId: user?.sub ?? null, userEmail: user?.email ?? '', via: 'admin' }
}

type IdParams = { Params: { id: string } }
type LocaleParams = { Params: { id: string; locale: string } }

export async function adminSeriesRoutes(app: FastifyInstance) {
  const auth = [app.authenticate, adminOnly]

  app.get('/admin/series', { preHandler: auth }, async () => ({ series: await listAdminSeries() }))

  app.post('/admin/series', { preHandler: auth }, async (req, reply) => {
    try {
      return reply.code(201).send(await createSeries(req.body, actorOf(req)))
    } catch (e) { return sendServiceError(reply, e) }
  })

  app.patch<IdParams>('/admin/series/:id', { preHandler: auth }, async (req, reply) => {
    try {
      return await updateSeries(req.params.id, req.body, actorOf(req))
    } catch (e) { return sendServiceError(reply, e) }
  })

  app.post<IdParams>('/admin/series/:id/publish', { preHandler: auth }, async (req, reply) => {
    try {
      return await publishSeries(req.params.id, actorOf(req))
    } catch (e) { return sendServiceError(reply, e) }
  })

  app.post<IdParams>('/admin/series/:id/unpublish', { preHandler: auth }, async (req, reply) => {
    try {
      return await unpublishSeries(req.params.id, actorOf(req))
    } catch (e) { return sendServiceError(reply, e) }
  })

  app.delete<IdParams>('/admin/series/:id', { preHandler: auth }, async (req, reply) => {
    try {
      await deleteSeries(req.params.id, actorOf(req))
      return reply.code(204).send()
    } catch (e) { return sendServiceError(reply, e) }
  })

  // ── Translations (FR-119) ───────────────────────────────────────

  app.get<IdParams>('/admin/series/:id/translations', { preHandler: auth }, async (req, reply) => {
    try {
      return { translations: await listSeriesTranslations(req.params.id) }
    } catch (e) { return sendServiceError(reply, e) }
  })

  app.put<LocaleParams>('/admin/series/:id/translations/:locale', { preHandler: auth }, async (req, reply) => {
    try {
      return await upsertSeriesTranslation(req.params.id, req.params.locale, req.body, actorOf(req))
    } catch (e) { return sendServiceError(reply, e) }
  })

  app.patch<LocaleParams>('/admin/series/:id/translations/:locale', { preHandler: auth }, async (req, reply) => {
    try {
      return await updateSeriesTranslation(req.params.id, req.params.locale, req.body, actorOf(req))
    } catch (e) { return sendServiceError(reply, e) }
  })

  app.delete<LocaleParams>('/admin/series/:id/translations/:locale', { preHandler: auth }, async (req, reply) => {
    try {
      await deleteSeriesTranslation(req.params.id, req.params.locale, actorOf(req))
      return reply.code(204).send()
    } catch (e) { return sendServiceError(reply, e) }
  })
}
