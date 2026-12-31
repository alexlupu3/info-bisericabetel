import type { FastifyInstance } from 'fastify'
import { mkdirSync, statSync } from 'fs'
import { join } from 'path'
import { randomUUID } from 'crypto'
import sharp from 'sharp'
import { db } from '../../db/client.js'
import { media, contentItems, contentTranslations, series, sites } from '../../db/schema.js'
import { eq, sql } from 'drizzle-orm'
import { deleteMediaIfUnused } from '../../services/media-files.js'

const UPLOADS_DIR = process.env.UPLOADS_DIR || join(process.cwd(), '..', 'uploads')
const MAX_UPLOAD_SIZE = 5 * 1024 * 1024 // 5 MB — enforced by Fastify (bodyLimit + multipart fileSize). A reverse proxy in front (e.g. CapRover's nginx) must allow at least this much.
const MAX_WIDTH = 1980

function adminOnly(req: any, reply: any, done: any) {
  const role = (req.user as any)?.role
  if (role !== 'admin' && role !== 'super-admin') {
    reply.code(403).send({ error: 'Forbidden' })
    return
  }
  done()
}

export async function adminMediaRoutes(app: FastifyInstance) {
  const auth = [app.authenticate, adminOnly]

  // Upload a new image
  app.post('/admin/media', { preHandler: auth, bodyLimit: MAX_UPLOAD_SIZE }, async (req, reply) => {
    const data = await (req as any).file({ limits: { fileSize: MAX_UPLOAD_SIZE } })
    if (!data) return reply.code(400).send({ error: 'No file uploaded' })

    // Accept any image type (sharp handles the decoding)
    if (!data.mimetype?.startsWith('image/')) {
      return reply.code(400).send({ error: 'Unsupported file type. Only images are allowed.' })
    }

    // Read file into buffer for sharp processing
    const chunks: Buffer[] = []
    for await (const chunk of data.file) {
      chunks.push(chunk as Buffer)
    }
    const inputBuffer = Buffer.concat(chunks)

    mkdirSync(UPLOADS_DIR, { recursive: true })
    const filename = `${randomUUID()}.webp`
    const dest = join(UPLOADS_DIR, filename)

    // Resize to max MAX_WIDTH wide (preserve aspect ratio, never enlarge),
    // auto-rotate based on EXIF, output as WebP at high quality.
    await sharp(inputBuffer)
      .rotate()
      .resize({ width: MAX_WIDTH, withoutEnlargement: true })
      .webp({ quality: 82 })
      .toFile(dest)

    const { size } = statSync(dest)
    const url = `/uploads/${filename}`
    const [row] = await db.insert(media).values({
      url,
      filename,
      originalName: data.filename,
      size,
      mimeType: 'image/webp',
    }).returning()

    return { url: row.url, id: row.id }
  })

  // List all media with usage info
  app.get('/admin/media', { preHandler: auth }, async (_req, _reply) => {
    const rows = await db.select().from(media).orderBy(sql`${media.createdAt} DESC`)

    // For each image, find content items that reference it (directly or via locale translations)
    const usages = await Promise.all(
      rows.map(async (m) => {
        const directUsers = await db
          .select({ id: contentItems.id, type: contentItems.type, data: contentItems.data })
          .from(contentItems)
          .where(sql`${contentItems.data}->>'imageUrl' = ${m.url} OR ${contentItems.data}->>'thumbnail' = ${m.url}`)

        const transUsers = await db
          .select({ id: contentItems.id, type: contentItems.type, data: contentItems.data })
          .from(contentTranslations)
          .innerJoin(contentItems, eq(contentTranslations.contentItemId, contentItems.id))
          .where(sql`${contentTranslations.data}->>'imageUrl' = ${m.url} OR ${contentTranslations.data}->>'thumbnail' = ${m.url}`)

        // A series cover counts as in use too (spec 10 FR-129).
        const seriesUsers = await db
          .select({ id: series.id, name: series.name })
          .from(series)
          .where(eq(series.coverImage, m.url))

        // So does a site's header photo (spec 17 FR-152).
        const siteUsers = await db
          .select({ slug: sites.slug, name: sites.name })
          .from(sites)
          .where(eq(sites.headerImageId, m.id))

        const seen = new Set<string>()
        const allUsers = [...directUsers, ...transUsers].filter(u => {
          if (seen.has(u.id)) return false
          seen.add(u.id)
          return true
        })

        return {
          ...m,
          usedBy: [
            ...allUsers.map(u => {
              const d = u.data as Record<string, string>
              return { id: u.id, type: u.type, name: d.name ?? d.title ?? u.id }
            }),
            ...seriesUsers.map(s => ({ id: s.id, type: 'series', name: s.name })),
            ...siteUsers.map(s => ({ id: s.slug, type: 'site', name: s.name })),
          ],
        }
      })
    )

    return { media: usages }
  })

  // Delete a media item (only if not in use)
  app.delete('/admin/media/:id', { preHandler: auth }, async (req, reply) => {
    const { id } = req.params as { id: string }

    const [row] = await db.select().from(media).where(eq(media.id, id))
    if (!row) return reply.code(404).send({ error: 'Not found' })

    if (!(await deleteMediaIfUnused(row))) {
      return reply.code(409).send({ error: 'Image is in use and cannot be deleted' })
    }
    return reply.code(204).send()
  })
}
