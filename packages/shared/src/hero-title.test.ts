import { test } from 'node:test'
import assert from 'node:assert/strict'
import { heroTitle } from './hero-title.js'

test('heroTitle names the site, or the church without one', () => {
  assert.deepEqual([heroTitle(null).bold, heroTitle(null).light], ['BISERICA', 'BETEL'])
  assert.deepEqual([heroTitle('Mănăștur').bold, heroTitle('Mănăștur').light], ['BETEL', 'MĂNĂȘTUR'])
})

test('heroTitle grows with the name, by letter width', () => {
  assert.ok(heroTitle('Cluj-Napoca Mănăștur Nord').ems > heroTitle('Mănăștur').ems)
  assert.ok(heroTitle('WWWW').ems > heroTitle('IIII').ems)
})

test('heroTitle ignores diacritics and allows a full em for unknown letters', () => {
  assert.equal(heroTitle('Mănăștur').ems, heroTitle('Manastur').ems)
  assert.ok(heroTitle('Київ').ems >= 3.36 + 4)
})
