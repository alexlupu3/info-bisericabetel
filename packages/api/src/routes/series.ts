// Public series API (spec 10 FR-120, §6.3): published series only (BR-067).

import type { FastifyInstance } from 'fastify'
import { DEFAULT_LOCALE, findSeriesBySlug, listPublicSeries, listSeriesContent } from '../services/public-content.js'

export async function seriesRoutes(app: FastifyInstance) {
  app.get<{ Querystring: { locale?: string } }>('/series', async req => ({
    series: await listPublicSeries(req.query.locale || DEFAULT_LOCALE),
  }))

  // The series page data (BR-066, BR-071): upcoming events, featured items from outside the
  // series, then its other visible items, from every site.
  app.get<{ Params: { slug: string }; Querystring: { locale?: string } }>('/series/:slug', async (req, reply) => {
    const locale = req.query.locale || DEFAULT_LOCALE
    const found = await findSeriesBySlug(req.params.slug, locale)
    if (!found) return reply.code(404).send({ error: 'Not Found' })
    const { id, updatedAt: _updatedAt, ...publicSeries } = found
    const { events, featured, items } = await listSeriesContent({ seriesId: id, locale })
    return { series: publicSeries, events, featured, items }
  })
}
