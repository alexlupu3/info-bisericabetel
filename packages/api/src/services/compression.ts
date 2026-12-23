import { promisify } from 'node:util'
import { gzip } from 'node:zlib'
import type { FastifyInstance } from 'fastify'

// Compressed responses (ADR-013). The built app's files are compressed once, at build time
// (packages/app/scripts/precompress.mjs), and served by @fastify/static. This covers what the
// API makes itself: rendered pages, JSON, feeds, exports.

const gzipAsync = promisify(gzip)

const TEXT_TYPE = /^(text\/(?!event-stream)|application\/(json|javascript|xml|manifest\+json|[\w.-]+\+(json|xml))|image\/svg\+xml)/i
const MIN_BYTES = 1024
/**
 * Routes whose bodies hold secrets, sent as they are: compression can leak them through their size
 * (BREACH). Matched on the route's path, not the request's, which can be spelled `/api/%73etup`.
 */
const NEVER = /^\/api\/(auth|setup)(\/|$)/

/** True when an Accept-Encoding header allows gzip (`gzip;q=0` forbids it). */
export function acceptsGzip(header: string | undefined): boolean {
  const quality = new Map<string, number>()
  for (const part of (header ?? '').split(',')) {
    const [name, ...params] = part.trim().toLowerCase().split(/\s*;\s*/)
    const q = params.find(p => p.startsWith('q='))
    quality.set(name, q ? Number(q.slice(2)) : 1)
  }
  return (quality.get('gzip') ?? quality.get('*') ?? 0) > 0
}

/** Adds Accept-Encoding to a Vary header, keeping what is there (CORS adds Origin). */
export function varyOnEncoding(current: string | string[] | number | undefined): string {
  const names = String(current ?? '').split(',').map(n => n.trim()).filter(Boolean)
  if (names.includes('*') || names.some(n => n.toLowerCase() === 'accept-encoding')) return names.join(', ')
  return [...names, 'Accept-Encoding'].join(', ')
}

/** Call on the root instance, before the routes are registered. Hijacked replies (`/mcp`) never reach it. */
export function registerCompression(app: FastifyInstance): void {
  app.addHook('onSend', async (req, reply, payload) => {
    const isText = TEXT_TYPE.test(String(reply.getHeader('content-type') ?? ''))
    if (!isText && reply.statusCode !== 304) return payload
    // Also on files served from disk and on 304s: a cache must keep one copy per encoding.
    reply.header('Vary', varyOnEncoding(reply.getHeader('vary')))

    if (typeof payload !== 'string' && !Buffer.isBuffer(payload)) return payload
    if (Buffer.byteLength(payload) < MIN_BYTES || reply.hasHeader('content-encoding')) return payload
    if (NEVER.test(req.routeOptions.url ?? '') || !acceptsGzip(req.headers['accept-encoding'])) return payload

    const body = await gzipAsync(payload)
    reply.header('Content-Encoding', 'gzip').removeHeader('content-length')
    // A strong ETag promises identical bytes; the gzip copy gets the weak form. etagMatches()
    // compares weakly, so If-None-Match still answers 304.
    const etag = reply.getHeader('etag')
    if (typeof etag === 'string' && !etag.startsWith('W/')) reply.header('ETag', `W/${etag}`)
    return body
  })
}
