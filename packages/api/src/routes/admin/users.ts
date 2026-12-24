import { randomBytes } from 'crypto'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import bcrypt from 'bcryptjs'
import { isEmailAddress, type AccountDelivery, type AccountDeliveryResult } from '@betel/shared'
import { eq, or, sql } from 'drizzle-orm'
import { db } from '../../db/client.js'
import { users } from '../../db/schema.js'
import { logAudit } from '../../db/audit.js'
import { normalizeEmail, sendAccountLink, setPassword } from '../../services/account-links.js'
import { isEmailReady } from '../../services/email/index.js'
import type { SendResult } from '../../services/email/provider.js'
import { isUuid } from '../../services/errors.js'

const ROLES = ['admin', 'super-admin']
const NOT_READY = 'email is not set up'
const EXISTS = 'a user with this email already exists'

function superAdminOnly(req: any, reply: any, done: any) {
  if ((req.user as any)?.role !== 'super-admin') {
    reply.code(403).send({ error: 'Forbidden' })
    return
  }
  done()
}

const isDelivery = (value: unknown): value is AccountDelivery => value === 'email' || value === 'temp_password'
const tempPasswordValue = () => randomBytes(8).toString('hex')
const sendOutcome = (r: SendResult): AccountDeliveryResult => (r.ok ? { emailSent: true } : { emailSent: false, kind: r.kind })

function audit(req: FastifyRequest, action: string, target: { id: string; email: string }, detail: Record<string, unknown> = {}) {
  const actor = req.user as { sub: string; email: string }
  return logAudit({
    userId: actor.sub, userEmail: actor.email, action, entityType: 'user', entityId: target.id,
    detail: { targetEmail: target.email, ...detail },
  })
}

async function findTarget(id: string) {
  if (!isUuid(id)) return undefined
  const [target] = await db.select({
    id: users.id, email: users.email, role: users.role, invitePending: users.invitePending,
  }).from(users).where(eq(users.id, id))
  return target
}

export async function adminUsersRoutes(app: FastifyInstance) {
  const auth = [app.authenticate, superAdminOnly]

  app.get('/admin/users', { preHandler: auth }, async () => {
    const rows = await db.select({
      id: users.id, email: users.email, role: users.role, mustChangePassword: users.mustChangePassword,
      invitePending: users.invitePending, createdAt: users.createdAt,
    }).from(users)
    return { users: rows }
  })

  app.post<{ Body: { email?: unknown; role?: unknown; delivery?: unknown } }>(
    '/admin/users', { preHandler: auth }, async (req, reply) => {
      const { role = 'admin', delivery = 'temp_password' } = req.body ?? {}
      const email = typeof req.body?.email === 'string' ? normalizeEmail(req.body.email) : ''
      if (!isEmailAddress(email)) return reply.code(400).send({ error: 'a valid email is required' })
      if (typeof role !== 'string' || !ROLES.includes(role)) return reply.code(400).send({ error: 'role must be admin or super-admin' })
      if (!isDelivery(delivery)) return reply.code(400).send({ error: 'delivery must be email or temp_password' })
      if (delivery === 'email' && !(await isEmailReady())) return reply.code(409).send({ error: NOT_READY })
      const [existing] = await db.select({ id: users.id }).from(users).where(sql`lower(${users.email}) = ${email}`).limit(1)
      if (existing) return reply.code(409).send({ error: EXISTS })

      // An invited account gets a random password nobody knows, so it opens only through the link.
      const invited = delivery === 'email'
      const password = invited ? randomBytes(32).toString('base64url') : tempPasswordValue()
      const [user] = await db.insert(users).values({
        email, passwordHash: await bcrypt.hash(password, 12), role, mustChangePassword: !invited, invitePending: invited,
      }).onConflictDoNothing().returning({
        id: users.id, email: users.email, role: users.role, mustChangePassword: users.mustChangePassword, invitePending: users.invitePending,
      })
      if (!user) return reply.code(409).send({ error: EXISTS })
      await audit(req, 'user.create', user, { role, delivery })

      const result: AccountDeliveryResult = invited
        ? sendOutcome(await sendAccountLink(user, 'invite', { replace: true }))
        : { tempPassword: password }
      return reply.code(201).send({ ...user, ...result })
    }
  )

  // A fresh invitation; the earlier link stops working.
  app.post<{ Params: { id: string } }>('/admin/users/:id/invite', { preHandler: auth }, async (req, reply) => {
    const target = await findTarget(req.params.id)
    if (!target) return reply.code(404).send({ error: 'User not found' })
    if (!target.invitePending) return reply.code(409).send({ error: 'this user has already chosen a password' })
    if (!(await isEmailReady())) return reply.code(409).send({ error: NOT_READY })
    await audit(req, 'user.invite', target)
    return sendOutcome(await sendAccountLink(target, 'invite', { replace: true }))
  })

  app.post<{ Params: { id: string }; Body: { delivery?: unknown } | undefined }>(
    '/admin/users/:id/reset-password', { preHandler: auth }, async (req, reply) => {
      const { delivery = 'temp_password' } = req.body ?? {}
      if (!isDelivery(delivery)) return reply.code(400).send({ error: 'delivery must be email or temp_password' })
      const target = await findTarget(req.params.id)
      if (!target) return reply.code(404).send({ error: 'User not found' })
      // A pending invitation of any role may need a temporary password when email fails (BR-074).
      if (target.role !== 'admin' && !(target.invitePending && delivery === 'temp_password')) {
        return reply.code(400).send({ error: 'Can only reset password for admin users' })
      }

      if (delivery === 'email') {
        if (target.invitePending) return reply.code(409).send({ error: 'this user has a pending invitation' })
        if (!(await isEmailReady())) return reply.code(409).send({ error: NOT_READY })
        await audit(req, 'user.password-reset-email', target)
        return sendOutcome(await sendAccountLink(target, 'reset', { replace: true }))
      }

      const tempPassword = tempPasswordValue()
      // The old password is gone, so are the sessions opened with it and any earlier link.
      // Checked again when it is written: a super-admin may have accepted the invitation meanwhile.
      const allowed = or(eq(users.role, 'admin'), eq(users.invitePending, true))
      if (!(await setPassword(target.id, tempPassword, { mustChange: true, onlyIf: allowed }))) {
        return reply.code(409).send({ error: 'this user has already chosen a password' })
      }
      await audit(req, 'reset_password', target)
      return { tempPassword }
    }
  )

  app.delete<{ Params: { id: string } }>(
    '/admin/users/:id', { preHandler: auth }, async (req, reply) => {
      await db.delete(users).where(eq(users.id, req.params.id))
      return reply.code(204).send()
    }
  )
}
