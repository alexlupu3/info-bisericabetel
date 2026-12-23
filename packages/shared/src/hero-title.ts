// The brand title of the public hero ("BETEL" + site name, or "BISERICA" + "BETEL") and its
// width. The title is always one line, whatever the site is called: CSS divides the width of
// the hero by `ems` (`.betel-hero-title` in packages/app/src/index.css), so the client and the
// server snapshot print the same size without measuring anything.

export interface HeroTitle {
  /** Part set in Franie Bold. */
  bold: string
  /** Part set in Franie Condensed Italic. */
  light: string
  /** Width of the whole title in em (its width at a font size of 1), never too small. */
  ems: number
}

/** Widths of the two fixed bold words in Franie-SBold at -0.02em tracking. */
const BOLD_EMS = { BETEL: 3.36, BISERICA: 5.02 } as const

/** Advance widths of Franie-CondensedXLight-Italic in em, rounded up per group of letters. */
const LIGHT_EMS: [letters: string, em: number][] = [
  ["I1.,'’", 0.17],
  ['J -', 0.26],
  ['SFLT()/&', 0.47],
  ['BEKPRXZ23456789', 0.55],
  ['ADHNUVY', 0.59],
  ['CGOQ0', 0.65],
  ['M', 0.77],
  ['W', 0.84],
]
/** A letter outside the table (another script, drawn by a fallback font). */
const UNKNOWN_EM = 1
/** `letter-spacing` of `.betel-title-condensed`. */
const LIGHT_TRACKING = 0.04
/** The last italic letter leans past its own advance width. */
const OVERHANG = 0.06

function lightEms(text: string): number {
  // Diacritics do not change a letter's width.
  const letters = Array.from(text.normalize('NFD').replace(/\p{M}/gu, ''))
  return letters.reduce((sum, letter) => sum + (LIGHT_EMS.find(([set]) => set.includes(letter))?.[1] ?? UNKNOWN_EM) + LIGHT_TRACKING, 0)
}

/** The hero title for a site, or for all sites when `siteName` is null. */
export function heroTitle(siteName: string | null): HeroTitle {
  const bold = siteName === null ? 'BISERICA' : 'BETEL'
  const light = siteName === null ? 'BETEL' : siteName.trim().toUpperCase()
  return { bold, light, ems: Math.ceil((BOLD_EMS[bold] + lightEms(light) + OVERHANG) * 100) / 100 }
}
