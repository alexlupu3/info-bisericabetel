import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { after, before, describe, it } from 'node:test'
import { brotliCompressSync, brotliDecompressSync, gunzipSync, gzipSync } from 'node:zlib'
import cors from '@fastify/cors'
import fastifyStatic from '@fastify/static'
import Fastify, { type FastifyInstance } from 'fastify'
import { acceptsGzip, registerCompression, varyOnEncoding } from './compression.js'
import { etagMatches } from './seo/cache.js'
import { staticCacheControl } from './static-cache.js'

const LONG = 'Biserica Betel — evenimente și informații. '.repeat(100)
const JS = `console.log(${JSON.stringify(LONG)})`
const gz = { 'accept-encoding': 'gzip' }

describe('compression', () => {
  let app: FastifyInstance
  let dir: string

  before(async () => {
    dir = mkdtempSync(path.join(tmpdir(), 'betel-static-'))
    mkdirSync(path.join(dir, 'assets'))
    for (const name of ['assets/index-abc.js', 'sw.js']) {
      writeFileSync(path.join(dir, name), JS)
      writeFileSync(path.join(dir, `${name}.br`), brotliCompressSync(JS))
      writeFileSync(path.join(dir, `${name}.gz`), gzipSync(JS))
    }
    writeFileSync(path.join(dir, 'small.js'), 'let a = 1')

    app = Fastify()
    registerCompression(app)
    await app.register(cors, { origin: true })
    await app.register(fastifyStatic, {
      root: dir, wildcard: false, index: false, preCompressed: true, cacheControl: false,
      setHeaders: (res, file) => { res.setHeader('Cache-Control', staticCacheControl(dir, file)) },
    })
    app.get('/page', (req, reply) => {
      reply.type('text/html; charset=utf-8').header('ETag', '"v1"')
      if (etagMatches(req.headers['if-none-match'], '"v1"')) return reply.code(304).send()
      return reply.send(LONG)
    })
    app.get('/json', async () => ({ text: LONG }))
    app.get('/short', async () => ({ ok: true }))
    await app.register(async api => {
      api.get('/auth/me', async () => ({ text: LONG }))
      api.get('/setup', async () => ({ text: LONG }))
    }, { prefix: '/api' })
    app.get('/image', (_req, reply) => reply.type('image/jpeg').send(Buffer.alloc(5000)))
    app.get('/stream', (_req, reply) => {
      reply.hijack()
      reply.raw.writeHead(200, { 'Content-Type': 'text/event-stream' })
      reply.raw.end(`data: ${LONG}\n\n`)
    })
    await app.ready()
  })
  after(async () => {
    await app.close()
    rmSync(dir, { recursive: true })
  })

  it('gzips pages and JSON when the client allows it', async () => {
    const page = await app.inject({ url: '/page', headers: gz })
    assert.equal(page.headers['content-encoding'], 'gzip')
    assert.equal(Number(page.headers['content-length']), page.rawPayload.length)
    assert.equal(gunzipSync(page.rawPayload).toString(), LONG)
    const json = await app.inject({ url: '/json', headers: gz })
    assert.deepEqual(JSON.parse(gunzipSync(json.rawPayload).toString()), { text: LONG })
  })

  it('sends plain text to a client without gzip, and still varies on the encoding', async () => {
    for (const headers of [{}, { 'accept-encoding': 'gzip;q=0' }]) {
      const res = await app.inject({ url: '/page', headers })
      assert.equal(res.headers['content-encoding'], undefined)
      assert.equal(res.headers.etag, '"v1"')
      assert.match(String(res.headers.vary), /Accept-Encoding/)
      assert.equal(res.body, LONG)
    }
  })

  it('answers 304 to the ETag of the compressed copy', async () => {
    const first = await app.inject({ url: '/page', headers: gz })
    assert.equal(first.headers.etag, 'W/"v1"')
    const again = await app.inject({ url: '/page', headers: { ...gz, 'if-none-match': String(first.headers.etag) } })
    assert.equal(again.statusCode, 304)
    assert.equal(again.body, '')
    assert.match(String(again.headers.vary), /Accept-Encoding/)
  })

  it('leaves short bodies, images, sign-in responses and hijacked streams alone', async () => {
    for (const url of ['/short', '/image', '/api/auth/me', '/api/setup?x=1', '/api/%61uth/me', '/api/%73etup', '/stream']) {
      const res = await app.inject({ url, headers: gz })
      assert.equal(res.statusCode, 200)
      assert.equal(res.headers['content-encoding'], undefined, url)
    }
  })

  it('serves the prebuilt copies of static files with the caching of the original', async () => {
    const br = await app.inject({ url: '/assets/index-abc.js', headers: { 'accept-encoding': 'gzip, br' } })
    assert.equal(br.headers['content-encoding'], 'br')
    assert.equal(brotliDecompressSync(br.rawPayload).toString(), JS)
    assert.match(String(br.headers['content-type']), /javascript/)
    assert.equal(br.headers['cache-control'], 'public, max-age=31536000, immutable')
    assert.match(String(br.headers.vary), /Accept-Encoding/)

    const zipped = await app.inject({ url: '/assets/index-abc.js', headers: gz })
    assert.equal(zipped.headers['content-encoding'], 'gzip')
    assert.equal(gunzipSync(zipped.rawPayload).toString(), JS)

    const sw = await app.inject({ url: '/sw.js', headers: { 'accept-encoding': 'br' } })
    assert.equal(sw.headers['content-encoding'], 'br')
    assert.equal(sw.headers['cache-control'], 'no-cache')
    const same = await app.inject({ url: '/sw.js', headers: { 'accept-encoding': 'br', 'if-none-match': String(sw.headers.etag) } })
    assert.equal(same.statusCode, 304)
  })

  it('serves a static file without copies, or to a client without compression, as it is', async () => {
    const small = await app.inject({ url: '/small.js', headers: { 'accept-encoding': 'br' } })
    assert.equal(small.body, 'let a = 1')
    assert.equal(small.headers['content-encoding'], undefined)
    const plain = await app.inject({ url: '/assets/index-abc.js' })
    assert.equal(plain.body, JS)
  })

  it('judges a file by its path inside the static root, not by the folders above it', () => {
    const root = path.join('/srv', 'assets', 'workbox-repo', 'public')
    const rule = (file: string) => staticCacheControl(root, path.join(root, file))
    for (const file of ['index.html', 'sw.js', 'sw.js.br', 'registerSW.js', 'manifest.webmanifest', 'workbox-1a2b.js']) {
      assert.equal(rule(file), 'no-cache', file)
    }
    assert.equal(rule('assets/index-abc.js.gz'), 'public, max-age=31536000, immutable')
    assert.equal(rule('fonts/a.woff2'), 'public, max-age=86400')
  })

  it('reads Accept-Encoding and extends Vary', () => {
    assert.equal(acceptsGzip('br, gzip;q=0.8'), true)
    assert.equal(acceptsGzip('*'), true)
    assert.equal(acceptsGzip('*, gzip;q=0'), false)
    assert.equal(acceptsGzip(undefined), false)
    assert.equal(varyOnEncoding('Origin'), 'Origin, Accept-Encoding')
    assert.equal(varyOnEncoding('accept-encoding'), 'accept-encoding')
  })
})
