import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPendingEdits } from './pending-edits.js'

test('a hand edit made while a job is pending protects only its own locale and fields', () => {
  const edits = createPendingEdits()
  const job = edits.begin('series-1')
  const other = edits.begin('series-2')
  edits.mark('series-1', 'en', ['name'])
  assert.equal(job.isEdited('en', 'name'), true)
  assert.equal(job.isEdited('en', 'description'), false)
  assert.equal(job.isEdited('de', 'name'), false)
  assert.equal(other.isEdited('en', 'name'), false)
  job.end()
  other.end()
  assert.equal(edits.size(), 0)
})

test('a job queued after the hand edit may overwrite it; the older pending job may not', () => {
  const edits = createPendingEdits()
  const before = edits.begin('s')
  edits.mark('s', 'en', ['name'])
  const after = edits.begin('s')
  assert.equal(before.isEdited('en', 'name'), true)
  assert.equal(after.isEdited('en', 'name'), false)
  before.end()
  edits.mark('s', 'en', ['name'])
  assert.equal(after.isEdited('en', 'name'), true)
  after.end()
  assert.equal(edits.size(), 0)
})
