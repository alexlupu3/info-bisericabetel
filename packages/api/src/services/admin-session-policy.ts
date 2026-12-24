// Pure policy for admin login sessions (ADR-031): a short-lived access JWT plus a
// rotating refresh token kept in an httpOnly cookie and stored hashed in admin_sessions.
import { createHash, randomBytes } from 'crypto'

/** Lifetime of the access JWT sent as `Authorization: Bearer`. */
export const ACCESS_TOKEN_TTL = '15m'
/** A session ends after this long without a refresh (sliding). */
export const SESSION_IDLE_MS = 30 * 24 * 60 * 60 * 1000
/** A session ends this long after login, however active it is (absolute). */
export const SESSION_MAX_AGE_MS = 90 * 24 * 60 * 60 * 1000
/** How long the token replaced by a rotation is still accepted (concurrent tabs). */
export const ROTATION_GRACE_MS = 60 * 1000

export const REFRESH_COOKIE = 'betel_refresh'
/** The cookie is only sent to the auth endpoints, never to content or media routes. */
export const REFRESH_COOKIE_PATH = '/api/auth'

/** Random token for a refresh cookie or an account link; only its hash is stored. */
export function generateToken(): string {
  return randomBytes(32).toString('base64url')
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

/** Next expiry: idle timeout from now, capped by the absolute maximum age. */
export function nextExpiry(createdAt: Date, now: Date): Date {
  return new Date(Math.min(now.getTime() + SESSION_IDLE_MS, createdAt.getTime() + SESSION_MAX_AGE_MS))
}

export type RefreshDecision = 'rotate' | 'grace' | 'reuse' | 'expired'

/**
 * What to do with a presented refresh token, given which stored hash it matched.
 * - `rotate`: the current token; issue a new one.
 * - `grace`: the token just replaced by a rotation (another tab won the race);
 *   issue an access token only, the browser already holds the new cookie.
 * - `reuse`: a replaced token outside the grace window, or one replaced by any earlier
 *   rotation (`consumed`); treat as theft and revoke the session.
 * - `expired`: the session is past its expiry.
 */
export function decideRefresh(
  session: { expiresAt: Date; rotatedAt: Date | null },
  matched: 'current' | 'previous' | 'consumed',
  now: Date,
): RefreshDecision {
  if (session.expiresAt.getTime() <= now.getTime()) return 'expired'
  if (matched === 'current') return 'rotate'
  if (matched === 'previous' && session.rotatedAt && now.getTime() - session.rotatedAt.getTime() <= ROTATION_GRACE_MS) return 'grace'
  return 'reuse'
}
