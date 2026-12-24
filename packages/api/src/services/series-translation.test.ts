// Series translations against a real PostgreSQL: a hand edit saved while an AI translation job
// is pending must survive that job. Skipped unless TEST_DATABASE_URL points at a disposable
// database (migrations are applied to it); OpenRouter is replaced by a stub.

import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'

const url = process.env.TEST_DATABASE_URL
const skip = url ? false : 'TEST_DATABASE_URL is not set'
const actor = { userEmail: 'test@example.com', via: 'admin' } as const

// Every translation request waits here until the test answers it.
type Request = { answer(en: Record<string, string>): void }
const requests: Request[] = []
const realFetch = globalThis.fetch

async function until<T>(what: string, check: () => T | undefined | false): Promise<T> {
  for (let i = 0; i < 500; i++) {
    const value = check()
    if (value) return value
    await new Promise(resolve => setTimeout(resolve, 10))
  }
  throw new Error(`timed out waiting for ${what}`)
}

before(() => {
  if (!url) return
  process.env.DATABASE_URL = url
  process.env.OPEN_ROUTER_API_KEY = 'test'
  globalThis.fetch = () => new Promise(resolve => {
    requests.push({
      answer: en => resolve(new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ en }) } }] }))),
    })
  })
})

after(async () => {
  globalThis.fetch = realFetch
  if (url) await (await import('../db/client.js')).sql.end()
})

test('a hand edit survives the pending AI job; a later Romanian edit translates again', { skip }, async () => {
  // Imported here: the database client reads DATABASE_URL when it loads.
  const { sql } = await import('../db/client.js')
  await (await import('../db/test-migrations.js')).migrateTestDatabase()
  await sql`INSERT INTO languages (code, name) VALUES ('en', 'English') ON CONFLICT DO NOTHING`
  const { createSeries, deleteSeries, listSeriesTranslations, updateSeries, updateSeriesTranslation } = await import('./series.js')
  const { seriesHandEdits } = await import('./ai-translation.js')
  const english = async (id: string) => {
    const row = (await listSeriesTranslations(id)).find(t => t.locale === 'en')
    return row && { name: row.name, description: row.description }
  }
  const jobsDone = () => until('the translation job to finish', () => seriesHandEdits.size() === 0)

  const { id } = await createSeries({ slug: `test-${Date.now()}`, name: 'Unu', description: 'Descriere' }, actor)
  try {
    const first = await until('the first translation request', () => requests.shift())
    await updateSeriesTranslation(id, 'en', { name: 'By hand' }, actor)
    first.answer({ name: 'AI one', description: 'AI description' })
    await jobsDone()
    assert.deepEqual(await english(id), { name: 'By hand', description: 'AI description' })

    await updateSeries(id, { name: 'Doi' }, actor)
    const second = await until('the second translation request', () => requests.shift())
    second.answer({ name: 'AI two' })
    await jobsDone()
    assert.deepEqual(await english(id), { name: 'AI two', description: 'AI description' })
  } finally {
    await deleteSeries(id, actor)
  }
})
