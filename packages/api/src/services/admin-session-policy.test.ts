import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  decideRefresh, generateRefreshToken, hashRefreshToken, nextExpiry,
  ROTATION_GRACE_MS, SESSION_IDLE_MS, SESSION_MAX_AGE_MS,
} from './admin-session-policy.js'

const DAY = 24 * 60 * 60 * 1000
const at = (ms: number) => new Date(Date.UTC(2026, 0, 1) + ms)

test('refresh tokens are random and hashed deterministically', () => {
  const a = generateRefreshToken(), b = generateRefreshToken()
  assert.notEqual(a, b)
  assert.ok(a.length >= 43)
  assert.equal(hashRefreshToken(a), hashRefreshToken(a))
  assert.notEqual(hashRefreshToken(a), a)
  assert.match(hashRefreshToken(a), /^[0-9a-f]{64}$/)
})

test('expiry slides with use but never passes the absolute maximum', () => {
  const created = at(0)
  assert.equal(nextExpiry(created, at(0)).getTime(), at(SESSION_IDLE_MS).getTime())
  assert.equal(nextExpiry(created, at(10 * DAY)).getTime(), at(10 * DAY + SESSION_IDLE_MS).getTime())
  assert.equal(nextExpiry(created, at(80 * DAY)).getTime(), at(SESSION_MAX_AGE_MS).getTime())
})

test('the current token rotates while the session is alive', () => {
  assert.equal(decideRefresh({ expiresAt: at(DAY), rotatedAt: null }, 'current', at(0)), 'rotate')
})

test('an expired session refuses even the current token', () => {
  assert.equal(decideRefresh({ expiresAt: at(DAY), rotatedAt: null }, 'current', at(DAY)), 'expired')
})

test('the replaced token is accepted only inside the grace window', () => {
  const session = { expiresAt: at(DAY), rotatedAt: at(0) }
  assert.equal(decideRefresh(session, 'previous', at(ROTATION_GRACE_MS)), 'grace')
  assert.equal(decideRefresh(session, 'previous', at(ROTATION_GRACE_MS + 1)), 'reuse')
  assert.equal(decideRefresh({ expiresAt: at(DAY), rotatedAt: null }, 'previous', at(0)), 'reuse')
})

test('a token replaced by any earlier rotation is reuse, even inside the grace window', () => {
  assert.equal(decideRefresh({ expiresAt: at(DAY), rotatedAt: at(0) }, 'consumed', at(1)), 'reuse')
})
