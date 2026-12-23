// Series covers, theme and featured items (spec 15) against a real PostgreSQL. Skipped unless
// TEST_DATABASE_URL points at a disposable database (migrations are applied to it).

import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { SERIES_ERRORS, SERIES_THEME_ERRORS } from '@betel/shared'

const url = process.env.TEST_DATABASE_URL
const skip = url ? false : 'TEST_DATABASE_URL is not set'
const actor = { userEmail: 'test@example.com', via: 'admin' } as const
const THEME = { light: { background: '#1B5E3C', text: '#f5e6c8' }, dark: { background: '#2f6b4a', text: '#ffffff' } }
const uploads = mkdtempSync(join(tmpdir(), 'betel-covers-'))
const slug = () => `look-${Date.now()}-${Math.floor(Math.random() * 1e6)}`

before(async () => {
  if (!url) return
  // Read when the modules load, so they are imported inside the tests.
  process.env.DATABASE_URL = url
  process.env.UPLOADS_DIR = uploads
  delete process.env.OPEN_ROUTER_API_KEY
  await (await import('../db/test-migrations.js')).migrateTestDatabase()
})

after(async () => {
  rmSync(uploads, { recursive: true, force: true })
  if (url) await (await import('../db/client.js')).sql.end()
})

const refused = (message: string) => (e: unknown) => {
  assert.equal((e as Error).message, message)
  return true
}

test('cover: size and transparency are read on save and filled in at startup', { skip }, async () => {
  const { sql } = await import('../db/client.js')
  const { fillInCoverInfo } = await import('./cover-image.js')
  const { createSeries, deleteSeries, getAdminSeries, updateSeries } = await import('./series.js')
  const image = (alpha: number) => sharp({ create: { width: 640, height: 80, channels: 4, background: { r: 0, g: 90, b: 0, alpha } } })
  await image(0.5).webp().toFile(join(uploads, 'logo.webp'))
  await image(1).png().toFile(join(uploads, 'opaque.png'))
  const look = (s: { coverWidth: number | null; coverHeight: number | null; coverTransparent: boolean }) => [s.coverWidth, s.coverHeight, s.coverTransparent]

  const s = await createSeries({ slug: slug(), name: 'Copertă', coverImage: '/uploads/logo.webp' }, actor)
  try {
    assert.deepEqual(look(s), [640, 80, true])
    // An alpha channel without transparent pixels is not transparent.
    assert.deepEqual(look(await updateSeries(s.id, { coverImage: '/uploads/opaque.png' }, actor)), [640, 80, false])
    assert.deepEqual(look(await updateSeries(s.id, { name: 'Alt nume' }, actor)), [640, 80, false])
    for (const coverImage of ['https://example.com/a.jpg', '/uploads/missing.webp', '/uploads/../logo.webp', null]) {
      assert.deepEqual(look(await updateSeries(s.id, { coverImage }, actor)), [null, null, false], String(coverImage))
    }

    await sql`UPDATE series SET cover_image = '/uploads/logo.webp' WHERE id = ${s.id}`
    const missing = await createSeries({ slug: slug(), name: 'Lipsă', coverImage: '/uploads/missing.webp' }, actor)
    const before = (await getAdminSeries(s.id)).updatedAt
    await fillInCoverInfo()
    const filled = await getAdminSeries(s.id)
    assert.deepEqual(look(filled), [640, 80, true])
    assert.equal(filled.updatedAt, before)
    assert.deepEqual(look(await getAdminSeries(missing.id)), [null, null, false])
    await deleteSeries(missing.id, actor)
  } finally {
    await deleteSeries(s.id, actor)
  }
})

test('theme: stored lowercase, kept when left out, cleared by null, refused when unreadable', { skip }, async () => {
  const { createSeries, deleteSeries, updateSeries } = await import('./series.js')
  const { findSeriesBySlug } = await import('./public-content.js')
  const { publishSeries } = await import('./series.js')
  const s = await createSeries({ slug: slug(), name: 'Temă', theme: THEME }, actor)
  try {
    const stored = { ...THEME, light: { ...THEME.light, background: '#1b5e3c' } }
    assert.deepEqual(s.theme, stored)
    assert.deepEqual((await updateSeries(s.id, { name: 'Tema' }, actor)).theme, stored)
    await publishSeries(s.id, actor)
    assert.deepEqual((await findSeriesBySlug(s.slug, 'ro'))!.theme, stored)
    const cases: Array<[unknown, string]> = [
      ['green', SERIES_THEME_ERRORS.shape],
      [{ ...THEME, light: { background: 'green', text: '#ffffff' } }, SERIES_THEME_ERRORS.format],
      [{ ...THEME, light: { background: '#ffffff', text: '#000000' } }, SERIES_THEME_ERRORS.lightBackground],
      [{ ...THEME, light: { background: '#1b5e3c', text: '#000000' } }, SERIES_THEME_ERRORS.lightText],
      [{ ...THEME, dark: { background: '#1b2a49', text: '#ffffff' } }, SERIES_THEME_ERRORS.darkBackground],
      [{ ...THEME, dark: { background: '#000000', text: '#111111' } }, SERIES_THEME_ERRORS.darkText],
    ]
    for (const [theme, message] of cases) await assert.rejects(updateSeries(s.id, { theme }, actor), refused(message))
    assert.equal((await updateSeries(s.id, { theme: null }, actor)).theme, null)
  } finally {
    await deleteSeries(s.id, actor)
  }
})

test('featured: who may be featured, what the page lists, and what a later save drops', { skip }, async () => {
  const { db, sql } = await import('../db/client.js')
  const { contentItems } = await import('../db/schema.js')
  const { createSeries, deleteSeries, updateSeries } = await import('./series.js')
  const { countVisibleBySeries, listSeriesContent } = await import('./public-content.js')
  const ids: string[] = []
  const add = async (data: Record<string, string>, over: { state?: string; exclusiveSite?: string; order?: number } = {}) => {
    const [row] = await db.insert(contentItems).values({
      type: 'card', state: over.state ?? 'published', exclusiveSite: over.exclusiveSite ?? null, orderPosition: over.order ?? 0, data,
    }).returning()
    ids.push(row.id)
    return row.id
  }
  const undated = await add({ title: 'Fără dată' }, { order: 1 })
  const late = await add({ title: 'Mai târziu', startDate: '2099-05-01' })
  const exclusive = await add({ title: 'Exclusiv', startDate: '2099-01-01' }, { exclusiveSite: 'centru' })
  const draft = await add({ title: 'Ciornă' }, { state: 'draft' })
  const ended = await add({ title: 'Încheiat', startDate: '2020-01-01' })
  const deleted = await add({ title: 'Șters' }, { state: 'deleted' })
  const member = await add({ title: 'Membru' })

  const s = await createSeries({ slug: slug(), name: 'Recomandate', featuredItemIds: [undated] }, actor)
  const join = (itemId: string) => sql`INSERT INTO content_series (content_item_id, series_id) VALUES (${itemId}, ${s.id})`
  const save = async (featuredItemIds: unknown) => (await updateSeries(s.id, { featuredItemIds }, actor)).featuredItemIds
  const listed = async () => (await listSeriesContent({ seriesId: s.id, locale: 'ro' })).featured.map(i => i.id)
  try {
    assert.deepEqual(s.featuredItemIds, [undated])
    await join(member)
    await assert.rejects(save('x'), refused(SERIES_ERRORS.featuredShape))
    await assert.rejects(save(['nope']), refused(SERIES_ERRORS.featuredUnknown))
    await assert.rejects(save([deleted]), refused(SERIES_ERRORS.featuredUnknown))
    await assert.rejects(save([member]), refused(SERIES_ERRORS.featuredMember))
    // A refused save changes nothing.
    assert.deepEqual((await updateSeries(s.id, { name: 'Recomandat' }, actor)).featuredItemIds, [undated])

    // Ended items do not count and are not kept; drafts are kept but not shown.
    assert.deepEqual(await save([undated, late, exclusive, draft, ended, late.toUpperCase()]), [undated, late, exclusive, draft].sort())
    // Events first in date order, then the rest; a site-exclusive item shows too.
    assert.deepEqual(await listed(), [exclusive, late, undated])
    assert.equal((await countVisibleBySeries()).get(s.id)?.itemCount, 1)

    // Featured, then made a member: only a member, and sending the old list back is not an error.
    await join(late)
    assert.deepEqual(await listed(), [exclusive, undated])
    await sql`UPDATE content_items SET state = 'deleted' WHERE id = ${draft}`
    assert.deepEqual(await save([undated, late, exclusive, draft]), [undated, exclusive].sort())

    const many: string[] = []
    for (let i = 0; i < 13; i++) many.push(await add({ title: `Nr. ${i}` }))
    await assert.rejects(save(many), refused(SERIES_ERRORS.featuredTooMany))
    assert.equal((await save([...many.slice(0, 12), ended])).length, 12)
    assert.deepEqual(await save([]), [])
  } finally {
    await deleteSeries(s.id, actor)
    await sql`DELETE FROM content_items WHERE id IN ${sql(ids)}`
  }
})

test('featured: an upper-case series id finds the same selection', { skip }, async () => {
  const { sql } = await import('../db/client.js')
  const { createSeries, deleteSeries, getAdminSeries, updateSeries } = await import('./series.js')
  const [item] = await sql`INSERT INTO content_items (type, state, data) VALUES ('card', 'published', '{}'::jsonb) RETURNING id`
  const s = await createSeries({ slug: slug(), name: 'Majuscule', featuredItemIds: [item.id] }, actor)
  try {
    assert.deepEqual((await getAdminSeries(s.id.toUpperCase())).featuredItemIds, [item.id])
    // A stored item that was deleted is dropped, not refused.
    await sql`UPDATE content_items SET state = 'deleted' WHERE id = ${item.id}`
    assert.deepEqual((await updateSeries(s.id.toUpperCase(), { featuredItemIds: [item.id] }, actor)).featuredItemIds, [])
  } finally {
    await deleteSeries(s.id, actor)
    await sql`DELETE FROM content_items WHERE id = ${item.id}`
  }
})
