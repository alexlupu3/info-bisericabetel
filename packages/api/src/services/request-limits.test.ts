import { test } from 'node:test'
import assert from 'node:assert/strict'
import Fastify from 'fastify'
import { registerRequestLimits, trustProxyHops } from './request-limits.js'

test('TRUST_PROXY_HOPS: one proxy in production, none elsewhere, and only a whole number', () => {
  assert.equal(trustProxyHops({ NODE_ENV: 'production' }), 1)
  assert.equal(trustProxyHops({}), 0)
  assert.equal(trustProxyHops({ NODE_ENV: 'production', TRUST_PROXY_HOPS: '' }), 1)
  assert.equal(trustProxyHops({ NODE_ENV: 'production', TRUST_PROXY_HOPS: '0' }), 0)
  assert.equal(trustProxyHops({ TRUST_PROXY_HOPS: '2' }), 2)
  for (const bad of ['true', '-1', '1.5', '10.0.0.1']) assert.throws(() => trustProxyHops({ TRUST_PROXY_HOPS: bad }))
})

async function server(hops: number) {
  const app = Fastify({ trustProxy: hops })
  await registerRequestLimits(app)
  app.get('/', { config: { rateLimit: { max: 1, timeWindow: '1 minute' } } }, async req => ({ ip: req.ip }))
  const get = (forwarded?: string) => app.inject({
    url: '/', remoteAddress: '10.0.0.2', headers: forwarded === undefined ? {} : { 'x-forwarded-for': forwarded },
  })
  return { app, get }
}

test('behind one proxy, visitors are counted apart and a forged address changes nothing', async () => {
  const { app, get } = await server(1)
  assert.equal((await get('203.0.113.1')).json().ip, '203.0.113.1')
  assert.equal((await get('203.0.113.2')).statusCode, 200)
  assert.equal((await get('198.51.100.9, 203.0.113.1')).statusCode, 429)
  await app.close()
})

test('without a proxy the header is ignored', async () => {
  const { app, get } = await server(0)
  assert.equal((await get('203.0.113.1')).json().ip, '10.0.0.2')
  assert.equal((await get('203.0.113.2')).statusCode, 429)
  await app.close()
})

test('a refused request says how long to wait', async () => {
  const { app, get } = await server(0)
  await get()
  const res = await get()
  assert.equal(res.statusCode, 429)
  assert.deepEqual(Object.keys(res.json()).sort(), ['error', 'retryAfterSeconds'])
  assert.equal(res.json().retryAfterSeconds, 60)
  assert.equal(res.headers['retry-after'], '60')
  await app.close()
})
