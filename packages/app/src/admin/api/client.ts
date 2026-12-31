import type {
  MediaVariant, Site, SqlQueryResult, ShortLink as SharedShortLink, ShortLinkPreview, ShortLinkPreviewMode,
  AdminSeries, SeriesInput, SeriesTranslation,
  AccountDelivery, AccountDeliveryResult, AccountLinkPurpose,
  EmailLogEntry, EmailSettings, EmailSettingsInput, EmailTestResult,
} from '@betel/shared'
import { calendarDay, viewerTimeZone } from '../../dates'

// Short-lived access JWT (ADR-031). The long-lived refresh token is an httpOnly
// cookie scoped to /api/auth, renewed through POST /api/auth/refresh.
const TOKEN_KEY = 'betel-admin-token'

export function getToken() { return localStorage.getItem(TOKEN_KEY) }
export function setToken(t: string) { localStorage.setItem(TOKEN_KEY, t) }
export function clearToken() { localStorage.removeItem(TOKEN_KEY) }

/** Fired on window when the session is gone (refresh refused); AuthContext shows the login page. */
export const AUTH_EXPIRED_EVENT = 'betel-auth-expired'

let refreshing: Promise<boolean> | null = null

/**
 * Trades the refresh cookie for a new access token. Resolves false when the server
 * refuses the session (no cookie, expired, revoked); rejects on network or server
 * errors, so a flaky connection never signs the user out. Concurrent calls share one request.
 */
export function refreshAccessToken(): Promise<boolean> {
  refreshing ??= (async () => {
    const res = await fetch('/api/auth/refresh', { method: 'POST', credentials: 'same-origin' })
    if (res.status === 401) return false
    if (!res.ok) throw Object.assign(new Error(res.statusText || 'Refresh failed'), { status: res.status })
    const data = await res.json() as { token: string }
    setToken(data.token)
    return true
  })().finally(() => { refreshing = null })
  return refreshing
}

// These answer 401 for wrong credentials or a missing session, not for an expired access token.
// (change-password answers 400 for a wrong current password, so it does refresh and retry.)
const NO_RETRY = ['/api/auth/login', '/api/auth/refresh', '/api/auth/logout']
const isAuthEndpoint = (path: string) => NO_RETRY.includes(path)

/** fetch with the bearer token; on 401 refreshes once and retries. */
export async function authFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const send = () => {
    const headers = new Headers(init.headers)
    const token = getToken()
    if (token) headers.set('Authorization', `Bearer ${token}`)
    return fetch(path, { ...init, headers })
  }
  const res = await send()
  if (res.status !== 401 || isAuthEndpoint(path)) return res
  if (await refreshAccessToken()) return send()
  clearToken()
  window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT))
  return res
}

function tzParam() { return `tz=${encodeURIComponent(viewerTimeZone())}` }

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'

  return send<T>(path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
}

async function send<T>(path: string, init: RequestInit): Promise<T> {
  const res = await authFetch(path, init)
  if (res.status === 204) return undefined as T
  const data = await res.json()
  if (!res.ok) throw Object.assign(new Error(data.error ?? res.statusText), { status: res.status, data })
  return data
}

const get  = <T>(p: string)           => request<T>('GET',    p)
const post = <T>(p: string, b: unknown) => request<T>('POST',   p, b)
const patch = <T>(p: string, b: unknown) => request<T>('PATCH', p, b)
const put  = <T>(p: string, b: unknown) => request<T>('PUT',    p, b)
const del  = <T>(p: string)           => request<T>('DELETE', p)

async function downloadFile(path: string, filename: string) {
  const res = await authFetch(path)
  if (!res.ok) throw new Error('Export eșuat')
  const blob = await res.blob()
  const href = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = href; a.download = filename; a.click()
  URL.revokeObjectURL(href)
}

export interface User {
  id: string; email: string; role: string; mustChangePassword: boolean
  /** Invited by email, no password chosen yet (user list only). */
  invitePending?: boolean
}

export type { Site } from '@betel/shared'
/** PATCH /api/admin/sites/:slug body; '' or null clears an optional field. */
export interface SiteUpdate {
  name?: string
  accent?: string
  address?: string | null
  streetAddress?: string | null
  postalCode?: string | null
  addressLocality?: string | null
  addressRegion?: string | null
  addressCountry?: string | null
  latitude?: number | string | null
  longitude?: number | string | null
  telephone?: string | null
  email?: string | null
}

export interface Group {
  id: string; title: string; sites: string[]
  orderPosition: number; state: string
  /** Phone section preview (card deck) for long groups; absent before migration 0016 = on. */
  sectionPreview?: boolean
  createdAt: string; updatedAt: string
}

export interface ContentItem {
  id: string; type: string; state: string; sites: string[]
  exclusiveSite: string | null
  orderPosition: number; groupId: string | null
  /** Leads the group's phone preview (FR-103, BR-057). */
  pinnedInGroup?: boolean
  expiresAt: string | null; data: Record<string, unknown>
  /** Series the item belongs to (spec 10, FR-118; at most 2). */
  seriesIds?: string[]
  createdAt: string; updatedAt: string
}

export type { AdminSeries, SeriesInput, SeriesTranslation } from '@betel/shared'
/** Translatable series fields (`PUT /api/admin/series/:id/translations/:locale`). */
export interface SeriesTranslationInput {
  name?: string | null; description?: string | null; ctaText?: string | null
}

// The series endpoints are new (spec 10): accept a bare array or the `{ series }` /
// `{ translations }` wrapper the other admin list endpoints use.
function unwrap<T>(key: string) {
  return (res: T[] | Record<string, T[]>): T[] =>
    Array.isArray(res) ? res : (res?.[key] ?? [])
}

export interface Language {
  code: string; name: string; enabled: boolean; isDefault: boolean
  createdAt: string
}

export interface MediaUsedBy {
  id: string; type: string; name: string
}

export interface MediaItem {
  id: string; url: string; filename: string
  originalName: string; size: number; mimeType: string
  createdAt: string; usedBy: MediaUsedBy[]
  /** Generated sizes, ascending (header photos, ADR-038); null for ordinary uploads. */
  variants?: MediaVariant[] | null
}

/** The lightest file of an image, for thumbnails. */
export function smallestUrl(m: MediaItem): string {
  return m.variants?.length ? `/uploads/${m.variants[0].filename}` : m.url
}

export interface AuditLogEntry {
  id: string; userId: string | null; userEmail: string
  action: string; entityType: string; entityId: string | null
  detail: Record<string, unknown>; createdAt: string
}

export interface ErrorLogEntry {
  id: string
  message: string
  stack: string | null
  url: string | null
  siteSlug: string | null
  device: Record<string, unknown>
  occurredAt: string
}

export interface TranslationKey {
  key: string; values: Record<string, string>
}

export interface ContentTranslation {
  id: string; contentItemId: string; locale: string
  data: Record<string, unknown>
  createdAt: string; updatedAt: string
}

export interface LifetimeAnalytics {
  total: { visits: number; clicks: number }
  bySite: Array<{ slug: string | null; visits: number; clicks: number }>
}

export interface DailyAnalytics {
  daily: Array<{ date: string; visits: number; clicks: number }>
  days: number
}

export interface ItemAnalytics {
  items: Array<{
    itemId: string | null
    type: string
    title: string
    clicks: number
    websiteClicks: number
    shortLinkClicks: number
  }>
}

export type { ShortLinkPreview, ShortLinkPreviewMode, ShortLinkPreviewReason } from '@betel/shared'
/** A short-link row; `url` is the absolute public short URL when the API provides it. */
export type ShortLink = SharedShortLink & { url?: string }

export type Period = 'day' | 'week' | 'month' | 'custom'

export interface ClickBreakdownItem {
  itemId: string | null
  title: string
  clicks: number
}

export interface OverviewSeries {
  label: string
  views: number
  clicks: number
  clickBreakdown?: ClickBreakdownItem[]
  otherClicks?: number
}

export interface OverviewData {
  period: Period
  current: { views: number; clicks: number; series: OverviewSeries[] }
  previous: { views: number; clicks: number; series: OverviewSeries[] }
  viewsChange: number
  clicksChange: number
}

export interface ItemDailyShortLink {
  id: string
  label: string
}

export interface ItemDaily {
  itemId: string
  daily: Array<{ date: string; website: number; [shortLinkId: string]: number | string }>
  shortLinks: ItemDailyShortLink[]
}

export interface SiteComparisonPoint {
  label: string
  sites: Record<string, { views: number; clicks: number }>
  total: { views: number; clicks: number }
}

export interface SiteComparisonData {
  period: Period
  sites: Array<{ slug: string; name: string; accent: string }>
  series: SiteComparisonPoint[]
}

export const api = {
  auth: {
    login:          (email: string, password: string) =>
      post<{ token: string; user: User }>('/api/auth/login', { email, password }),
    me:             () => get<User>('/api/auth/me'),
    logout:         () => post<void>('/api/auth/logout', undefined),
    options:        () => get<{ passwordReset: boolean }>('/api/auth/options'),
    forgotPassword: (email: string) => post<{ ok: boolean }>('/api/auth/forgot-password', { email }),
    checkLink:      (token: string) =>
      post<{ email: string; purpose: AccountLinkPurpose }>('/api/auth/reset-password/check', { token }),
    useLink:        (token: string, password: string) => post<void>('/api/auth/reset-password', { token, password }),
    changePassword: (currentPassword: string, newPassword: string) =>
      post<{ ok: boolean }>('/api/auth/change-password', { currentPassword, newPassword }),
  },
  content: {
    list:    () => get<{ items: ContentItem[] }>('/api/admin/content'),
    get:     (id: string) => get<ContentItem>(`/api/admin/content/${id}`),
    create:  (body: Partial<ContentItem>) => post<ContentItem>('/api/admin/content', body),
    update:  (id: string, body: Partial<ContentItem & { state: string }>) =>
      patch<ContentItem>(`/api/admin/content/${id}`, body),
    remove:  (id: string) => del<void>(`/api/admin/content/${id}`),
    reorder:     (order: string[]) =>
      put<{ items: ContentItem[] }>('/api/admin/content/order', { order }),
    reorderRoot: (order: Array<{ id: string; kind: 'item' | 'group' }>) =>
      put<{ items: ContentItem[]; groups: Group[] }>('/api/admin/content/root-order', { order }),
    publish: (id: string) => post<ContentItem>(`/api/admin/content/${id}/publish`, {}),
    archive: (id: string) => post<ContentItem>(`/api/admin/content/${id}/archive`, {}),
    listDeleted: () => get<{ items: ContentItem[] }>('/api/admin/content/deleted'),
    duplicate: (id: string) => post<ContentItem>(`/api/admin/content/${id}/duplicate`, {}),
    restore: (id: string) => post<ContentItem>(`/api/admin/content/${id}/restore`, {}),
    removePermanent: (id: string) => del<void>(`/api/admin/content/${id}/permanent`),
    listTranslations: (id: string) =>
      get<{ translations: ContentTranslation[] }>(`/api/admin/content/${id}/translations`),
    upsertTranslation: (id: string, locale: string, data: Record<string, unknown>) =>
      put<ContentTranslation>(`/api/admin/content/${id}/translations/${locale}`, { data }),
    removeTranslation: (id: string, locale: string) =>
      del<void>(`/api/admin/content/${id}/translations/${locale}`),
  },
  groups: {
    list:    () => get<{ groups: Group[] }>('/api/admin/groups'),
    create:  (title: string, sites?: string[], sectionPreview?: boolean) =>
      post<Group>('/api/admin/groups', { title, sites, sectionPreview }),
    update:  (id: string, body: { title?: string; sites?: string[]; sectionPreview?: boolean }) =>
      patch<Group>(`/api/admin/groups/${id}`, body),
    reorder: (order: string[]) => put<{ ok: boolean }>('/api/admin/groups/order', { order }),
    remove:  (id: string) => del<void>(`/api/admin/groups/${id}`),
    upsertTranslation: (id: string, locale: string, title: string) =>
      put<unknown>(`/api/admin/groups/${id}/translations/${locale}`, { title }),
    removeTranslation: (id: string, locale: string) =>
      del<void>(`/api/admin/groups/${id}/translations/${locale}`),
  },
  series: {
    list:    () => get<AdminSeries[] | { series: AdminSeries[] }>('/api/admin/series').then(unwrap<AdminSeries>('series')),
    create:  (body: SeriesInput) => post<AdminSeries>('/api/admin/series', body),
    update:  (id: string, body: Partial<SeriesInput>) => patch<AdminSeries>(`/api/admin/series/${id}`, body),
    publish:   (id: string) => post<AdminSeries>(`/api/admin/series/${id}/publish`, {}),
    unpublish: (id: string) => post<AdminSeries>(`/api/admin/series/${id}/unpublish`, {}),
    remove:  (id: string) => del<void>(`/api/admin/series/${id}`),
    listTranslations: (id: string) =>
      get<SeriesTranslation[] | { translations: SeriesTranslation[] }>(`/api/admin/series/${id}/translations`)
        .then(unwrap<SeriesTranslation>('translations')),
    upsertTranslation: (id: string, locale: string, body: SeriesTranslationInput) =>
      put<SeriesTranslation>(`/api/admin/series/${id}/translations/${locale}`, body),
    removeTranslation: (id: string, locale: string) =>
      del<void>(`/api/admin/series/${id}/translations/${locale}`),
  },
  sites: {
    list:   () => get<{ sites: Site[] }>('/api/sites'),
    update: (slug: string, body: SiteUpdate) =>
      patch<Site>(`/api/admin/sites/${slug}`, body),
    setHeaderImage: (slug: string, image: Blob, name: string) => {
      const body = new FormData()
      body.append('file', image, name)
      return send<Site>(`/api/admin/sites/${slug}/header-image`, { method: 'PUT', body })
    },
    removeHeaderImage: (slug: string) => del<Site>(`/api/admin/sites/${slug}/header-image`),
  },
  users: {
    list:   () => get<{ users: User[] }>('/api/admin/users'),
    create: (email: string, role: string, delivery: AccountDelivery) =>
      post<User & AccountDeliveryResult>('/api/admin/users', { email, role, delivery }),
    invite: (id: string) => post<AccountDeliveryResult>(`/api/admin/users/${id}/invite`, {}),
    resetPassword: (id: string, delivery: AccountDelivery) =>
      post<AccountDeliveryResult>(`/api/admin/users/${id}/reset-password`, { delivery }),
    remove: (id: string) => del<void>(`/api/admin/users/${id}`),
  },
  email: {
    settings: () => get<EmailSettings>('/api/admin/email/settings'),
    update:   (body: EmailSettingsInput) => put<EmailSettings>('/api/admin/email/settings', body),
    test:     () => post<EmailTestResult>('/api/admin/email/test', {}),
    log:      () => get<{ log: EmailLogEntry[] }>('/api/admin/email/log'),
  },
  media: {
    list:   () => get<{ media: MediaItem[] }>('/api/admin/media'),
    remove: (id: string) => del<void>(`/api/admin/media/${id}`),
  },
  logs: {
    list: (limit = 100, offset = 0) =>
      get<{ logs: AuditLogEntry[]; limit: number; offset: number }>(
        `/api/admin/logs?limit=${limit}&offset=${offset}`
      ),
  },
  errorLogs: {
    list: (limit = 50, offset = 0, site?: string) =>
      get<{ errorLogs: ErrorLogEntry[]; limit: number; offset: number }>(
        `/api/admin/error-logs?limit=${limit}&offset=${offset}${site ? `&site=${encodeURIComponent(site)}` : ''}`
      ),
  },
  sql: {
    run: (query: string, readOnly: boolean) =>
      post<SqlQueryResult>('/api/admin/sql', { query, readOnly }),
  },
  shortLinks: {
    list:   (contentItemId: string) =>
      get<{ shortLinks: ShortLink[] }>(`/api/admin/content/${contentItemId}/short-links`),
    create: (
      contentItemId: string,
      label: string,
      siteSlug?: string | null,
      previewMode?: ShortLinkPreviewMode,
    ) =>
      post<ShortLink>(`/api/admin/content/${contentItemId}/short-links`, { label, siteSlug, previewMode }),
    update: (contentItemId: string, shortLinkId: string, body: { previewMode: ShortLinkPreviewMode }) =>
      patch<ShortLink>(`/api/admin/content/${contentItemId}/short-links/${shortLinkId}`, body),
    preview: (contentItemId: string, shortLinkId: string, locale?: string) =>
      get<ShortLinkPreview>(
        `/api/admin/content/${contentItemId}/short-links/${shortLinkId}/preview`
          + (locale ? `?locale=${encodeURIComponent(locale)}` : ''),
      ),
    remove: (contentItemId: string, shortLinkId: string) =>
      del<void>(`/api/admin/content/${contentItemId}/short-links/${shortLinkId}`),
  },
  analytics: {
    // Statistics are stored in UTC; every bucketed endpoint gets the viewer's
    // timezone (`tz`) so days and hours are grouped and labelled in local time.
    lifetime: () => get<LifetimeAnalytics>('/api/admin/analytics/lifetime'),
    daily:    (days = 30) => get<DailyAnalytics>(`/api/admin/analytics/daily?days=${days}&${tzParam()}`),
    items:    (site?: string) =>
      get<ItemAnalytics>(`/api/admin/analytics/items${site ? `?site=${site}` : ''}`),
    overview: (period: Period = 'week', site?: string, startDate?: string) =>
      get<OverviewData>(`/api/admin/analytics/overview?period=${period}${site ? `&site=${site}` : ''}${startDate ? `&startDate=${startDate}` : ''}&${tzParam()}`),
    itemDaily: (itemId: string, site?: string) =>
      get<ItemDaily>(`/api/admin/analytics/items/${itemId}/daily?${site ? `site=${site}&` : ''}${tzParam()}`),
    sitesComparison: (period: Period, startDate?: string) =>
      get<SiteComparisonData>(`/api/admin/analytics/sites-comparison?period=${period}${startDate ? `&startDate=${startDate}` : ''}&${tzParam()}`),
    exportItemClicks: (itemId: string, title: string, site?: string) => {
      const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)
      const date = calendarDay()
      const params = `?${site ? `site=${encodeURIComponent(site)}&` : ''}${tzParam()}`
      return downloadFile(
        `/api/admin/analytics/items/${encodeURIComponent(itemId)}/export${params}`,
        `clickuri-${slug}-${date}.csv`
      )
    },
  },
  languages: {
    list:   () => get<{ languages: Language[] }>('/api/admin/languages'),
    create: (code: string, name: string) =>
      post<Language>('/api/admin/languages', { code, name }),
    update: (code: string, body: { name?: string; enabled?: boolean }) =>
      patch<Language>(`/api/admin/languages/${code}`, body),
    remove: (code: string) => del<void>(`/api/admin/languages/${code}`),
  },
  translations: {
    list:     () => get<{ keys: TranslationKey[] }>('/api/admin/translations'),
    bulkSave: (translations: Array<{ locale: string; key: string; value: string }>) =>
      put<{ ok: boolean }>('/api/admin/translations', { translations }),
    generate: (keys: Record<string, string>) =>
      post<{ generated: number }>('/api/admin/translations/generate', { keys }),
  },
}
