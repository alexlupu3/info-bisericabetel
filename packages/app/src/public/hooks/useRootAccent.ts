import { useEffect } from 'react'
import { accentShadeVars } from '@betel/shared'

/**
 * Puts a page's accent on <html> as its readable ink shade, the one colour every
 * site-coloured element uses (ADR-033, ADR-034). `currentColor` (no single site) leaves the
 * shade `initial`, so those elements use `--text`.
 */
export function useRootAccent(accent: string) {
  useEffect(() => {
    const style = document.documentElement.style
    for (const [name, value] of Object.entries(accentShadeVars(accent))) style.setProperty(name, value)
  }, [accent])
}
