import { test } from 'node:test'
import assert from 'node:assert/strict'
import { passwordProblem } from './password.js'

test('a password needs 8 characters', () => {
  assert.equal(passwordProblem('1234567'), 'too_short')
  assert.equal(passwordProblem('12345678'), null)
  assert.equal(passwordProblem(undefined), 'too_short')
})

test('the upper limit counts bytes, not characters', () => {
  assert.equal(passwordProblem('a'.repeat(72)), null)
  assert.equal(passwordProblem('a'.repeat(73)), 'too_long')
  assert.equal(passwordProblem('ș'.repeat(36)), null)
  assert.equal(passwordProblem('ș'.repeat(36) + 'a'), 'too_long')
})
