import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createKeyedQueue } from './keyed-queue.js'

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

test('jobs of one key run in queue order, so the last queued job writes last (A → B → A)', async () => {
  const queue = createKeyedQueue()
  const writes: string[] = []
  let stored = ''
  // A translation job per save: the first one is the slowest, the last one the fastest.
  const job = (label: string, source: string, ms: number) => async () => {
    await sleep(ms)
    stored = `translation of ${source}`
    writes.push(label)
  }
  await Promise.all([
    queue.run('series-1', job('save 1 (A)', 'A', 30)),
    queue.run('series-1', job('save 2 (B)', 'B', 10)),
    queue.run('series-1', job('save 3 (A)', 'A', 1)),
  ])
  assert.deepEqual(writes, ['save 1 (A)', 'save 2 (B)', 'save 3 (A)'])
  assert.equal(stored, 'translation of A')
  assert.equal(queue.size(), 0)
})

test('a failing job does not block the next one; other keys run independently', async () => {
  const queue = createKeyedQueue()
  const order: string[] = []
  const slow = queue.run('a', async () => { await sleep(20); order.push('a1'); throw new Error('boom') })
  const other = queue.run('b', async () => { order.push('b1') })
  const after = queue.run('a', async () => { order.push('a2') })
  await Promise.all([slow, other, after])
  assert.deepEqual(order, ['b1', 'a1', 'a2'])
})
