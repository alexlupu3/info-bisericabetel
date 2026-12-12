import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  SERIES_ERRORS, isSeriesSlug, slugifySeries, stripSeriesPrefix, validateItemSeriesIds,
  validateSeriesFields, validateSeriesSlug,
} from './series.js'

test('validateSeriesSlug accepts valid slugs', () => {
  for (const slug of ['ab', 'girls-gathering', 'mom-to-mom', 'el-betel', 'a1', 'x'.repeat(60)]) {
    assert.equal(validateSeriesSlug(slug), null, slug)
    assert.equal(isSeriesSlug(slug), true)
  }
})

test('validateSeriesSlug reports the pattern error before the length error', () => {
  assert.equal(validateSeriesSlug(''), SERIES_ERRORS.slugPattern)
  assert.equal(validateSeriesSlug('A'), SERIES_ERRORS.slugPattern)
  assert.equal(validateSeriesSlug('girls--gathering'), SERIES_ERRORS.slugPattern)
  assert.equal(validateSeriesSlug('-girls'), SERIES_ERRORS.slugPattern)
  assert.equal(validateSeriesSlug('girls-'), SERIES_ERRORS.slugPattern)
  assert.equal(validateSeriesSlug('fiicele_sarei'), SERIES_ERRORS.slugPattern)
  assert.equal(validateSeriesSlug('ă'), SERIES_ERRORS.slugPattern)
  assert.equal(validateSeriesSlug('a'), SERIES_ERRORS.slugLength)
  assert.equal(validateSeriesSlug('x'.repeat(61)), SERIES_ERRORS.slugLength)
  assert.equal(isSeriesSlug(42), false)
})

test('slugifySeries strips diacritics and collapses separators', () => {
  assert.equal(slugifySeries('Girls Gathering'), 'girls-gathering')
  assert.equal(slugifySeries('Fiicele Sarei'), 'fiicele-sarei')
  assert.equal(slugifySeries('  Mănăștur & Țară — Însemnări  '), 'manastur-tara-insemnari')
  assert.equal(slugifySeries('Şcoala (cu sedilă)'), 'scoala-cu-sedila')
  assert.equal(slugifySeries('El-Betel'), 'el-betel')
  assert.equal(slugifySeries('!!!'), '')
  const long = slugifySeries('a'.repeat(59) + ' bc')
  assert.ok(long.length <= 60)
  assert.ok(!long.endsWith('-'))
})

test('validateSeriesFields checks name, description, link and CTA', () => {
  assert.equal(validateSeriesFields({ name: 'Mom to Mom' }), null)
  assert.equal(validateSeriesFields({ name: '   ' }), SERIES_ERRORS.nameRequired)
  assert.equal(validateSeriesFields({ name: 'x'.repeat(61) }), SERIES_ERRORS.nameLength)
  assert.equal(validateSeriesFields({ name: 'A', description: 'x'.repeat(5001) }), SERIES_ERRORS.descriptionLength)
  assert.equal(validateSeriesFields({ name: 'A', link: 'javascript:alert(1)' }), SERIES_ERRORS.linkInvalid)
  assert.equal(validateSeriesFields({ name: 'A', link: 'not a url' }), SERIES_ERRORS.linkInvalid)
  assert.equal(validateSeriesFields({ name: 'A', link: 'https://chat.whatsapp.com/x', ctaText: 'Intră' }), null)
  assert.equal(validateSeriesFields({ name: 'A', link: 'https://x.ro', ctaText: 'x'.repeat(41) }), SERIES_ERRORS.ctaLength)
  assert.equal(validateSeriesFields({ name: 'A', ctaText: 'Intră' }), SERIES_ERRORS.ctaRequiresLink)
})

test('validateItemSeriesIds caps at two distinct series', () => {
  assert.equal(validateItemSeriesIds([]), null)
  assert.equal(validateItemSeriesIds(['a', 'b']), null)
  assert.equal(validateItemSeriesIds(['a', 'a', 'b']), null)
  assert.equal(validateItemSeriesIds(['a', 'b', 'c']), SERIES_ERRORS.tooManyPerItem)
  assert.notEqual(validateItemSeriesIds('a'), null)
})

test('stripSeriesPrefix removes a matching series prefix and separator', () => {
  const t = 'Fiicele Sarei: O femeie după inima Lui'
  assert.equal(stripSeriesPrefix(t, ['Fiicele Sarei']), 'O femeie după inima Lui')
  assert.equal(stripSeriesPrefix('Girls Gathering – Worship night', ['Girls Gathering']), 'Worship night')
  assert.equal(stripSeriesPrefix('Girls Gathering — Worship night', ['Girls Gathering']), 'Worship night')
  assert.equal(stripSeriesPrefix('Girls Gathering | Worship night', ['Girls Gathering']), 'Worship night')
  assert.equal(stripSeriesPrefix('girls gathering:Worship', ['Girls Gathering']), 'Worship')
})

test('stripSeriesPrefix is diacritic-insensitive', () => {
  assert.equal(stripSeriesPrefix('Mănăștur Tineri: Seară', ['Manastur tineri']), 'Seară')
  assert.equal(stripSeriesPrefix('Manastur Tineri: Seară', ['Mănăștur Tineri']), 'Seară')
})

test('stripSeriesPrefix keeps the title when no rule applies', () => {
  assert.equal(stripSeriesPrefix('Fiicele Sarei: O femeie', []), 'Fiicele Sarei: O femeie')
  assert.equal(stripSeriesPrefix('Fiicele Sarei O femeie', ['Fiicele Sarei']), 'Fiicele Sarei O femeie')
  assert.equal(stripSeriesPrefix('Fiicele Sareiana: x', ['Fiicele Sarei']), 'Fiicele Sareiana: x')
  assert.equal(stripSeriesPrefix('Fiicele Sarei - x', ['Fiicele Sarei']), 'Fiicele Sarei - x')
  assert.equal(stripSeriesPrefix('Fiicele Sarei:   ', ['Fiicele Sarei']), 'Fiicele Sarei:   ')
  assert.equal(stripSeriesPrefix('Mom to Mom: Brunch', ['Fiicele Sarei', 'Mom to Mom']), 'Brunch')
})

test('stripSeriesPrefix continues past combining marks in a decomposed title', () => {
  assert.equal(stripSeriesPrefix('Café: Evening', ['Café']), 'Evening')
  assert.equal(stripSeriesPrefix('Café Evening', ['Café']), 'Café Evening')
})

test('validateItemSeriesIds counts two spellings of one UUID once', () => {
  const id = 'a3bb189e-8bf9-3888-9912-ace4e6543002'
  assert.equal(validateItemSeriesIds([id, id.toUpperCase(), 'b3bb189e-8bf9-3888-9912-ace4e6543002']), null)
})
