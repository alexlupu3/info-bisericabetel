import { useEffect } from 'react'
import { accentShadeVars } from '@betel/shared'

/**
 * Puts a page's accent on <html>: the raw `--accent` for decorative sprinkles and the
 * readable ink / ring variants for text and focus (ADR-033). `currentColor` (no single site)
 * leaves the variants `initial`, so text and focus rings use `--text`.
 */
export function useRootAccent(accent: string) {
  useEffect(() => {
    const style = document.documentElement.style
    style.setProperty('--accent', accent)
    for (const [name, value] of Object.entries(accentShadeVars(accent))) style.setProperty(name, value)
  }, [accent])
}
