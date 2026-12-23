// Database side of admin login sessions (ADR-031). Policy lives in admin-session-policy.ts.
import { and, eq, lt, or, type SQL } from 'drizzle-orm'
import { db } from '../db/client.js'
import { adminSessions, adminSessionUsedTokens, users } from '../db/schema.js'
import { decideRefresh, generateToken, hashToken, nextExpiry } from './admin-session-policy.js'

export interface IssuedRefreshToken { token: string; expiresAt: Date }

export type RefreshResult =
  | { kind: 'rotated'; userId: string; token: string; expiresAt: Date }
  | { kind: 'grace'; userId: string }
  | { kind: 'invalid' }

/**
 * Makes sign-ins, password changes and account links of one user take turns, until the end of the
 * transaction. Lock before touching the user's sessions or links. False when the user is gone or
 * `condition` does not hold.
 */
export async function lockUser(tx: Pick<typeof db, 'select'>, userId: string, condition?: SQL): Promise<boolean> {
  // Locked first and checked after, so the check sees what the previous holder wrote.
  await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for('update')
  const [row] = await tx.select({ id: users.id }).from(users).where(and(eq(users.id, userId), condition))
  return Boolean(row)
}

/** Null when the password has changed since `passwordHash` was verified. */
export async function createSession(
  user: { id: string; passwordHash: string }, userAgent: string | undefined, now = new Date(),
): Promise<IssuedRefreshToken | null> {
  const token = generateToken()
  const expiresAt = nextExpiry(now, now)
  return db.transaction(async tx => {
    if (!(await lockUser(tx, user.id, eq(users.passwordHash, user.passwordHash)))) return null
    await tx.insert(adminSessions).values({
      userId: user.id,
      tokenHash: hashToken(token),
      userAgent: userAgent?.slice(0, 500) ?? null,
      createdAt: now,
      lastUsedAt: now,
      expiresAt,
    })
    return { token, expiresAt }
  })
}

/** Finds the session a token belongs to, and whether it is its current, just-replaced or an older token. */
async function findSession(hash: string) {
  const [session] = await db.select().from(adminSessions)
    .where(or(eq(adminSessions.tokenHash, hash), eq(adminSessions.previousTokenHash, hash)))
    .limit(1)
  if (session) return { session, matched: session.tokenHash === hash ? 'current' as const : 'previous' as const }

  const [used] = await db.select({ sessionId: adminSessionUsedTokens.sessionId })
    .from(adminSessionUsedTokens).where(eq(adminSessionUsedTokens.tokenHash, hash))
  if (!used) return null
  const [owner] = await db.select().from(adminSessions).where(eq(adminSessions.id, used.sessionId))
  return owner ? { session: owner, matched: 'consumed' as const } : null
}

/**
 * Validates a presented refresh token and rotates it. Presenting any token an earlier
 * rotation replaced (outside the grace window) is reuse and revokes the whole session.
 */
export async function refreshSession(token: string, now = new Date()): Promise<RefreshResult> {
  const hash = hashToken(token)
  const found = await findSession(hash)
  if (!found) return { kind: 'invalid' }
  const { session, matched } = found

  const decision = decideRefresh(session, matched, now)
  if (decision === 'expired' || decision === 'reuse') {
    // Cascades to admin_session_used_tokens.
    await db.delete(adminSessions).where(eq(adminSessions.id, session.id))
    return { kind: 'invalid' }
  }
  if (decision === 'grace') return { kind: 'grace', userId: session.userId }

  const next = generateToken()
  const expiresAt = nextExpiry(session.createdAt, now)
  const rotated = await db.transaction(async tx => {
    // Conditional on the old hash so two concurrent refreshes cannot both rotate.
    const [row] = await tx.update(adminSessions)
      .set({ tokenHash: hashToken(next), previousTokenHash: hash, rotatedAt: now, lastUsedAt: now, expiresAt })
      .where(and(eq(adminSessions.id, session.id), eq(adminSessions.tokenHash, hash)))
      .returning({ id: adminSessions.id })
    if (row) {
      await tx.insert(adminSessionUsedTokens).values({ tokenHash: hash, sessionId: session.id, usedAt: now })
        .onConflictDoNothing()
    }
    return Boolean(row)
  })
  // Lost the race: the other request rotated a moment ago, so this one is inside the grace window.
  if (!rotated) return { kind: 'grace', userId: session.userId }
  return { kind: 'rotated', userId: session.userId, token: next, expiresAt }
}

export async function revokeSession(token: string, executor: Pick<typeof db, 'delete'> = db): Promise<void> {
  const hash = hashToken(token)
  await executor.delete(adminSessions)
    .where(or(eq(adminSessions.tokenHash, hash), eq(adminSessions.previousTokenHash, hash)))
}

export async function purgeExpiredSessions(now = new Date()): Promise<void> {
  await db.delete(adminSessions).where(lt(adminSessions.expiresAt, now))
}
