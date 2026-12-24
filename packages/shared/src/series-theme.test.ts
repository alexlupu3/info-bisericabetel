import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { contrastRatio } from './accent.js'
import {
  nearestSeriesColours, normalizeSeriesTheme, proposeDarkColours, SERIES_CARD_COLOURS, SERIES_THEME_ERRORS as E,
  seriesThemeErrors, seriesThemeVars, validateSeriesTheme, type SeriesTheme,
} from './series-theme.js'

const DEFAULT: SeriesTheme = {
  light: { background: '#e6e6ea', text: '#111113' },
  dark: { background: '#070708', text: '#f4f4f5' },
}
const theme = (over: { light?: object; dark?: object }): SeriesTheme =>
  ({ light: { ...DEFAULT.light, ...over.light }, dark: { ...DEFAULT.dark, ...over.dark } })
/** A coarse grid over the whole colour cube. */
const GRID = [0, 51, 102, 153, 204, 255].flatMap((r, _i, all) => all.flatMap(g => all.map(b =>
  '#' + [r, g, b].map(c => c.toString(16).padStart(2, '0')).join(''))))

test('the default look passes, null is no theme, anything malformed is refused', () => {
  assert.equal(validateSeriesTheme(DEFAULT), null)
  assert.equal(validateSeriesTheme(null), null)
  for (const bad of ['x', [], {}, { light: DEFAULT.light }, { light: DEFAULT.light, dark: { background: '#000000' } }, { light: null, dark: null }]) {
    assert.equal(validateSeriesTheme(bad), E.shape)
  }
  for (const bad of ['#fff', 'red', '#12345g', '#1234567', 'red;background:url(x)']) {
    assert.equal(validateSeriesTheme(theme({ dark: { text: bad } })), E.format)
  }
})

test('errors come light before dark, background before text; the format error comes first', () => {
  const allBad: SeriesTheme = { light: { background: '#ffffff', text: '#eeeeee' }, dark: { background: '#1f1f23', text: '#333333' } }
  assert.deepEqual(seriesThemeErrors(allBad).map(e => e.message), [E.lightBackground, E.lightText, E.darkBackground, E.darkText])
  assert.equal(validateSeriesTheme(allBad), E.lightBackground)
  assert.equal(validateSeriesTheme({ ...allBad, dark: { background: 'x', text: '#333333' } }), E.format)
})

test('card limit: both sides of it, in each mode', () => {
  assert.equal(validateSeriesTheme(theme({ light: { background: '#fff8e7' } })), E.lightBackground)
  for (const background of ['#f5e6c8', '#ffd000']) assert.equal(validateSeriesTheme(theme({ light: { background } })), null)
  assert.equal(validateSeriesTheme(theme({ dark: { background: '#000000' } })), null)
  // Navy: fine in light mode, too close to a dark card in dark mode; the suggestion passes.
  const navy = { background: '#1b2a49', text: '#ffffff' }
  assert.equal(validateSeriesTheme(theme({ light: navy })), null)
  assert.equal(validateSeriesTheme(theme({ dark: navy })), E.darkBackground)
  assert.deepEqual(nearestSeriesColours(navy, 'dark'), { background: '#202e4d', text: '#ffffff' })
})

test('text limit: 4.5:1', () => {
  // On #070708: #757575 is just above, #717171 just below.
  for (const text of ['#757575', '#717171']) {
    const passes = contrastRatio(text, '#070708') >= 4.5
    assert.equal(validateSeriesTheme(theme({ dark: { text } })), passes ? null : E.darkText)
  }
  assert.ok(contrastRatio('#757575', '#070708') >= 4.5 || contrastRatio('#717171', '#070708') < 4.5)
  assert.equal(validateSeriesTheme(theme({ light: { background: '#ffd000', text: '#ffffff' } })), E.lightText)
})

test('a passing pair is returned unchanged; every suggestion and dark proposal passes', () => {
  assert.deepEqual(nearestSeriesColours(DEFAULT.light, 'light'), DEFAULT.light)
  for (const background of GRID) {
    for (const text of ['#000000', '#ffffff', '#cc3366', background]) {
      const light = nearestSeriesColours({ background, text }, 'light')
      const dark = proposeDarkColours({ background, text })
      assert.equal(validateSeriesTheme({ light, dark }), null, `${background} ${text}`)
      assert.equal(validateSeriesTheme({ light, dark: nearestSeriesColours({ background, text }, 'dark') }), null)
      assert.ok(contrastRatio(dark.background, '#000000') < 2.6, `${background} proposal ${dark.background} is dark`)
    }
  }
})

test('secondary text stays at 4.5:1 or more on its background', () => {
  for (const background of GRID) {
    for (const text of ['#000000', '#ffffff', '#f5e6c8']) {
      const vars = seriesThemeVars({ light: nearestSeriesColours({ background, text }, 'light'), dark: proposeDarkColours({ background, text }) })!
      assert.ok(contrastRatio(vars['--series-muted-light'], vars['--series-bg-light']) >= 4.5, background)
      assert.ok(contrastRatio(vars['--series-muted-dark'], vars['--series-bg-dark']) >= 4.5, background)
    }
  }
})

test('variables: lowercase, a logo that follows the text, none for a theme that fails', () => {
  const vars = seriesThemeVars(theme({ light: { background: '#1B5E3C', text: '#F5E6C8' }, dark: { background: '#FFD000', text: '#000000' } }))!
  assert.equal(vars['--series-bg-light'], '#1b5e3c')
  assert.equal(vars['--series-logo-light'], 'none')
  assert.equal(vars['--series-logo-dark'], 'invert(1)')
  assert.equal(seriesThemeVars(null), null)
  assert.equal(seriesThemeVars(theme({ light: { background: '#ffffff' } })), null)
  assert.deepEqual(normalizeSeriesTheme(theme({ dark: { text: '#FFFFFF' } })).dark.text, '#ffffff')
})

test('card colours match --surface in index.css', () => {
  const css = readFileSync(fileURLToPath(new URL('../../app/src/index.css', import.meta.url)), 'utf8')
  for (const mode of ['light', 'dark'] as const) {
    const start = css.indexOf(`[data-theme='${mode}'] {`)
    assert.ok(start >= 0)
    assert.equal(/--surface:\s*(#[0-9a-f]{6})/i.exec(css.slice(start))![1].toLowerCase(), SERIES_CARD_COLOURS[mode])
  }
})
