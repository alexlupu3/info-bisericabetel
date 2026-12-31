// Sites as every reader gets them: GET /api/sites, the server-rendered pages, the admin
// routes and MCP share one shape, with `headerImage` in place of the stored media id (spec 17).

import { eq, getTableColumns } from 'drizzle-orm'
import type { SiteHeaderImage } from '@betel/shared'
import { db } from '../db/client.js'
import { media, sites } from '../db/schema.js'
import { NotFoundError } from './errors.js'
import { deleteMediaFiles, deleteMediaIfUnused, writeHeaderImage } from './media-files.js'

type MediaRow = typeof media.$inferSelect

function headerImage(row: MediaRow | null): SiteHeaderImage | null {
  const largest = row?.variants?.at(-1)
  if (!row?.variants || !largest) return null
  return {
    url: row.url,
    width: largest.width,
    height: largest.height,
    variants: row.variants.map(v => ({ url: `/uploads/${v.filename}`, width: v.width })),
  }
}

const { headerImageId: _hidden, ...siteColumns } = getTableColumns(sites)

const selectSites = () => db.select({ site: siteColumns, photo: media }).from(sites).leftJoin(media, eq(sites.headerImageId, media.id))

export async function listSites() {
  const rows = await selectSites().orderBy(sites.slug)
  return rows.map(r => ({ ...r.site, headerImage: headerImage(r.photo) }))
}

/** One site in the same shape, or null. */
export async function findSite(slug: string) {
  const [row] = await selectSites().where(eq(sites.slug, slug))
  return row ? { ...row.site, headerImage: headerImage(row.photo) } : null
}

/**
 * Points the site at `next` (null: no photo) and returns the photo it had. The site row is
 * locked, so of two uploads at once each deletes the photo it replaced.
 */
async function swapHeaderImage(slug: string, next: typeof media.$inferInsert | null): Promise<MediaRow | null> {
  return db.transaction(async tx => {
    const [site] = await tx.select({ photoId: sites.headerImageId }).from(sites).where(eq(sites.slug, slug)).for('update')
    if (!site) throw new NotFoundError('Site not found')
    const old = site.photoId ? (await tx.select().from(media).where(eq(media.id, site.photoId)))[0] ?? null : null
    const added = next ? (await tx.insert(media).values(next).returning({ id: media.id }))[0] : null
    await tx.update(sites).set({ headerImageId: added?.id ?? null }).where(eq(sites.slug, slug))
    return old
  })
}

/** The site no longer needs this photo. A failure here leaves an unused library entry, not a broken site. */
async function discard(old: MediaRow | null): Promise<void> {
  if (!old) return
  await deleteMediaIfUnused(old).catch(err => console.error(`sites: could not delete the old header photo ${old.id}`, err))
}

/** Generates the sizes, links the photo and drops the one it replaces. */
export async function setSiteHeaderImage(slug: string, input: Buffer, originalName: string) {
  if (!(await findSite(slug))) throw new NotFoundError('Site not found')
  const stored = await writeHeaderImage(input)
  let old: MediaRow | null
  try {
    old = await swapHeaderImage(slug, {
      url: `/uploads/${stored.filename}`,
      filename: stored.filename,
      originalName,
      size: stored.size,
      mimeType: 'image/webp',
      variants: stored.variants,
    })
  } catch (e) {
    await deleteMediaFiles(stored)
    throw e
  }
  await discard(old)
  return findSite(slug)
}

export async function removeSiteHeaderImage(slug: string) {
  await discard(await swapHeaderImage(slug, null))
  return findSite(slug)
}
