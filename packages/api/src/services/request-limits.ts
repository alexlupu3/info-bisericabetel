// Whose request it is, and how a refused one is answered (FR-149).

import rateLimit from '@fastify/rate-limit'
import type { FastifyInstance, FastifyReply } from 'fastify'

/**
 * How many proxies in front of the app add the visitor's address to X-Forwarded-For. Fastify counts
 * them from the right, so an address the client sends itself is ignored. Too high a number would
 * let clients choose their own address; too low makes all visitors count as one.
 */
export function trustProxyHops(env: NodeJS.ProcessEnv = process.env): number {
  const value = env.TRUST_PROXY_HOPS?.trim()
  if (!value) return env.NODE_ENV === 'production' ? 1 : 0
  if (!/^\d$/.test(value)) throw new Error('TRUST_PROXY_HOPS must be a whole number from 0 to 9')
  return Number(value)
}

const tooManyRequests = (retryAfterSeconds: number) => ({
  error: `Too many requests, retry in ${retryAfterSeconds} seconds`,
  retryAfterSeconds,
})

export function sendTooManyRequests(reply: FastifyReply, retryAfterSeconds: number) {
  return reply.code(429).header('Retry-After', retryAfterSeconds).send(tooManyRequests(retryAfterSeconds))
}

/** Per-visitor limits, set per route through `config.rateLimit`. */
export async function registerRequestLimits(app: FastifyInstance): Promise<void> {
  await app.register(rateLimit, {
    global: false,
    // The plugin throws this object; Fastify takes the status from it. Not enumerable: not in the body.
    errorResponseBuilder: (_req, context) => Object.defineProperty(
      tooManyRequests(Math.ceil(context.ttl / 1000)), 'statusCode', { value: context.statusCode },
    ),
  })
}
