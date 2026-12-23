import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { parseSecretKey, seal, unseal } from './secret-box.js'

const key = randomBytes(32)

test('round trip, with a different result each time', () => {
  const a = seal('cheie-ș', key)
  assert.equal(unseal(a, key), 'cheie-ș')
  assert.notEqual(a, seal('cheie-ș', key))
  assert.ok(!a.includes('cheie'))
})

test('another key or an altered value gives null', () => {
  const sealed = seal('secret', key)
  assert.equal(unseal(sealed, randomBytes(32)), null)
  const parts = sealed.split('.')
  for (const i of [1, 2, 3]) {
    const bytes = Buffer.from(parts[i], 'base64url'); bytes[0] ^= 1
    assert.equal(unseal(parts.map((p, j) => (j === i ? bytes.toString('base64url') : p)).join('.'), key), null)
  }
  for (const bad of ['', 'v1', 'v2' + sealed.slice(2), 'v1.a.b.c']) assert.equal(unseal(bad, key), null)
})

test('a key must be 32 bytes in base64', () => {
  assert.deepEqual(parseSecretKey(key.toString('base64')), key)
  for (const bad of ['short', randomBytes(16).toString('base64'), key.toString('hex')]) assert.throws(() => parseSecretKey(bad))
})
