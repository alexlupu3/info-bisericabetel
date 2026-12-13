import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import {
  ACCENT_INK_CONTRAST, ACCENT_RING_CONTRAST, THEME_SURFACES,
  accentShadeStyle, accentShadeVars, accentShades, contrastRatio, parseHex,
} from './accent.js'

const SEED_ACCENTS = ['#17d3c3', '#ff6200', '#a0384b', '#ffd000']

const worst = (color: string, theme: 'light' | 'dark') =>
  Math.min(...THEME_SURFACES[theme].map(s => contrastRatio(color, s)))

test('contrastRatio matches known WCAG values', () => {
  assert.equal(Math.round(contrastRatio('#000000', '#ffffff') * 100) / 100, 21)
  assert.equal(contrastRatio('#777', '#777'), 1)
  assert.ok(Number.isNaN(contrastRatio('red', '#fff')))
})

test('parseHex accepts #rgb and #rrggbb only', () => {
  assert.deepEqual(parseHex('#FFF'), [255, 255, 255])
  assert.deepEqual(parseHex(' #a0384b '), [160, 56, 75])
  assert.equal(parseHex('currentColor'), null)
  assert.equal(parseHex('#ffff'), null)
  assert.equal(parseHex('rgb(0,0,0)'), null)
})

test('seed accents get ink ≥ 4.5:1 and ring ≥ 3:1 on every surface of both themes', () => {
  for (const accent of SEED_ACCENTS) {
    const s = accentShades(accent)!
    assert.ok(worst(s.inkLight, 'light') >= ACCENT_INK_CONTRAST, `${accent} inkLight ${s.inkLight}`)
    assert.ok(worst(s.inkDark, 'dark') >= ACCENT_INK_CONTRAST, `${accent} inkDark ${s.inkDark}`)
    assert.ok(worst(s.ringLight, 'light') >= ACCENT_RING_CONTRAST, `${accent} ringLight ${s.ringLight}`)
    assert.ok(worst(s.ringDark, 'dark') >= ACCENT_RING_CONTRAST, `${accent} ringDark ${s.ringDark}`)
  }
})

test('an accent that already passes is returned unchanged', () => {
  const vest = accentShades('#a0384b')!   // dark red: fine on light surfaces
  assert.equal(vest.inkLight, '#a0384b')
  assert.equal(vest.ringLight, '#a0384b')
  assert.notEqual(vest.inkDark, '#a0384b')
  const est = accentShades('#ffd000')!    // yellow: fine on dark surfaces
  assert.equal(est.inkDark, '#ffd000')
  assert.notEqual(est.inkLight, '#ffd000')
})

test('the shade keeps the hue direction: darker in light mode, lighter in dark mode', () => {
  const s = accentShades('#ffd000')!
  const sum = (h: string) => parseHex(h)!.reduce((a, b) => a + b, 0)
  assert.ok(sum(s.inkLight) < sum('#ffd000'))
  assert.ok(sum(accentShades('#a0384b')!.inkDark) > sum('#a0384b'))
})

test('non-hex accents give no shades: every variable is initial, so CSS falls back to --text', () => {
  assert.equal(accentShades('currentColor'), null)
  assert.deepEqual(Object.values(accentShadeVars('currentColor')), ['initial', 'initial', 'initial', 'initial'])
  assert.deepEqual(Object.keys(accentShadeVars('#ff6200')).sort(), [
    '--accent-ink-dark', '--accent-ink-light', '--accent-ring-dark', '--accent-ring-light',
  ])
})

test('accentShadeStyle serialises the variables for a style attribute', () => {
  assert.equal(accentShadeStyle('#a0384b'),
    '--accent-ink-light:#a0384b;--accent-ink-dark:#ca909a;--accent-ring-light:#a0384b;--accent-ring-dark:#b86a78')
  assert.equal(accentShadeStyle('nope'),
    '--accent-ink-light:initial;--accent-ink-dark:initial;--accent-ring-light:initial;--accent-ring-dark:initial')
})

test('THEME_SURFACES matches the public theme tokens in index.css', () => {
  const css = readFileSync(fileURLToPath(new URL('../../app/src/index.css', import.meta.url)), 'utf8')
  const block = (selector: string) => {
    const start = css.indexOf(selector)
    assert.ok(start >= 0, `missing ${selector}`)
    return css.slice(start, css.indexOf('}', start))
  }
  const tokens = (body: string) => ['--bg', '--surface', '--surface-2', '--surface-3', '--field']
    .map(name => new RegExp(`${name}:\\s*(#[0-9a-f]{6})`, 'i').exec(body)?.[1]?.toLowerCase())
  const set = (xs: (string | undefined)[]) => [...new Set(xs)].sort()
  assert.deepEqual(set(tokens(block("[data-theme='light'] {"))), [...new Set(THEME_SURFACES.light)].sort())
  assert.deepEqual(set(tokens(block("[data-theme='dark'] {"))), [...new Set(THEME_SURFACES.dark)].sort())
})
