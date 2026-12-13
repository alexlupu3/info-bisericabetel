// Readable variants of a site accent (FR-132, ADR-033).
//
// A site accent (`sites.accent`) is brand data and can be any colour, so it often fails
// WCAG contrast when used as text or as a focus ring (yellow on a light page, dark red on
// a dark one). The raw accent stays for decorative sprinkles (hairlines, bars, dots); text
// uses the "ink" variant (≥ 4.5:1) and focus rings / state indicators the "ring" variant
// (≥ 3:1). Each is the accent mixed toward black (light theme) or white (dark theme) by
// the smallest step that clears the target against every surface of that theme, so an
// accent that already passes is returned unchanged.

/** Surface colours a site accent can sit on; must match the tokens in `packages/app/src/index.css`. */
export const THEME_SURFACES = {
  light: ['#e6e6ea', '#ffffff', '#f4f4f6', '#eeeef1'],
  dark: ['#070708', '#1f1f23', '#2a2a30', '#36363d', '#151518'],
} as const

/** The custom properties `accentShadeVars` sets. */
export const ACCENT_SHADE_VAR_NAMES = [
  '--accent-ink-light', '--accent-ink-dark', '--accent-ring-light', '--accent-ring-dark',
] as const
export type AccentShadeVarName = typeof ACCENT_SHADE_VAR_NAMES[number]

export const ACCENT_INK_CONTRAST = 4.5
export const ACCENT_RING_CONTRAST = 3

export interface AccentShades {
  inkLight: string
  inkDark: string
  ringLight: string
  ringDark: string
}

type Rgb = [number, number, number]

/** Parses `#rgb` or `#rrggbb` (case-insensitive); anything else is null. */
export function parseHex(value: string): Rgb | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value.trim())
  if (!m) return null
  const h = m[1].length === 3 ? m[1].replace(/./g, c => c + c) : m[1]
  return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)) as Rgb
}

function toHex(rgb: Rgb): string {
  return '#' + rgb.map(c => Math.round(c).toString(16).padStart(2, '0')).join('')
}

function luminance([r, g, b]: Rgb): number {
  const lin = (c: number) => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}

/** WCAG 2 contrast ratio of two `#rgb`/`#rrggbb` colours; NaN when either does not parse. */
export function contrastRatio(a: string, b: string): number {
  const x = parseHex(a)
  const y = parseHex(b)
  if (!x || !y) return NaN
  const [hi, lo] = [luminance(x), luminance(y)].sort((p, q) => q - p)
  return (hi + 0.05) / (lo + 0.05)
}

function shade(rgb: Rgb, toward: number, surfaces: readonly string[], target: number): string {
  const parsed = surfaces.map(s => parseHex(s) as Rgb)
  const worst = (c: Rgb) => Math.min(...parsed.map(s => {
    const [hi, lo] = [luminance(c), luminance(s)].sort((p, q) => q - p)
    return (hi + 0.05) / (lo + 0.05)
  }))
  for (let step = 0; step <= 100; step++) {
    const t = step / 100
    const mixed = rgb.map(c => Math.round(c + (toward - c) * t)) as Rgb
    if (worst(mixed) >= target) return toHex(mixed)
  }
  return toHex([toward, toward, toward])
}

/** Readable ink and ring variants of an accent for both themes; null when it is not a hex colour. */
export function accentShades(accent: string): AccentShades | null {
  const rgb = parseHex(accent)
  if (!rgb) return null
  return {
    inkLight: shade(rgb, 0, THEME_SURFACES.light, ACCENT_INK_CONTRAST),
    inkDark: shade(rgb, 255, THEME_SURFACES.dark, ACCENT_INK_CONTRAST),
    ringLight: shade(rgb, 0, THEME_SURFACES.light, ACCENT_RING_CONTRAST),
    ringDark: shade(rgb, 255, THEME_SURFACES.dark, ACCENT_RING_CONTRAST),
  }
}

/**
 * CSS custom properties carrying an accent's readable variants. Put them on an element with
 * the `accent-scope` class (or on `<html>`), which resolves `--accent-ink` / `--accent-ring`
 * for the active theme. Not a hex colour (e.g. `currentColor`): every property is `initial`,
 * so nothing is inherited from an outer accent and both fall back to `--text`.
 */
export function accentShadeVars(accent: string): Record<AccentShadeVarName, string> {
  const s = accentShades(accent)
  if (!s) return Object.fromEntries(ACCENT_SHADE_VAR_NAMES.map(n => [n, 'initial'])) as Record<AccentShadeVarName, string>
  return {
    '--accent-ink-light': s.inkLight,
    '--accent-ink-dark': s.inkDark,
    '--accent-ring-light': s.ringLight,
    '--accent-ring-dark': s.ringDark,
  }
}

/** Serialises `accentShadeVars` for a server-rendered `style` attribute (values are hex or `initial`). */
export function accentShadeStyle(accent: string): string {
  return Object.entries(accentShadeVars(accent)).map(([k, v]) => `${k}:${v}`).join(';')
}
