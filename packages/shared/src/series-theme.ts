// Colour theme of a series page (spec 15, BR-070, ADR-036): one background and text pair per
// mode, applied to the page and never to the cards on it. The API, the admin form and both
// renderers use these rules, so an unreadable theme is refused by the first and ignored by the last.

import { contrastRatio, mixHex } from './accent.js'

export interface SeriesColours {
  background: string
  text: string
}

export type SeriesThemeMode = 'light' | 'dark'

export interface SeriesTheme {
  light: SeriesColours
  dark: SeriesColours
}

/** `--surface` of each mode: what a card is made of. Must match `packages/app/src/index.css`. */
export const SERIES_CARD_COLOURS: Record<SeriesThemeMode, string> = { light: '#ffffff', dark: '#1f1f23' }

/** Text on the page background. */
export const SERIES_TEXT_CONTRAST = 4.5
/** Page background against a card: about the step the default look has (1.24 light, 1.23 dark). */
export const SERIES_CARD_CONTRAST = 1.2

export const SERIES_THEME_ERRORS = {
  shape: 'theme must be null or an object with light and dark, each with background and text',
  format: 'theme colours must be #rrggbb',
  lightBackground: 'theme light background is too close to the light card colour',
  lightText: 'theme light text must have a contrast of at least 4.5:1 with its background',
  darkBackground: 'theme dark background is too close to the dark card colour',
  darkText: 'theme dark text must have a contrast of at least 4.5:1 with its background',
} as const

export interface SeriesThemeError {
  mode: SeriesThemeMode
  field: keyof SeriesColours
  message: string
}

const HEX = /^#[0-9a-f]{6}$/i
const MODES: readonly SeriesThemeMode[] = ['light', 'dark']

const isHex = (value: string) => HEX.test(value)
const backgroundPasses = (background: string, mode: SeriesThemeMode) =>
  contrastRatio(background, SERIES_CARD_COLOURS[mode]) >= SERIES_CARD_CONTRAST
const textPasses = (text: string, background: string) => contrastRatio(text, background) >= SERIES_TEXT_CONTRAST

function isThemeShape(value: unknown): value is SeriesTheme {
  if (!value || typeof value !== 'object') return false
  return MODES.every(mode => {
    const pair = (value as Record<string, unknown>)[mode] as Record<string, unknown> | null | undefined
    return !!pair && typeof pair === 'object' && typeof pair.background === 'string' && typeof pair.text === 'string'
  })
}

/** Every failing rule, light before dark. A colour that is not #rrggbb gets only the format error. */
export function seriesThemeErrors(theme: SeriesTheme): SeriesThemeError[] {
  const errors: SeriesThemeError[] = []
  for (const mode of MODES) {
    const { background, text } = theme[mode]
    if (!isHex(background)) errors.push({ mode, field: 'background', message: SERIES_THEME_ERRORS.format })
    else if (!backgroundPasses(background, mode)) {
      errors.push({ mode, field: 'background', message: SERIES_THEME_ERRORS[`${mode}Background`] })
    }
    if (!isHex(text)) errors.push({ mode, field: 'text', message: SERIES_THEME_ERRORS.format })
    else if (isHex(background) && !textPasses(text, background)) {
      errors.push({ mode, field: 'text', message: SERIES_THEME_ERRORS[`${mode}Text`] })
    }
  }
  return errors
}

/** The first failing rule of any input, or null (`null` itself is valid: no theme). */
export function validateSeriesTheme(theme: unknown): string | null {
  if (theme === null) return null
  if (!isThemeShape(theme)) return SERIES_THEME_ERRORS.shape
  const errors = seriesThemeErrors(theme)
  return (errors.find(e => e.message === SERIES_THEME_ERRORS.format) ?? errors[0])?.message ?? null
}

/** The four colours in the stored spelling (lowercase), without any other property. */
export function normalizeSeriesTheme(theme: SeriesTheme): SeriesTheme {
  const pair = (c: SeriesColours) => ({ background: c.background.toLowerCase(), text: c.text.toLowerCase() })
  return { light: pair(theme.light), dark: pair(theme.dark) }
}

/** The closest shade of `colour`, toward black or white in 1% steps, that passes. */
function nearest(colour: string, passes: (candidate: string) => boolean): string {
  for (let step = 0; step <= 100; step++) {
    for (const end of ['#ffffff', '#000000']) {
      const candidate = mixHex(colour, end, step / 100)
      if (passes(candidate)) return candidate
    }
  }
  return colour
}

/** The pair with each failing colour replaced by its closest passing shade. Both must be #rrggbb. */
export function nearestSeriesColours(pair: SeriesColours, mode: SeriesThemeMode): SeriesColours {
  const background = nearest(pair.background, c => backgroundPasses(c, mode))
  // Black or white always reaches 4.5:1, so a passing text exists for every background.
  return { background, text: nearest(pair.text, c => textPasses(c, background)) }
}

/**
 * Dark-mode colours for a light-mode pair: the same hue, as dark as it can be while still
 * lighter than a dark card. A background already darker than that gets the nearest passing shade.
 */
export function proposeDarkColours(light: SeriesColours): SeriesColours {
  let background = light.background
  for (let step = 0; step <= 100; step++) {
    const candidate = mixHex(light.background, '#000000', step / 100)
    const lighterThanCard = contrastRatio(candidate, '#000000') > contrastRatio(SERIES_CARD_COLOURS.dark, '#000000')
    if (!lighterThanCard || !backgroundPasses(candidate, 'dark')) break
    background = candidate
  }
  return nearestSeriesColours({ background, text: light.text }, 'dark')
}

/** Secondary text: the text up to 35% toward the background, never under 4.5:1. */
function softerText({ background, text }: SeriesColours): string {
  let shade = text
  for (let step = 1; step <= 35; step++) {
    const candidate = mixHex(text, background, step / 100)
    if (!textPasses(candidate, background)) break
    shade = candidate
  }
  return shade
}

/** The brand logo is a white SVG: inverted (black) when the text is the darker colour. */
const logoFilter = ({ background, text }: SeriesColours) =>
  contrastRatio(text, '#000000') > contrastRatio(background, '#000000') ? 'none' : 'invert(1)'

export type SeriesThemeVarName = `--series-${'bg' | 'text' | 'muted' | 'logo'}-${SeriesThemeMode}`

/**
 * CSS custom properties of both modes for a `[data-series-theme]` element; index.css picks the
 * active one. Null when there is no theme or it does not pass BR-070, which also guarantees that
 * only #rrggbb values reach an inline style.
 */
export function seriesThemeVars(theme: SeriesTheme | null | undefined): Record<SeriesThemeVarName, string> | null {
  if (!theme || validateSeriesTheme(theme) !== null) return null
  const { light, dark } = normalizeSeriesTheme(theme)
  return {
    '--series-bg-light': light.background,
    '--series-bg-dark': dark.background,
    '--series-text-light': light.text,
    '--series-text-dark': dark.text,
    '--series-muted-light': softerText(light),
    '--series-muted-dark': softerText(dark),
    '--series-logo-light': logoFilter(light),
    '--series-logo-dark': logoFilter(dark),
  }
}
