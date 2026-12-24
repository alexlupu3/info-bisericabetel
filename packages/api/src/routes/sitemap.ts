// GET /sitemap.xml (spec 03 FR-071): the hub, every site page, every published series
// page (spec 10 FR-126) and every item page visible in the all-sites view, any site view
// or any series page, with <lastmod>.

import type { FastifyInstance } from 'fastify'
import { DEFAULT_LOCALE, findSeriesBySlug, listPublicContent, listPublicSeries, listSeriesContent } from '../services/public-content.js'
import { etagMatches, seoCache } from '../services/seo/cache.js'
import { loadSites } from '../services/seo/page-data.js'
import { sitemapEntries, sitemapXml } from '../services/seo/sitemap.js'

export async function sitemapRoute(app: FastifyInstance) {
  app.get('/sitemap.xml', async (req, reply) => {
    const cached = await seoCache.get('sitemap', async () => {
      const sites = await loadSites()
      const [allItems, ...perSite] = await Promise.all([
        listPublicContent({ site: null, locale: DEFAULT_LOCALE }),
        ...sites.map(s => listPublicContent({ site: s.slug, locale: DEFAULT_LOCALE })),
      ])
      const siteLists = sites.map((s, i) => ({ slug: s.slug, items: perSite[i] }))
      const seriesLists = await Promise.all((await listPublicSeries(DEFAULT_LOCALE)).map(async s => {
        const found = await findSeriesBySlug(s.slug, DEFAULT_LOCALE)
        if (!found) return null
        const { events, featured, items } = await listSeriesContent({ seriesId: found.id, locale: DEFAULT_LOCALE })
        return { slug: found.slug, updatedAt: found.updatedAt, items: [...events, ...featured, ...items] }
      }))
      const entries = sitemapEntries(allItems, siteLists, seriesLists.filter(s => s !== null))
      return { status: 200, body: sitemapXml(entries), contentType: 'application/xml; charset=utf-8' }
    })
    reply.type(cached.contentType).header('Cache-Control', 'public, max-age=600').header('ETag', cached.etag)
    if (etagMatches(req.headers['if-none-match'], cached.etag)) return reply.code(304).send()
    return reply.send(cached.body)
  })
}
