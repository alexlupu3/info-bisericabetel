// Header photos of sites (spec 17): the generated files, and linking, replacing and deleting
// them. The database part is skipped unless TEST_DATABASE_URL points at a disposable
// PostgreSQL (migrations are applied to it).

import { after, afterEach, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'

const url = process.env.TEST_DATABASE_URL
const skip = url ? false : 'TEST_DATABASE_URL is not set'
const uploads = mkdtempSync(join(tmpdir(), 'betel-header-'))
const slug = `header-${process.pid}`

// Read when the modules load, so they are imported inside the tests.
process.env.UPLOADS_DIR = uploads
process.env.DATABASE_URL = url ?? 'postgres://unused@127.0.0.1:1/unused'

const files = () => readdirSync(uploads).filter(f => f.endsWith('.webp')).sort()
const photo = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: '#3060a0' } }).jpeg().toBuffer()

before(async () => {
  if (!url) return
  await (await import('../db/test-migrations.js')).migrateTestDatabase()
  const { sql } = await import('../db/client.js')
  await sql`INSERT INTO sites (slug, name, accent) VALUES (${slug}, 'Test', '#ff6200')`
})

afterEach(() => { for (const f of files()) rmSync(join(uploads, f)) })

after(async () => {
  const { sql } = await import('../db/client.js')
  if (url) await sql`DELETE FROM sites WHERE slug = ${slug}`
  await sql.end()
  rmSync(uploads, { recursive: true, force: true })
})

test('widths: smaller steps, then the crop itself, never enlarged', async () => {
  const { headerImageWidths } = await import('./media-files.js')
  assert.deepEqual(headerImageWidths(6000), [640, 960, 1440, 1920, 2400])
  assert.deepEqual(headerImageWidths(1920), [640, 960, 1440, 1920])
  assert.deepEqual(headerImageWidths(1000), [640, 960, 1000])
  assert.deepEqual(headerImageWidths(300), [300])
})

test('writes 2:1 WebP files at every width, without metadata', async () => {
  const { writeHeaderImage, deleteMediaFiles } = await import('./media-files.js')
  const input = await sharp({ create: { width: 3000, height: 2500, channels: 3, background: '#888' } })
    .withExif({ IFD3: { GPSLatitude: '46/1 0/1 0/1' } }).jpeg().toBuffer()
  const stored = await writeHeaderImage(input, uploads)
  assert.deepEqual(stored.variants.map(v => [v.width, v.height]), [[640, 320], [960, 480], [1440, 720], [1920, 960], [2400, 1200]])
  assert.equal(stored.filename, stored.variants[4].filename)
  assert.deepEqual(files(), stored.variants.map(v => v.filename).sort())
  for (const v of stored.variants) {
    const meta = await sharp(join(uploads, v.filename)).metadata()
    assert.deepEqual([meta.format, meta.width, meta.height, meta.exif], ['webp', v.width, v.height, undefined])
  }
  await deleteMediaFiles(stored, uploads)
  assert.deepEqual(files(), [])
})

test('a photo turned by EXIF is measured upright', async () => {
  const { writeHeaderImage } = await import('./media-files.js')
  // Stored 1000×2000, shown 2000×1000: already 2:1, nothing is cut.
  const input = await sharp(await photo(1000, 2000)).withMetadata({ orientation: 6 }).jpeg().toBuffer()
  assert.deepEqual((await writeHeaderImage(input, uploads)).variants.at(-1)!.width, 2000)
})

test('an unreadable file is refused and a failed write leaves no files', async () => {
  const { UnreadableImageError, writeHeaderImage } = await import('./media-files.js')
  await assert.rejects(writeHeaderImage(Buffer.from('not an image'), uploads), UnreadableImageError)
  const notAFolder = join(uploads, 'file')
  writeFileSync(notAFolder, '')
  await assert.rejects(writeHeaderImage(await photo(1000, 500), notAFolder))
  assert.deepEqual(files(), [])
})

test('set, replace, protect and remove', { skip }, async () => {
  const { sql } = await import('../db/client.js')
  const { listSites, removeSiteHeaderImage, setSiteHeaderImage } = await import('./sites.js')
  const { deleteMediaIfUnused } = await import('./media-files.js')
  const rows = () => sql`SELECT id, url, filename, variants FROM media WHERE original_name LIKE ${slug + '%'}`

  const first = await setSiteHeaderImage(slug, await photo(2400, 1200), `${slug}-1.jpg`)
  assert.equal(first!.headerImage!.variants.length, 5)
  assert.ok(!('headerImageId' in first!), 'the media id is not exposed')
  assert.deepEqual((await listSites()).find(s => s.slug === slug)!.headerImage, first!.headerImage)
  assert.equal((await rows()).length, 1, 'one library entry for five files')
  assert.equal(files().length, 5)
  assert.equal(await deleteMediaIfUnused((await rows())[0] as never), false, 'in use')

  const second = await setSiteHeaderImage(slug, await photo(1000, 500), `${slug}-2.jpg`)
  assert.notEqual(second!.headerImage!.url, first!.headerImage!.url)
  assert.equal((await rows()).length, 1, 'the replaced photo is gone')
  assert.equal(files().length, 3)

  // A photo an item uses too survives its removal from the site.
  const [item] = await sql`INSERT INTO content_items (type, data) VALUES ('poster', ${JSON.stringify({ imageUrl: second!.headerImage!.url })}::jsonb) RETURNING id`
  try {
    assert.equal((await removeSiteHeaderImage(slug))!.headerImage, null)
    assert.equal((await rows()).length, 1)
    assert.equal(files().length, 3)
  } finally {
    await sql`DELETE FROM content_items WHERE id = ${item.id}`
  }
  assert.equal(await deleteMediaIfUnused((await rows())[0] as never), true)
  assert.equal((await rows()).length, 0)
  assert.deepEqual(files(), [])
})

test('failures change nothing; simultaneous uploads leave one photo', { skip }, async () => {
  const { sql } = await import('../db/client.js')
  const { findSite, removeSiteHeaderImage, setSiteHeaderImage } = await import('./sites.js')
  const image = (await setSiteHeaderImage(slug, await photo(700, 350), `${slug}-a.jpg`))!.headerImage!
  await assert.rejects(setSiteHeaderImage(slug, Buffer.from('no'), `${slug}-b.jpg`), { status: 400 })
  await assert.rejects(setSiteHeaderImage('no-such-site', await photo(700, 350), `${slug}-c.jpg`), { status: 404 })
  assert.equal((await findSite(slug))!.headerImage!.url, image.url)
  assert.equal(files().length, 2)

  const input = await photo(700, 350)
  await Promise.all([1, 2, 3].map(n => setSiteHeaderImage(slug, input, `${slug}-p${n}.jpg`)))
  assert.equal(files().length, 2)
  const kept = (await findSite(slug))!.headerImage!
  assert.ok(kept.variants.every(v => existsSync(join(uploads, v.url.slice('/uploads/'.length)))))
  await removeSiteHeaderImage(slug)
  assert.equal((await sql`SELECT 1 FROM media WHERE original_name LIKE ${slug + '%'}`).length, 0)
  assert.deepEqual(files(), [])
})
