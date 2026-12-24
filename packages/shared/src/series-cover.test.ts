import { test } from 'node:test'
import assert from 'node:assert/strict'
import { seriesCoverBox } from './series-cover.js'

test('a cover keeps its own proportions, capped by its natural width and the height limit', () => {
  assert.deepEqual(seriesCoverBox(1980, 300), {
    aspectRatio: '1980 / 300', width: 'min(100%, 1980px, calc(max(70svh, 20rem) * 6.6))',
  })
  assert.equal(seriesCoverBox(800, 800)!.width, 'min(100%, 800px, calc(max(70svh, 20rem) * 1))')
  assert.equal(seriesCoverBox(1080, 1350)!.width, 'min(100%, 1080px, calc(max(70svh, 20rem) * 0.8))')
})

test('an unknown size gives no box', () => {
  assert.equal(seriesCoverBox(null, null), null)
  assert.equal(seriesCoverBox(undefined, 100), null)
  assert.equal(seriesCoverBox(0, 100), null)
})
