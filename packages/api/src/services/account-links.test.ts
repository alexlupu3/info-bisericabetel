// Reset and invitation links against a real PostgreSQL. Skipped unless TEST_DATABASE_URL points at
// a disposable database (migrations are applied to it). Nothing is sent: the provider is a fake.

import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import type { EmailProvider } from './email/provider.js'

const url = process.env.TEST_DATABASE_URL
const skip = url ? false : 'TEST_DATABASE_URL is not set'
let sealed = ''
const mails: { to: string; text: string }[] = []
const provider: EmailProvider = {
  checkSender: async () => ({ ok: true, checked: true }),
  send: async m => { mails.push({ to: m.to, text: m.text }); return { ok: true, providerId: '1' } },
}
const tokensFor = (email: string) => mails.filter(m => m.to === email).map(m => m.text.match(/#token=([\w-]+)/)![1])

before(async () => {
  if (!url) return
  process.env.DATABASE_URL = url
  process.env.PUBLIC_BASE_URL = 'https://example.com'
  process.env.EMAIL_SETTINGS_KEY = randomBytes(32).toString('base64')
  await (await import('../db/test-migrations.js')).migrateTestDatabase()
  const { seal } = await import('./secret-box.js')
  sealed = seal('key-12345678', Buffer.from(process.env.EMAIL_SETTINGS_KEY, 'base64'))
})
after(async () => { if (url) await (await import('../db/client.js')).sql.end() })

/** Turns email on while `work` runs. */
async function withEmail(work: () => Promise<void>) {
  const { sql } = await import('../db/client.js')
  const { lockEmailSettings } = await import('../db/test-migrations.js')
  const unlock = await lockEmailSettings()
  try {
    await sql`DELETE FROM email_settings`
    await sql`INSERT INTO email_settings (id, api_key_cipher, from_name, from_email, enabled, tested_at) VALUES (1, ${sealed}, 'B', 'b@example.com', true, now())`
    await work()
  } finally {
    await unlock()
  }
}

async function addUser(email = `${randomUUID()}@example.com`, invited = false) {
  const { sql } = await import('../db/client.js')
  const [row] = await sql`INSERT INTO users (email, password_hash, role, invite_pending) VALUES (${email}, 'old', 'admin', ${invited}) RETURNING id`
  await sql`INSERT INTO admin_sessions (user_id, token_hash, expires_at) VALUES (${row.id}, ${randomUUID()}, now() + interval '1 day')`
  return { id: row.id as string, email }
}

test('a link works once, ends the sessions and cancels the other links', { skip }, () => withEmail(async () => {
  const { sql } = await import('../db/client.js')
  const links = await import('./account-links.js')
  const user = await addUser(undefined, true)
  await links.sendAccountLink(user, 'invite', { replace: true }, provider)
  await links.requestPasswordReset(user.email.toUpperCase(), provider)
  const [invite, reset] = tokensFor(user.email)
  assert.deepEqual(await links.checkAccountLink(invite), { email: user.email, purpose: 'invite' })
  assert.deepEqual(await links.checkAccountLink(reset), { email: user.email, purpose: 'reset' })
  const stored = await sql`SELECT token_hash FROM account_tokens WHERE user_id = ${user.id}`
  assert.ok(stored.every(r => r.token_hash !== invite && r.token_hash !== reset))

  const used = await Promise.all([1, 2, 3].map(n => links.useAccountLink(invite, `password-${n}`)))
  assert.equal(used.filter(Boolean).length, 1)
  assert.equal(await links.checkAccountLink(reset), null)
  const [row] = await sql`SELECT password_hash <> 'old' AS changed, invite_pending, must_change_password,
    (SELECT count(*)::int FROM admin_sessions WHERE user_id = users.id) AS sessions FROM users WHERE id = ${user.id}`
  assert.deepEqual({ ...row }, { changed: true, invite_pending: false, must_change_password: false, sessions: 0 })
}))

test('an expired link is refused, a resend replaces the earlier one, a changed password cancels it', { skip }, () => withEmail(async () => {
  const { sql } = await import('../db/client.js')
  const links = await import('./account-links.js')
  const user = await addUser()
  for (let i = 0; i < 2; i++) await links.sendAccountLink(user, 'invite', { replace: true }, provider)
  const [first, second] = tokensFor(user.email)
  assert.equal(await links.checkAccountLink(first), null)
  await sql`UPDATE account_tokens SET expires_at = now() - interval '1 second' WHERE user_id = ${user.id}`
  assert.equal(await links.useAccountLink(second, 'password-1'), false)
  await links.sendAccountLink(user, 'reset', { replace: false }, provider)
  await links.setPassword(user.id, 'password-2', { mustChange: true })
  assert.equal(await links.checkAccountLink(tokensFor(user.email)[2]), null)
}))

test('at most 3 reset emails an hour, also in parallel; earlier links stay valid; unknown addresses get none', { skip }, () => withEmail(async () => {
  const links = await import('./account-links.js')
  const user = await addUser()
  const before = mails.length
  await Promise.all(Array.from({ length: 6 }, () => links.requestPasswordReset(user.email, provider)))
  await links.requestPasswordReset(`${randomUUID()}@example.com`, provider)
  assert.equal(mails.length - before, 3)
  for (const token of tokensFor(user.email)) assert.ok(await links.checkAccountLink(token))
}))

test('emails match without regard to case, unless that is ambiguous', { skip }, async () => {
  const links = await import('./account-links.js')
  const id = randomUUID()
  const upper = await addUser(`A-${id}@Example.com`)
  assert.equal((await links.findUserByEmail(` a-${id}@example.com `))?.id, upper.id)
  const lower = await addUser(`a-${id}@EXAMPLE.com`)
  assert.equal(await links.findUserByEmail(`a-${id}@example.com`), undefined)
  assert.equal((await links.findUserByEmail(lower.email))?.id, lower.id)
})

test('a sign-in checked against the old password gets no session after a reset', { skip }, async () => {
  const { sql } = await import('../db/client.js')
  const { createSession } = await import('./admin-sessions.js')
  const links = await import('./account-links.js')
  const user = await addUser()
  const verified = { id: user.id, passwordHash: 'old' }
  assert.ok(await createSession(verified, undefined))
  // Whichever comes first, nothing opened with the old password is left.
  await Promise.all([links.setPassword(user.id, 'password-1', { mustChange: false }), ...Array.from({ length: 5 }, () => createSession(verified, undefined))])
  assert.equal(await createSession(verified, undefined), null)
  assert.equal((await sql`SELECT 1 FROM admin_sessions WHERE user_id = ${user.id}`).length, 0)
})

test('a password is not replaced when what was checked no longer holds', { skip }, async () => {
  const { sql } = await import('../db/client.js')
  const { eq } = await import('drizzle-orm')
  const { users } = await import('../db/schema.js')
  const links = await import('./account-links.js')
  const user = await addUser()
  assert.equal(await links.setPassword(user.id, 'password-1', { mustChange: true, onlyIf: eq(users.invitePending, true) }), false)
  const [row] = await sql`SELECT password_hash FROM users WHERE id = ${user.id}`
  assert.equal(row.password_hash, 'old')
})

test('resends at the same time leave one working link', { skip }, () => withEmail(async () => {
  const links = await import('./account-links.js')
  const user = await addUser(undefined, true)
  await Promise.all(Array.from({ length: 5 }, () => links.sendAccountLink(user, 'invite', { replace: true }, provider)))
  const working = await Promise.all(tokensFor(user.email).map(t => links.checkAccountLink(t)))
  assert.equal(working.length, 5)
  assert.equal(working.filter(Boolean).length, 1)
}))

test('using a link also ends the session the browser presents', { skip }, () => withEmail(async () => {
  const { sql } = await import('../db/client.js')
  const { createSession } = await import('./admin-sessions.js')
  const links = await import('./account-links.js')
  const [user, other] = [await addUser(), await addUser()]
  const presented = await createSession({ id: other.id, passwordHash: 'old' }, undefined)
  await links.sendAccountLink(user, 'reset', { replace: false }, provider)
  assert.equal(await links.useAccountLink(tokensFor(user.email)[0], 'password-1', presented!.token), true)
  assert.equal((await sql`SELECT 1 FROM admin_sessions WHERE user_id = ${other.id}`).length, 1) // the one from addUser
}))

test('login: an address too long for any account is refused and not remembered', { skip }, async () => {
  const { default: Fastify } = await import('fastify')
  const { authRoutes } = await import('../routes/auth.js')
  const app = Fastify()
  app.decorate('authenticate', async () => {})
  await app.register(authRoutes)
  const attempt = async (email: string) =>
    (await app.inject({ method: 'POST', url: '/auth/login', payload: { email, password: 'wrong' } })).statusCode
  const [long, normal] = [`${'a'.repeat(300)}@example.com`, 'nobody@example.com']
  const statuses = async (email: string) => { const out = []; for (let i = 0; i < 6; i++) out.push(await attempt(email)); return out }
  assert.deepEqual(await statuses(long), Array(6).fill(401)) // a counted one would end in 429
  assert.deepEqual(await statuses(normal), [401, 401, 401, 401, 401, 429])
  await app.close()
})
