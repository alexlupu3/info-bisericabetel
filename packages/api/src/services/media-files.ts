// The files behind a `media` row: generating the sizes of a header photo and deleting
// everything that belongs to a row (spec 17, ADR-038).

import { randomUUID } from 'crypto'
import { mkdir, unlink, writeFile } from 'fs/promises'
import { join } from 'path'
import sharp, { type OutputInfo } from 'sharp'
import { eq, or, sql } from 'drizzle-orm'
import { HEADER_IMAGE_WIDTH, type MediaVariant } from '@betel/shared'
import { db } from '../db/client.js'
import { contentItems, contentTranslations, media, series, sites } from '../db/schema.js'
import { ValidationError } from './errors.js'
import { deleteOgDerivative } from './og-image.js'

const UPLOADS_DIR = process.env.UPLOADS_DIR || join(process.cwd(), '..', 'uploads')
const SMALLER_WIDTHS = [640, 960, 1440, 1920]
const QUALITY = 78

/** The widths to generate for a crop this wide: the smaller steps, then the crop itself. */
export function headerImageWidths(cropWidth: number): number[] {
  const largest = Math.min(Math.max(Math.round(cropWidth), 1), HEADER_IMAGE_WIDTH)
  return [...SMALLER_WIDTHS.filter(w => w < largest), largest]
}

/** The upload cannot be read as an image → 400. */
export class UnreadableImageError extends ValidationError {}

export interface StoredImage {
  /** The largest file; also the last of `variants`. */
  filename: string
  size: number
  variants: MediaVariant[]
}

/**
 * Writes the sizes of a header photo: turned upright, cut to 2:1 from the centre if it is not
 * already, never enlarged. Metadata (EXIF, GPS) is dropped. Leaves no files behind on failure.
 */
export async function writeHeaderImage(input: Buffer, dir = UPLOADS_DIR): Promise<StoredImage> {
  let widths: number[]
  let master: { data: Buffer; info: OutputInfo }
  try {
    const { autoOrient } = await sharp(input).metadata()
    widths = headerImageWidths(Math.min(autoOrient.width, autoOrient.height * 2))
    const width = widths[widths.length - 1]
    // Decoded once; every size is made from these pixels.
    master = await sharp(input).rotate()
      .resize(width, headerHeight(width), { fit: 'cover' })
      .toColourspace('srgb')
      .raw().toBuffer({ resolveWithObject: true })
  } catch (e) {
    throw new UnreadableImageError(`Unreadable image: ${e instanceof Error ? e.message : String(e)}`)
  }

  await mkdir(dir, { recursive: true })
  const id = randomUUID()
  const { width: masterWidth, height: masterHeight, channels } = master.info
  const variants: MediaVariant[] = []
  const started: string[] = []
  try {
    for (const width of widths) {
      const filename = width === masterWidth ? `${id}.webp` : `${id}-w${width}.webp`
      const { data, info } = await sharp(master.data, { raw: { width: masterWidth, height: masterHeight, channels } })
        .resize(width, headerHeight(width), { fit: 'fill' })
        .webp({ quality: QUALITY })
        .toBuffer({ resolveWithObject: true })
      started.push(filename)
      await writeFile(join(dir, filename), data)
      variants.push({ filename, width: info.width, height: info.height, size: data.length })
    }
  } catch (e) {
    await deleteFiles(started, dir)
    throw e
  }
  const largest = variants[variants.length - 1]
  return { filename: largest.filename, size: largest.size, variants }
}

function headerHeight(width: number): number {
  return Math.max(Math.round(width / 2), 1)
}

type MediaFiles = { filename: string; variants?: MediaVariant[] | null }

/** Deletes every file of a media row, share image included. A missing file is fine; other problems are logged. */
export async function deleteMediaFiles(row: MediaFiles, dir = UPLOADS_DIR): Promise<void> {
  await deleteFiles(new Set([row.filename, ...(row.variants ?? []).map(v => v.filename)]), dir)
  await deleteOgDerivative(row.filename).catch(err => console.warn(`media: could not delete the share image of ${row.filename}`, err))
}

async function deleteFiles(filenames: Iterable<string>, dir: string): Promise<void> {
  for (const filename of filenames) {
    try {
      await unlink(join(dir, filename))
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') console.warn(`media: could not delete ${filename}`, e)
    }
  }
}

/** Whether an item, a translation, a series cover or a site's header uses the image. */
export async function isMediaInUse(row: { id: string; url: string }): Promise<boolean> {
  const [items, translations, covers, headers] = await Promise.all([
    db.select({ id: contentItems.id }).from(contentItems)
      .where(or(sql`${contentItems.data}->>'imageUrl' = ${row.url}`, sql`${contentItems.data}->>'thumbnail' = ${row.url}`)).limit(1),
    db.select({ id: contentTranslations.id }).from(contentTranslations)
      .where(or(sql`${contentTranslations.data}->>'imageUrl' = ${row.url}`, sql`${contentTranslations.data}->>'thumbnail' = ${row.url}`)).limit(1),
    db.select({ id: series.id }).from(series).where(eq(series.coverImage, row.url)).limit(1),
    db.select({ slug: sites.slug }).from(sites).where(eq(sites.headerImageId, row.id)).limit(1),
  ])
  return [items, translations, covers, headers].some(rows => rows.length > 0)
}

/** Deletes an image and all its files unless something uses it; false when it is in use. */
export async function deleteMediaIfUnused(row: { id: string; url: string } & MediaFiles): Promise<boolean> {
  if (await isMediaInUse(row)) return false
  // The row first: if this fails, the library still shows a complete image.
  await db.delete(media).where(eq(media.id, row.id))
  await deleteMediaFiles(row)
  return true
}
