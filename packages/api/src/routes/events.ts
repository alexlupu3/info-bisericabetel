import type { FastifyInstance } from 'fastify'
import { db } from '../db/client.js'
import { analyticsEvents } from '../db/schema.js'

const SERIES_PATH = /^\/serie\/[a-z0-9]+(?:-[a-z0-9]+)*$/

export async function eventsRoutes(app: FastifyInstance) {
  app.post<{
    Body: { type: string; site?: string | null; itemId?: string; url?: string }
  }>('/events', { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (req, reply) => {
    const { type, site, itemId, url } = req.body ?? {}

    if (type !== 'site_visit' && type !== 'link_click' && type !== 'series_visit') {
      return reply.code(400).send({ error: 'Invalid event type' })
    }
    // Series page visit (spec 10 FR-128): url is the series path, site the remembered site or null.
    if (type === 'series_visit' && (typeof url !== 'string' || !SERIES_PATH.test(url))) {
      return reply.code(400).send({ error: 'series_visit requires url /serie/<slug>' })
    }

    // Fire-and-forget — respond immediately, insert asynchronously
    reply.code(204).send()

    db.insert(analyticsEvents).values({
      eventType: type,
      siteSlug:  site ?? null,
      itemId:    type === 'series_visit' ? null : (itemId ?? null),
      url:       url ?? null,
    }).catch(() => {})
  })
}
