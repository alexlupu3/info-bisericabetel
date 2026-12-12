import { createContext, useContext, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { stripSeriesPrefix } from '@betel/shared'
import { api, type ContentItem } from '../api/client'
import { seriesNamesKey } from '../initial-data'
import { useLanguage } from './LanguageContext'

// Series names on items (spec 10, FR-122): the translated slug → name map of the published
// series (GET /api/series?locale=), keyed by locale and refetched when the language changes.
// Server-rendered pages seed it with the series named on the page (initial-data.ts).

const SeriesNamesContext = createContext<Record<string, string>>({})

/** The series whose page is being shown (left out of every item on it, FR-122). */
const CurrentSeriesContext = createContext<string | null>(null)

export function SeriesProvider({ children }: { children: React.ReactNode }) {
  const { locale } = useLanguage()
  const { data } = useQuery({
    queryKey: seriesNamesKey(locale),
    queryFn: async () => {
      const { series } = await api.seriesList(locale)
      return Object.fromEntries(series.map(s => [s.slug, s.name])) as Record<string, string>
    },
    staleTime: 5 * 60 * 1000,
    // While the new language loads, keep naming the series in the previous one.
    placeholderData: previous => previous,
  })
  return (
    <SeriesNamesContext.Provider value={data ?? {}}>
      {children}
    </SeriesNamesContext.Provider>
  )
}

export function CurrentSeriesProvider({ slug, children }: { slug: string | null; children: React.ReactNode }) {
  return <CurrentSeriesContext.Provider value={slug}>{children}</CurrentSeriesContext.Provider>
}

export function useSeriesNames() {
  return useContext(SeriesNamesContext)
}

export interface RenderedSeries {
  slug: string
  name: string
}

/**
 * The series an item shows: its published slugs with a known name, minus the series whose
 * page is open. Unknown slugs are dropped (nothing is rendered for them).
 */
export function useItemSeries(item: Pick<ContentItem, 'series'>): RenderedSeries[] {
  const names = useSeriesNames()
  const current = useContext(CurrentSeriesContext)
  const slugs = item.series
  return useMemo(() => {
    if (!Array.isArray(slugs)) return []
    return slugs
      .filter(slug => slug !== current && typeof names[slug] === 'string' && names[slug].trim() !== '')
      .map(slug => ({ slug, name: names[slug] }))
  }, [slugs, names, current])
}

/** The displayed title without a leading name of a series shown on the item (FR-122 "Title prefix"). */
export function displayTitle(title: string, series: RenderedSeries[]): string {
  return series.length ? stripSeriesPrefix(title, series.map(s => s.name)) : title
}
