// Size and transparency of an uploaded series cover (spec 15, FR-139), read from the file so
// that every upload route is covered in one place. The client never sends these values.

import { join } from 'path'
import { and, eq, isNull, like } from 'drizzle-orm'
import sharp from 'sharp'
import { db } from '../db/client.js'
import { series } from '../db/schema.js'

const UPLOADS_DIR = process.env.UPLOADS_DIR || join(process.cwd(), '..', 'uploads')

export interface CoverInfo {
  coverWidth: number | null
  coverHeight: number | null
  coverTransparent: boolean
}

const UNKNOWN: CoverInfo = { coverWidth: null, coverHeight: null, coverTransparent: false }

/** The file name of a cover stored directly under /uploads/, or null (external URL, sub-path, `..`). */
export function uploadedCoverName(coverImage: string | null | undefined): string | null {
  const name = /^\/uploads\/([A-Za-z0-9_-][A-Za-z0-9._-]*)$/.exec(coverImage ?? '')?.[1]
  return name ?? null
}

/** Reads an uploaded cover; anything else, or a file that cannot be read, is of unknown size. */
export async function readCoverInfo(coverImage: string | null | undefined, uploadsDir = UPLOADS_DIR): Promise<CoverInfo> {
  const name = uploadedCoverName(coverImage)
  if (!name) return UNKNOWN
  try {
    const image = sharp(join(uploadsDir, name))
    const { width, height, hasAlpha, orientation } = await image.metadata()
    if (!width || !height) return UNKNOWN
    // `hasAlpha` alone is also true for a fully opaque PNG.
    const coverTransparent = hasAlpha ? !(await image.stats()).isOpaque : false
    // EXIF orientations 5–8 are shown turned by 90°.
    const turned = (orientation ?? 1) >= 5
    return { coverWidth: turned ? height : width, coverHeight: turned ? width : height, coverTransparent }
  } catch (e) {
    console.warn(`series cover: could not read ${coverImage}: ${e instanceof Error ? e.message : String(e)}`)
    return UNKNOWN
  }
}

/**
 * Startup: fills in the covers saved before their size was stored. `updated_at` stays as it is,
 * so sitemap dates do not move. A missing file is logged and tried again at the next start.
 */
export async function fillInCoverInfo(): Promise<void> {
  const rows = await db.select({ id: series.id, coverImage: series.coverImage }).from(series)
    .where(and(like(series.coverImage, '/uploads/%'), isNull(series.coverWidth)))
  for (const row of rows) {
    const info = await readCoverInfo(row.coverImage)
    if (info.coverWidth === null) continue
    await db.update(series).set(info).where(and(eq(series.id, row.id), eq(series.coverImage, row.coverImage!)))
  }
}
