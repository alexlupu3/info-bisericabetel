import { useEffect, useMemo, type CSSProperties } from 'react'
import { seriesThemeVars, type SeriesTheme } from '@betel/shared'

const PAGE_ATTRIBUTE = 'data-series-page'
const BACKGROUND_VARS = ['--series-bg-light', '--series-bg-dark'] as const

/**
 * Attributes that give a series page its own colours (FR-141), or none without a valid theme.
 * While the page is open, <html> carries the background too: phones show it past the page's edge.
 * CSS picks the active mode in both places, so the theme toggle needs nothing here.
 */
export function useSeriesTheme(theme: SeriesTheme | null | undefined): { 'data-series-theme'?: ''; style?: CSSProperties } {
  const vars = useMemo(() => seriesThemeVars(theme), [theme])

  useEffect(() => {
    if (!vars) return
    const root = document.documentElement
    root.setAttribute(PAGE_ATTRIBUTE, '')
    for (const name of BACKGROUND_VARS) root.style.setProperty(name, vars[name])
    return () => {
      root.removeAttribute(PAGE_ATTRIBUTE)
      for (const name of BACKGROUND_VARS) root.style.removeProperty(name)
    }
  }, [vars])

  return vars ? { 'data-series-theme': '', style: vars as CSSProperties } : {}
}
