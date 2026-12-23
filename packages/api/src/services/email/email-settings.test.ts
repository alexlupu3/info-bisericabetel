// Email settings against a real PostgreSQL. Skipped unless TEST_DATABASE_URL points at a
// disposable database (migrations are applied to it). Nothing is sent: the provider is a fake.

import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import type { EmailProvider } from './provider.js'

const url = process.env.TEST_DATABASE_URL
const skip = url ? false : 'TEST_DATABASE_URL is not set'
const KEY = 'xkeysib-test-1a2b'

before(async () => {
  if (!url) return
  process.env.DATABASE_URL = url
  process.env.EMAIL_SETTINGS_KEY = randomBytes(32).toString('base64')
  await (await import('../../db/test-migrations.js')).migrateTestDatabase()
})
after(async () => { if (url) await (await import('../../db/client.js')).sql.end() })

test('save, test, turn on; a changed sender or another encryption key turns it off', { skip }, async t => {
  t.after(await (await import('../../db/test-migrations.js')).lockEmailSettings())
  const { sql } = await import('../../db/client.js')
  const email = await import('./index.js')
  await sql`DELETE FROM email_settings`
  const address = `${randomUUID()}@example.com`
  const [{ id }] = await sql`INSERT INTO users (email, password_hash, role) VALUES (${address}, 'x', 'super-admin') RETURNING id`
  const actor = { id: id as string, email: address }
  const sent: string[] = []
  const provider: EmailProvider = {
    checkSender: async () => ({ ok: true, checked: false }),
    send: async m => { sent.push(m.to); return { ok: true, providerId: '1' } },
  }
  const failing: EmailProvider = { ...provider, send: async (_m, key) => ({ ok: false, kind: 'rejected', detail: `bad ${key}` }) }

  const saved = await email.updateEmailSettings({ apiKey: KEY, fromName: 'Betel', fromEmail: 'noreply@example.com' }, actor)
  assert.equal(saved.apiKeyHint, '1a2b')
  assert.ok(!JSON.stringify(saved).includes(KEY))
  const [row] = await sql`SELECT api_key_cipher FROM email_settings`
  assert.ok(!row.api_key_cipher.includes(KEY))

  await assert.rejects(email.updateEmailSettings({ enabled: true }, actor), { status: 409 })
  assert.deepEqual(await email.testEmailSettings(actor, failing), { ok: false, kind: 'rejected', detail: 'bad [key]' })
  await assert.rejects(email.updateEmailSettings({ enabled: true }, actor), { status: 409 })
  assert.deepEqual(await email.testEmailSettings(actor, provider), { ok: true, domainChecked: false })
  assert.deepEqual(sent, [address])
  assert.equal((await email.updateEmailSettings({ enabled: true }, actor)).enabled, true)
  assert.equal(await email.isEmailReady(), true)

  // The reply-to address is not part of what a test proves.
  assert.equal((await email.updateEmailSettings({ replyTo: 'office@example.com' }, actor)).enabled, true)
  const changed = await email.updateEmailSettings({ fromEmail: 'other@example.com' }, actor)
  assert.deepEqual([changed.enabled, changed.testedAt], [false, null])

  await email.testEmailSettings(actor, provider)
  await email.updateEmailSettings({ enabled: true }, actor)
  process.env.EMAIL_SETTINGS_KEY = randomBytes(32).toString('base64')
  assert.equal(await email.isEmailReady(), false)
  assert.equal((await email.getEmailSettings()).keyReadable, false)

  const log = (await email.listEmailLog()).filter(m => m.recipient === address)
  assert.deepEqual(log.map(m => m.status), ['sent', 'sent', 'failed'])
  const [audit] = await sql`SELECT count(*)::int AS n FROM audit_log WHERE detail::text LIKE ${'%' + KEY + '%'}`
  assert.equal(audit.n, 0)
})

test('the SQL console role cannot read the key or the links', { skip }, async () => {
  const { sql } = await import('../../db/client.js')
  const as = (query: string) => sql.begin(async tx => { await tx.unsafe('SET LOCAL ROLE betel_sql_console'); return tx.unsafe(query) })
  await assert.rejects(as('SELECT * FROM email_settings'), /permission denied/)
  await assert.rejects(as('SELECT * FROM account_tokens'), /permission denied/)
  await assert.rejects(as('DELETE FROM email_log'), /permission denied/)
  await as('SELECT * FROM email_log')
  await as('SELECT invite_pending FROM users')
})
