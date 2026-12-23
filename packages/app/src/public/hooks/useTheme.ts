import { useState, useEffect } from 'react'
import { safeGet, safeSet } from '../utils/storage'

type Theme = 'light' | 'dark'

/** The visitor's choice on this page, which counts even when it cannot be stored. */
let chosen: Theme | null = null

function resolveTheme(): Theme {
  if (chosen) return chosen
  const stored = safeGet('theme') as Theme | null
  if (stored === 'light' || stored === 'dark') return stored
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export function useTheme() {
  const [theme, setTheme] = useState<Theme>(resolveTheme)

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    if (meta) meta.content = theme === 'dark' ? '#070708' : '#e6e6ea'
  }, [theme])

  // Without a choice of the visitor's own, the page follows the system setting while it is open.
  useEffect(() => {
    const system = window.matchMedia('(prefers-color-scheme: dark)')
    const follow = () => setTheme(resolveTheme())
    system.addEventListener('change', follow)
    return () => system.removeEventListener('change', follow)
  }, [])

  const toggle = () => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark'
    chosen = next
    safeSet('theme', next)
    setTheme(next)
  }

  return { theme, toggle }
}
