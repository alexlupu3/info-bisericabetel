// Database side of admin login sessions (ADR-030). Policy lives in admin-session-policy.ts.
import { and, eq, lt, or } from 'drizzle-orm'
import { db } from '../db/client.js'
import { adminSessions } from '../db/schema.js'
import { decideRefresh, generateRefreshToken, hashRefreshToken, nextExpiry } from './admin-session-policy.js'

export interface IssuedRefreshToken { token: string; expiresAt: Date }

export type RefreshResult =
  | { kind: 'rotated'; userId: string; token: string; expiresAt: Date }
  | { kind: 'grace'; userId: string }
  | { kind: 'invalid' }

export async function createSession(userId: string, userAgent: string | undefined, now = new Date()): Promise<IssuedRefreshToken> {
  const token = generateRefreshToken()
  const expiresAt = nextExpiry(now, now)
  await db.insert(adminSessions).values({
    userId,
    tokenHash: hashRefreshToken(token),
    userAgent: userAgent?.slice(0, 500) ?? null,
    createdAt: now,
    lastUsedAt: now,
    expiresAt,
  })
  return { token, expiresAt }
}

/** Validates a presented refresh token and rotates it. Reuse of an old token revokes the session. */
export async function refreshSession(token: string, now = new Date()): Promise<RefreshResult> {
  const hash = hashRefreshToken(token)
  const [session] = await db.select().from(adminSessions)
    .where(or(eq(adminSessions.tokenHash, hash), eq(adminSessions.previousTokenHash, hash)))
    .limit(1)
  if (!session) return { kind: 'invalid' }

  const matched = session.tokenHash === hash ? 'current' : 'previous'
  const decision = decideRefresh(session, matched, now)

  if (decision === 'expired' || decision === 'reuse') {
    await db.delete(adminSessions).where(eq(adminSessions.id, session.id))
    return { kind: 'invalid' }
  }
  if (decision === 'grace') return { kind: 'grace', userId: session.userId }

  const next = generateRefreshToken()
  const expiresAt = nextExpiry(session.createdAt, now)
  // Conditional on the old hash so two concurrent refreshes cannot both rotate.
  const [rotated] = await db.update(adminSessions)
    .set({ tokenHash: hashRefreshToken(next), previousTokenHash: hash, rotatedAt: now, lastUsedAt: now, expiresAt })
    .where(and(eq(adminSessions.id, session.id), eq(adminSessions.tokenHash, hash)))
    .returning({ id: adminSessions.id })
  // Lost the race: the other request rotated a moment ago, so this one is inside the grace window.
  if (!rotated) return { kind: 'grace', userId: session.userId }
  return { kind: 'rotated', userId: session.userId, token: next, expiresAt }
}

export async function revokeSession(token: string): Promise<void> {
  const hash = hashRefreshToken(token)
  await db.delete(adminSessions)
    .where(or(eq(adminSessions.tokenHash, hash), eq(adminSessions.previousTokenHash, hash)))
}

export async function revokeUserSessions(userId: string): Promise<void> {
  await db.delete(adminSessions).where(eq(adminSessions.userId, userId))
}

export async function purgeExpiredSessions(now = new Date()): Promise<void> {
  await db.delete(adminSessions).where(lt(adminSessions.expiresAt, now))
}
