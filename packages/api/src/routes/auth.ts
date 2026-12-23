import type { FastifyInstance, FastifyReply } from 'fastify'
import bcrypt from 'bcryptjs'
import { eq } from 'drizzle-orm'
import { PASSWORD_ERRORS, passwordProblem } from '@betel/shared'
import { db } from '../db/client.js'
import { users } from '../db/schema.js'
import { ACCESS_TOKEN_TTL, REFRESH_COOKIE, REFRESH_COOKIE_PATH } from '../services/admin-session-policy.js'
import {
  createSession, purgeExpiredSessions, refreshSession, revokeSession, revokeUserSessions,
} from '../services/admin-sessions.js'
import { AttemptLimiter } from '../services/attempt-limiter.js'
import { sendTooManyRequests } from '../services/request-limits.js'
import { publicBaseUrl } from '../services/public-url.js'

// Wrong passwords for one account from one visitor (FR-149.3). Keyed by both, so a stranger
// elsewhere cannot lock an admin out.
const failedLogins = new AttemptLimiter({ max: 5, windowMs: 15 * 60 * 1000 })

// Compared when the email is unknown, so the answer takes as long as for a wrong password
// (FR-149.4). Hash of a discarded random value, at the cost used for real passwords.
const DUMMY_HASH = '$2b$12$UH18p4iP5s0nzsv7sYrFIeIfFxbes.4fLH6LzLO1HpTd17FT4kZDS'

interface LoginBody {
  email: string
  password: string
  /** false: access token only, no refresh-token session (scripts such as the stdio MCP server). */
  session?: boolean
}

type TokenUser = { id: string; email: string; role: string; mustChangePassword: boolean }

export async function authRoutes(app: FastifyInstance) {
  // Secure whenever the app is served over HTTPS; plain-HTTP local runs still work.
  const secureCookie = publicBaseUrl().startsWith('https://')

  const signAccessToken = (user: TokenUser) => app.jwt.sign(
    { sub: user.id, email: user.email, role: user.role, mustChangePassword: user.mustChangePassword },
    { expiresIn: ACCESS_TOKEN_TTL },
  )

  const setRefreshCookie = (reply: FastifyReply, token: string, expires: Date) => {
    reply.setCookie(REFRESH_COOKIE, token, {
      httpOnly: true, secure: secureCookie, sameSite: 'strict', path: REFRESH_COOKIE_PATH, expires,
    })
  }

  const clearRefreshCookie = (reply: FastifyReply) => {
    reply.clearCookie(REFRESH_COOKIE, { path: REFRESH_COOKIE_PATH })
  }

  app.post<{ Body: LoginBody }>('/auth/login', {
    config: { rateLimit: { max: 30, timeWindow: '15 minutes' } },
  }, async (req, reply) => {
    const { email, password } = req.body ?? {}

    if (!email || !password || typeof email !== 'string' || typeof password !== 'string') {
      return reply.code(400).send({ error: 'email and password are required' })
    }

    const attemptKey = `${req.ip} ${email.trim().toLowerCase()}`
    const retryAfter = failedLogins.take(attemptKey)
    if (retryAfter > 0) return sendTooManyRequests(reply, retryAfter)

    const [user] = await db.select().from(users).where(eq(users.email, email))
    const valid = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH)
    if (!user || !valid) {
      return reply.code(401).send({ error: 'Invalid credentials' })
    }
    failedLogins.clear(attemptKey)

    const token = signAccessToken(user)
    if (req.body.session !== false) {
      const session = await createSession(user.id, req.headers['user-agent'])
      setRefreshCookie(reply, session.token, session.expiresAt)
      // Housekeeping: logins are rare enough to sweep expired sessions here.
      purgeExpiredSessions().catch(err => req.log.warn({ err }, 'purging expired admin sessions failed'))
    }

    return {
      token,
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        mustChangePassword: user.mustChangePassword,
      },
    }
  })

  app.post<{ Body: { currentPassword: string; newPassword: string } }>(
    '/auth/change-password',
    { preHandler: [app.authenticate], config: { rateLimit: { max: 10, timeWindow: '15 minutes' } } },
    async (req, reply) => {
      const { currentPassword, newPassword } = req.body ?? {}
      const userId = (req.user as { sub: string }).sub

      const problem = passwordProblem(newPassword)
      if (problem) return reply.code(400).send({ error: `New ${PASSWORD_ERRORS[problem]}` })
      if (typeof currentPassword !== 'string') return reply.code(400).send({ error: 'Current password is incorrect' })

      const [user] = await db.select().from(users).where(eq(users.id, userId))
      if (!user) return reply.code(404).send({ error: 'User not found' })

      const valid = await bcrypt.compare(currentPassword, user.passwordHash)
      // 400, not 401: a 401 here means only an expired access token, which the app refreshes and retries.
      if (!valid) return reply.code(400).send({ error: 'Current password is incorrect' })

      const hash = await bcrypt.hash(newPassword, 12)
      await db.update(users)
        .set({ passwordHash: hash, mustChangePassword: false, updatedAt: new Date() })
        .where(eq(users.id, userId))
      // A new password signs out every device, this one included (the app logs out next).
      await revokeUserSessions(userId)
      clearRefreshCookie(reply)

      return { ok: true }
    }
  )

  // Exchanges the refresh cookie for a new access token, rotating the cookie.
  app.post('/auth/refresh', {
    config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
  }, async (req, reply) => {
    const presented = req.cookies[REFRESH_COOKIE]
    if (!presented) return reply.code(401).send({ error: 'No session' })

    const result = await refreshSession(presented)
    if (result.kind === 'invalid') {
      clearRefreshCookie(reply)
      return reply.code(401).send({ error: 'Session expired' })
    }

    const [user] = await db.select({
      id: users.id, email: users.email, role: users.role, mustChangePassword: users.mustChangePassword,
    }).from(users).where(eq(users.id, result.userId))
    if (!user) {
      clearRefreshCookie(reply)
      return reply.code(401).send({ error: 'Session expired' })
    }

    if (result.kind === 'rotated') setRefreshCookie(reply, result.token, result.expiresAt)
    return { token: signAccessToken(user), user }
  })

  app.post('/auth/logout', async (req, reply) => {
    const presented = req.cookies[REFRESH_COOKIE]
    if (presented) await revokeSession(presented)
    clearRefreshCookie(reply)
    return reply.code(204).send()
  })

  app.get('/auth/me', { preHandler: [app.authenticate] }, async req => {
    const userId = (req.user as { sub: string }).sub
    const [user] = await db.select({
      id: users.id, email: users.email, role: users.role,
      mustChangePassword: users.mustChangePassword,
    }).from(users).where(eq(users.id, userId))
    return user
  })
}
