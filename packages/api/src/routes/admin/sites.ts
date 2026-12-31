import type { FastifyInstance } from 'fastify'
import { eq } from 'drizzle-orm'
import { db } from '../../db/client.js'
import { sites } from '../../db/schema.js'
import { sendServiceError } from '../../services/errors.js'
import { seoCache } from '../../services/seo/cache.js'
import { findSite, removeSiteHeaderImage, setSiteHeaderImage } from '../../services/sites.js'
import { siteUpdates, type SiteBody } from '../../services/site-updates.js'

const MAX_UPLOAD_SIZE = 5 * 1024 * 1024 // as for other uploads, see routes/admin/media.ts

function superAdminOnly(req: any, reply: any, done: any) {
  if ((req.user as any)?.role !== 'super-admin') {
    reply.code(403).send({ error: 'Forbidden' })
    return
  }
  done()
}

export async function adminSitesRoutes(app: FastifyInstance) {
  const auth = [app.authenticate, superAdminOnly]

  app.patch<{ Params: { slug: string }; Body: SiteBody }>(
    '/admin/sites/:slug', { preHandler: auth }, async (req, reply) => {
      const { slug } = req.params

      const [existing] = await db.select().from(sites).where(eq(sites.slug, slug))
      if (!existing) return reply.code(404).send({ error: 'Site not found' })

      const result = siteUpdates(req.body ?? {}, existing)
      if ('error' in result) return reply.code(400).send({ error: result.error })
      const { updates } = result

      if (Object.keys(updates).length > 0) await db.update(sites).set(updates).where(eq(sites.slug, slug))
      return findSite(slug)
    }
  )

  // The photo behind the hero of the site's page (spec 17): one upload, all sizes generated here.
  app.put<{ Params: { slug: string } }>(
    '/admin/sites/:slug/header-image', { preHandler: auth, bodyLimit: MAX_UPLOAD_SIZE }, async (req, reply) => {
      const data = await req.file({ limits: { fileSize: MAX_UPLOAD_SIZE } })
      if (!data) return reply.code(400).send({ error: 'No file uploaded' })
      if (!data.mimetype?.startsWith('image/')) {
        return reply.code(400).send({ error: 'Unsupported file type. Only images are allowed.' })
      }
      try {
        // toBuffer() answers 413 for a file over the limit.
        const site = await setSiteHeaderImage(req.params.slug, await data.toBuffer(), data.filename)
        seoCache.clear()
        return site
      } catch (e) {
        return sendServiceError(reply, e)
      }
    }
  )

  app.delete<{ Params: { slug: string } }>(
    '/admin/sites/:slug/header-image', { preHandler: auth }, async (req, reply) => {
      try {
        const site = await removeSiteHeaderImage(req.params.slug)
        seoCache.clear()
        return site
      } catch (e) {
        return sendServiceError(reply, e)
      }
    }
  )
}
