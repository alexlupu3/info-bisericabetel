import { test } from 'node:test'
import assert from 'node:assert/strict'
import { AttemptLimiter } from './attempt-limiter.js'

function setup(maxEntries?: number) {
  const clock = { now: 0 }
  return { clock, limiter: new AttemptLimiter({ max: 2, windowMs: 60_000, maxEntries, now: () => clock.now }) }
}

test('blocks after the limit until the window ends', () => {
  const { clock, limiter } = setup()
  assert.equal(limiter.take('a'), 0)
  clock.now = 10_000
  assert.equal(limiter.take('a'), 0)
  assert.equal(limiter.take('a'), 50)
  clock.now = 59_999
  assert.equal(limiter.take('a'), 1)
  clock.now = 60_000
  assert.equal(limiter.take('a'), 0)
})

test('keys are counted apart, and clear() starts over', () => {
  const { limiter } = setup()
  limiter.take('a'); limiter.take('a')
  assert.equal(limiter.take('b'), 0)
  limiter.clear('a')
  assert.equal(limiter.take('a'), 0)
})

test('drops the oldest key when full', () => {
  const { limiter } = setup(2)
  limiter.take('a'); limiter.take('a')
  limiter.take('b'); limiter.take('b')
  limiter.take('c')
  assert.ok(limiter.take('b') > 0)
  assert.equal(limiter.take('a'), 0)
})
