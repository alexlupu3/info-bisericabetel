// Reset and invitation links (FR-147, FR-148, BR-073): single-use, expiring, stored only as a hash.

import bcrypt from 'bcryptjs'
import type { AccountLinkPurpose } from '@betel/shared'
import { and, eq, gt, lt, sql, type SQL } from 'drizzle-orm'
import { db } from '../db/client.js'
import { accountTokens, adminSessions, emailLog, users } from '../db/schema.js'
import { logAudit } from '../db/audit.js'
import { generateToken, hashToken } from './admin-session-policy.js'
import { lockUser, revokeSession } from './admin-sessions.js'
import { sendEmail } from './email/index.js'
import type { EmailProvider, SendResult } from './email/provider.js'
import { inviteEmail, resetEmail } from './email/templates.js'
import { createKeyedQueue } from './keyed-queue.js'
import { absoluteUrl } from './public-url.js'

const HOUR = 60 * 60 * 1000
const LIFETIME: Record<AccountLinkPurpose, number> = { reset: HOUR, invite: 7 * 24 * HOUR }
/** Reset emails one account can get, so nobody can flood an inbox. */
const RESETS_PER_HOUR = 3
const RESETS_PER_DAY = 6
const BCRYPT_COST = 12

export const normalizeEmail = (email: string) => email.trim().toLowerCase()

/**
 * The account for an email address (BR-075): the exact value first, then ignoring case, but only
 * when that leaves one account. Older rows may differ in case alone.
 */
export async function findUserByEmail(email: string) {
  const value = email.trim()
  const [exact] = await db.select().from(users).where(eq(users.email, value))
  if (exact) return exact
  const similar = await db.select().from(users).where(sql`lower(${users.email}) = ${value.toLowerCase()}`).limit(2)
  return similar.length === 1 ? similar[0] : undefined
}

/**
 * Sends a link to choose a password. `replace` cancels the account's earlier links; a request from
 * the public form must not, or a stranger could keep breaking them.
 */
export async function sendAccountLink(
  user: { id: string; email: string }, purpose: AccountLinkPurpose, { replace }: { replace: boolean }, provider?: EmailProvider,
): Promise<SendResult> {
  const token = generateToken()
  await db.transaction(async tx => {
    // In turn with password changes and other links for this user, or one could miss this link.
    await lockUser(tx, user.id)
    if (replace) await tx.delete(accountTokens).where(eq(accountTokens.userId, user.id))
    await tx.delete(accountTokens).where(lt(accountTokens.expiresAt, new Date()))
    await tx.insert(accountTokens).values({
      tokenHash: hashToken(token), userId: user.id, purpose, expiresAt: new Date(Date.now() + LIFETIME[purpose]),
    })
  })
  // In the fragment, which browsers do not send, so the token stays out of server and proxy logs.
  const url = `${absoluteUrl('/admin/set-password')}#token=${token}`
  const content = (purpose === 'reset' ? resetEmail : inviteEmail)({ email: user.email, url })
  return sendEmail({ kind: purpose, userId: user.id, to: user.email, content }, provider)
}

// One request per account at a time, so parallel ones cannot all pass the count below.
const resetQueue = createKeyedQueue()

/** The public "forgot password" request. Says nothing about the outcome (FR-147.2). */
export function requestPasswordReset(email: string, provider?: EmailProvider): Promise<void> {
  return resetQueue.run(normalizeEmail(email), async () => {
    try {
      const user = await findUserByEmail(email)
      if (!user) return
      const [{ hour, day }] = await db.select({
        hour: sql<number>`(count(*) FILTER (WHERE ${emailLog.createdAt} > now() - interval '1 hour'))::int`,
        day: sql<number>`count(*)::int`,
      }).from(emailLog).where(and(
        eq(emailLog.userId, user.id), eq(emailLog.kind, 'reset'), sql`${emailLog.createdAt} > now() - interval '1 day'`,
      ))
      if (hour >= RESETS_PER_HOUR || day >= RESETS_PER_DAY) return
      await sendAccountLink(user, 'reset', { replace: false }, provider)
    } catch (err) {
      console.error('password reset request failed', err)
    }
  })
}

const valid = (token: string) => and(eq(accountTokens.tokenHash, hashToken(token)), gt(accountTokens.expiresAt, new Date()))

/** Whose link it is, or null when it is unknown, used or expired. Changes nothing. */
export async function checkAccountLink(token: string): Promise<{ email: string; purpose: AccountLinkPurpose } | null> {
  const [row] = await db.select({ email: users.email, purpose: accountTokens.purpose })
    .from(accountTokens).innerJoin(users, eq(users.id, accountTokens.userId)).where(valid(token))
  return row ?? null
}

/**
 * Uses the link: sets the password and ends the user's sessions, plus the one `presented` by the
 * browser, whoever's it is. False when the link is no longer valid.
 */
export async function useAccountLink(token: string, password: string, presented?: string): Promise<boolean> {
  const [link] = await db.select({ userId: accountTokens.userId }).from(accountTokens).where(valid(token))
  if (!link) return false
  const passwordHash = await bcrypt.hash(password, BCRYPT_COST)
  const user = await db.transaction(async tx => {
    await lockUser(tx, link.userId)
    // The delete decides: of two simultaneous uses, only one gets the row.
    const [used] = await tx.delete(accountTokens).where(valid(token)).returning({ userId: accountTokens.userId, purpose: accountTokens.purpose })
    if (!used) return null
    const [user] = await storePassword(tx, used.userId, passwordHash, false)
    if (presented) await revokeSession(presented, tx)
    return { ...user, purpose: used.purpose }
  })
  if (!user) return false
  await logAudit({
    userId: user.id, userEmail: user.email, action: 'user.password-set', entityType: 'user', entityId: user.id, detail: { purpose: user.purpose },
  })
  return true
}

type Executor = Pick<typeof db, 'update' | 'delete'>

/** Every password change cancels the user's links and sessions (BR-073). Call `lockUser` first. */
async function storePassword(tx: Executor, userId: string, passwordHash: string, mustChangePassword: boolean) {
  await tx.delete(accountTokens).where(eq(accountTokens.userId, userId))
  await tx.delete(adminSessions).where(eq(adminSessions.userId, userId))
  return tx.update(users).set({ passwordHash, mustChangePassword, invitePending: false, updatedAt: new Date() })
    .where(eq(users.id, userId)).returning({ id: users.id, email: users.email })
}

/**
 * Sets a password. `onlyIf` is what the caller checked about the user beforehand; it is checked
 * again under the lock, and false is returned when it no longer holds.
 */
export async function setPassword(
  userId: string, password: string, { mustChange, onlyIf }: { mustChange: boolean; onlyIf?: SQL },
): Promise<boolean> {
  const passwordHash = await bcrypt.hash(password, BCRYPT_COST)
  return db.transaction(async tx => {
    if (!(await lockUser(tx, userId, onlyIf))) return false
    await storePassword(tx, userId, passwordHash, mustChange)
    return true
  })
}
