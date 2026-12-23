import type { FastifyInstance, FastifyRequest } from 'fastify'
import { eq } from 'drizzle-orm'
import { db } from '../../db/client.js'
import { users } from '../../db/schema.js'
import { getEmailSettings, listEmailLog, testEmailSettings, updateEmailSettings, type EmailActor } from '../../services/email/index.js'
import { sendServiceError } from '../../services/errors.js'

function superAdminOnly(req: any, reply: any, done: any) {
  if (req.user?.role !== 'super-admin') {
    reply.code(403).send({ error: 'Forbidden' })
    return
  }
  done()
}

const actorOf = (req: FastifyRequest): EmailActor => {
  const { sub, email } = req.user as { sub: string; email: string }
  return { id: sub, email }
}

// Email connector (FR-145, FR-146).
export async function adminEmailRoutes(app: FastifyInstance) {
  const auth = [app.authenticate, superAdminOnly]

  app.get('/admin/email/settings', { preHandler: auth }, () => getEmailSettings())

  app.put('/admin/email/settings', { preHandler: auth }, async (req, reply) => {
    try {
      return await updateEmailSettings(req.body, actorOf(req))
    } catch (e) {
      return sendServiceError(reply, e)
    }
  })

  app.post('/admin/email/test', {
    preHandler: auth, config: { rateLimit: { max: 10, timeWindow: '1 hour' } },
  }, async (req, reply) => {
    try {
      // The account's current address, not the one in the token.
      const { id } = actorOf(req)
      const [user] = await db.select({ email: users.email }).from(users).where(eq(users.id, id))
      if (!user) return reply.code(401).send({ error: 'Unauthorized' })
      return await testEmailSettings({ id, email: user.email })
    } catch (e) {
      return sendServiceError(reply, e)
    }
  })

  app.get('/admin/email/log', { preHandler: auth }, async () => ({ log: await listEmailLog() }))
}
