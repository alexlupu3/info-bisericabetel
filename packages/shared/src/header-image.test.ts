import { test } from 'node:test'
import assert from 'node:assert/strict'
import { headerImageAttrs, headerImageSrcSet, type SiteHeaderImage } from './header-image.js'

const image = (...widths: number[]): SiteHeaderImage => {
  const variants = widths.map((width, i) => ({ url: i === widths.length - 1 ? '/uploads/a.webp' : `/uploads/a-w${width}.webp`, width }))
  const width = widths[widths.length - 1]
  return { url: '/uploads/a.webp', width, height: width / 2, variants }
}

test('srcset lists every size with its width', () => {
  assert.equal(headerImageSrcSet(image(640, 960, 1200)), '/uploads/a-w640.webp 640w, /uploads/a-w960.webp 960w, /uploads/a.webp 1200w')
})

test('the src fallback is a middle size, or the largest of a small photo', () => {
  assert.equal(headerImageAttrs(image(640, 960, 1440, 1920, 2400)).src, '/uploads/a-w1440.webp')
  assert.equal(headerImageAttrs(image(640, 960, 1200)).src, '/uploads/a.webp')
  assert.equal(headerImageAttrs(image(640, 960, 1200)).height, 600)
})
