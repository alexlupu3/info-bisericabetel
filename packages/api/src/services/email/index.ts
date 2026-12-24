// Email connector (spec 16, ADR-037): settings, sending and the send log.
// Account management never depends on it (BR-074): callers get a result, never an exception.

import type { EmailKind, EmailLogEntry, EmailSettings, EmailTestResult } from '@betel/shared'
import { isEmailAddress } from '@betel/shared'
import { and, desc, eq, lt } from 'drizzle-orm'
import { db } from '../../db/client.js'
import { logAudit } from '../../db/audit.js'
import { emailLog, emailSettings } from '../../db/schema.js'
import { ServiceError, ValidationError } from '../errors.js'
import { parseSecretKey, seal, unseal } from '../secret-box.js'
import { brevoProvider } from './brevo.js'
import { deliver, redact } from './deliver.js'
import type { EmailProvider, SendResult } from './provider.js'
import { testEmail, type EmailContent } from './templates.js'

const LOG_DAYS = 90
const LOG_LIMIT = 50

type SettingsRow = typeof emailSettings.$inferSelect
export interface EmailActor { id: string; email: string }

/** The encryption key, or null when unset. Throws when malformed; checked once at startup. */
export function emailSecretKey(): Buffer | null {
  const value = process.env.EMAIL_SETTINGS_KEY?.trim()
  if (!value) return null
  try {
    return parseSecretKey(value)
  } catch (e) {
    throw new Error(`EMAIL_SETTINGS_KEY: ${(e as Error).message}`)
  }
}

async function loadRow(): Promise<SettingsRow | undefined> {
  const [row] = await db.select().from(emailSettings).where(eq(emailSettings.id, 1))
  return row
}

function readApiKey(row: SettingsRow | undefined): string | null {
  const key = emailSecretKey()
  return key && row?.apiKeyCipher ? unseal(row.apiKeyCipher, key) : null
}

function toSettings(row: SettingsRow | undefined): EmailSettings {
  return {
    provider: row?.provider ?? 'brevo',
    fromName: row?.fromName ?? '',
    fromEmail: row?.fromEmail ?? '',
    replyTo: row?.replyTo ?? null,
    enabled: row?.enabled ?? false,
    testedAt: row?.testedAt?.toISOString() ?? null,
    apiKeyHint: row?.apiKeyHint ?? null,
    encryptionReady: emailSecretKey() !== null,
    keyReadable: !row?.apiKeyCipher || readApiKey(row) !== null,
  }
}

export async function getEmailSettings(): Promise<EmailSettings> {
  return toSettings(await loadRow())
}

/** Turned on, tested, and the key can be read. */
export async function isEmailReady(): Promise<boolean> {
  const row = await loadRow()
  return !!row?.enabled && !!row.testedAt && readApiKey(row) !== null
}

function text(body: Record<string, unknown>, key: string): string | undefined {
  const value = body[key]
  if (value === undefined) return undefined
  if (typeof value !== 'string') throw new ValidationError(`${key} must be a string`)
  return value.trim()
}

export async function updateEmailSettings(input: unknown, actor: EmailActor): Promise<EmailSettings> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new ValidationError('body must be an object')
  const body = input as Record<string, unknown>
  const key = emailSecretKey()
  if (!key) throw new ServiceError('EMAIL_SETTINGS_KEY is not set', 409)

  const fromName = text(body, 'fromName')
  if (fromName !== undefined && (fromName.length > 100 || /[\r\n]/.test(fromName))) throw new ValidationError('fromName must be one line of at most 100 characters')
  const fromEmail = text(body, 'fromEmail')
  if (fromEmail && !isEmailAddress(fromEmail)) throw new ValidationError('fromEmail is not a valid address')
  const replyTo = body.replyTo === null ? null : text(body, 'replyTo')
  if (replyTo && !isEmailAddress(replyTo)) throw new ValidationError('replyTo is not a valid address')
  const apiKey = body.apiKey === null ? null : text(body, 'apiKey')
  if (apiKey !== undefined && apiKey !== null && !/^[\x21-\x7e]{8,500}$/.test(apiKey)) throw new ValidationError('apiKey is not a valid key')
  if (body.enabled !== undefined && typeof body.enabled !== 'boolean') throw new ValidationError('enabled must be a boolean')

  const row = await db.transaction(async tx => {
    await tx.insert(emailSettings).values({ id: 1 }).onConflictDoNothing()
    const [old] = await tx.select().from(emailSettings).where(eq(emailSettings.id, 1)).for('update')
    const next = {
      fromName: fromName ?? old.fromName,
      fromEmail: fromEmail ?? old.fromEmail,
      replyTo: replyTo === undefined ? old.replyTo : replyTo || null,
    }
    // A new key or sender has to be tested again before anything is sent with it.
    const untested = apiKey !== undefined || next.fromName !== old.fromName || next.fromEmail !== old.fromEmail
    const testedAt = untested ? null : old.testedAt
    if (body.enabled === true && (!testedAt || readApiKey(old) === null)) {
      throw new ServiceError('email can be turned on only after a successful test', 409)
    }
    const [row] = await tx.update(emailSettings).set({
      ...next,
      ...(apiKey !== undefined && {
        apiKeyCipher: apiKey === null ? null : seal(apiKey, key),
        apiKeyHint: apiKey === null ? null : apiKey.slice(-4),
      }),
      testedAt,
      enabled: untested ? false : (body.enabled as boolean | undefined) ?? old.enabled,
      updatedAt: new Date(),
    }).where(eq(emailSettings.id, 1)).returning()
    return row
  })

  await logAudit({
    userId: actor.id, userEmail: actor.email, action: 'email.settings.update', entityType: 'email',
    detail: { fields: ['apiKey', 'fromName', 'fromEmail', 'replyTo', 'enabled'].filter(f => body[f] !== undefined), enabled: row.enabled },
  })
  return toSettings(row)
}

async function send(
  row: SettingsRow, apiKey: string, provider: EmailProvider,
  mail: { kind: EmailKind; userId: string | null; to: string; content: EmailContent },
): Promise<SendResult> {
  const result = await deliver(provider, {
    kind: mail.kind, from: { name: row.fromName, email: row.fromEmail }, replyTo: row.replyTo ?? undefined, to: mail.to, ...mail.content,
  }, apiKey)
  return record(mail, result, apiKey)
}

/** Logs the outcome and returns it with a detail that is safe to show. */
async function record(mail: { kind: EmailKind; userId: string | null; to: string }, result: SendResult, apiKey: string): Promise<SendResult> {
  const safe: SendResult = result.ok ? result : { ...result, detail: redact(result.detail, apiKey) }
  try {
    await db.insert(emailLog).values({
      kind: mail.kind, userId: mail.userId, recipient: mail.to,
      ...(safe.ok ? { status: 'sent' as const, providerId: safe.providerId } : { status: 'failed' as const, errorKind: safe.kind, detail: safe.detail }),
    })
    await db.delete(emailLog).where(lt(emailLog.createdAt, new Date(Date.now() - LOG_DAYS * 24 * 60 * 60 * 1000)))
  } catch (err) {
    console.error('email log failed', err)
  }
  return safe
}

/** Sends one account email. Never throws. */
export async function sendEmail(
  mail: { kind: EmailKind; userId: string | null; to: string; content: EmailContent }, provider: EmailProvider = brevoProvider(),
): Promise<SendResult> {
  try {
    const row = await loadRow()
    const apiKey = readApiKey(row)
    if (!row?.enabled || !row.testedAt || apiKey === null) return { ok: false, kind: 'unavailable', detail: 'email is turned off' }
    return await send(row, apiKey, provider, mail)
  } catch (err) {
    console.error('sending email failed', err)
    return { ok: false, kind: 'unavailable', detail: 'internal error' }
  }
}

/** Checks the sender and sends a test to the signed-in super-admin's own address. */
export async function testEmailSettings(actor: EmailActor, provider: EmailProvider = brevoProvider()): Promise<EmailTestResult> {
  const row = await loadRow()
  const apiKey = readApiKey(row)
  if (!row || apiKey === null) throw new ServiceError('no readable API key is saved', 409)
  if (!row.fromEmail || !row.fromName) throw new ServiceError('the sender is not filled in', 409)

  const mail = { kind: 'test' as const, userId: actor.id, to: actor.email, content: testEmail() }
  const sender = await provider.checkSender(row.fromEmail, apiKey)
  const result = sender.ok ? await send(row, apiKey, provider, mail) : await record(mail, sender, apiKey)

  // Only if the key and sender are still the ones that were tested. A failed test proves nothing
  // about an earlier success (the service may be down), so it leaves the switch alone.
  if (result.ok) {
    await db.update(emailSettings).set({ testedAt: new Date() }).where(and(
      eq(emailSettings.id, 1), eq(emailSettings.apiKeyCipher, row.apiKeyCipher!),
      eq(emailSettings.fromEmail, row.fromEmail), eq(emailSettings.fromName, row.fromName),
    ))
  }
  await logAudit({
    userId: actor.id, userEmail: actor.email, action: 'email.test', entityType: 'email',
    detail: result.ok ? { ok: true } : { ok: false, kind: result.kind },
  })
  return result.ok ? { ok: true, domainChecked: sender.ok && sender.checked } : { ok: false, kind: result.kind, detail: result.detail }
}

export async function listEmailLog(): Promise<EmailLogEntry[]> {
  const rows = await db.select({
    id: emailLog.id, kind: emailLog.kind, recipient: emailLog.recipient, status: emailLog.status,
    errorKind: emailLog.errorKind, createdAt: emailLog.createdAt,
  }).from(emailLog).orderBy(desc(emailLog.createdAt)).limit(LOG_LIMIT)
  return rows.map(r => ({ ...r, createdAt: r.createdAt.toISOString() }))
}
