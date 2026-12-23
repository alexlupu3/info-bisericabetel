import type { PublicSeries, Site } from '@betel/shared'

export interface ContentItem {
  id: string
  type: 'card' | 'richtext' | 'poster' | 'video'
  state: 'draft' | 'published' | 'archived'
  sites: string[]
  exclusiveSite: string | null
  orderPosition: number
  groupId: string | null
  groupTitle: string | null
  /** Leads the group's phone preview (FR-097). Absent in responses cached before migration 0015. */
  pinnedInGroup?: boolean
  /** The group's section-preview switch (false = opted out); absent in older cached responses. */
  groupPreview?: boolean | null
  expiresAt: string | null
  /** Slugs of the item's published series, sorted by name (spec 10 FR-120); absent in older responses = none. */
  series?: string[]
  data: Record<string, unknown>
  createdAt: string
  updatedAt: string
}

export class HttpError extends Error {
  constructor(public status: number, statusText: string) {
    super(`${status} ${statusText}`)
  }
}

/** `GET /api/series/:slug` (spec 10 FR-120): the series, its upcoming events, featured items from outside it, and its other items. */
export interface SeriesPageData {
  series: PublicSeries
  events: ContentItem[]
  /** Spec 15 (FR-144); absent in an older cached response = none. */
  featured?: ContentItem[]
  items: ContentItem[]
}

const localeQuery = (locale?: string) => (locale && locale !== 'ro' ? `?locale=${encodeURIComponent(locale)}` : '')

async function get<T>(path: string): Promise<T> {
  const res = await fetch(path)
  if (!res.ok) throw new HttpError(res.status, res.statusText)
  return res.json() as Promise<T>
}

export const api = {
  sites: () => get<{ sites: Site[] }>('/api/sites'),
  content: (site: string | null, locale?: string) => {
    const params = new URLSearchParams()
    if (site) params.set('site', site)
    if (locale && locale !== 'ro') params.set('locale', locale)
    const qs = params.toString()
    return get<{ site: string | null; items: ContentItem[] }>(
      `/api/content${qs ? `?${qs}` : ''}`
    )
  },
  /** One item visible on the public hub; rejects with HttpError 404/410 otherwise. */
  item: (id: string, locale?: string) => {
    const qs = locale && locale !== 'ro' ? `?locale=${encodeURIComponent(locale)}` : ''
    return get<{ item: ContentItem }>(`/api/content/${encodeURIComponent(id)}${qs}`)
  },
  /** Published series (translated names), sorted by name. */
  seriesList: (locale?: string) => get<{ series: PublicSeries[] }>(`/api/series${localeQuery(locale)}`),
  /** One published series page; rejects with HttpError 404 for unknown or draft slugs. */
  series: (slug: string, locale?: string) =>
    get<SeriesPageData>(`/api/series/${encodeURIComponent(slug)}${localeQuery(locale)}`),
}
