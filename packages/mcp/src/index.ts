#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { toolContract, toolNames, type ToolHandlers, type ToolResult } from '@betel/shared/mcp-tools'
import { SERIES_ERRORS, validateItemSeriesIds, type AdminSeries } from '@betel/shared'

const apiUrl = (process.env.BETEL_API_URL || 'http://localhost:3100/api').replace(/\/$/, '')
const email = process.env.BETEL_EMAIL
const password = process.env.BETEL_PASSWORD

if (!email || !password) {
  process.stderr.write('BETEL_EMAIL and BETEL_PASSWORD env vars are required\n')
  process.exit(1)
}

let cachedToken: string | null = null
let loginPromise: Promise<string> | null = null

const fetchTimeoutMs = 15_000

function fetchWithTimeout(url: string, options: RequestInit = {}): Promise<Response> {
  return fetch(url, { ...options, signal: AbortSignal.timeout(fetchTimeoutMs) })
}

async function login(): Promise<string> {
  if (loginPromise) return loginPromise
  loginPromise = (async () => {
    const res = await fetchWithTimeout(`${apiUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // No refresh-token session: the access token is simply renewed by logging in again on 401.
      body: JSON.stringify({ email, password, session: false }),
    })
    if (!res.ok) {
      const body = await res.text()
      throw new Error(`Login failed (${res.status}): ${body}`)
    }
    const { token } = await res.json() as { token: string }
    cachedToken = token
    return token
  })().finally(() => { loginPromise = null })
  return loginPromise
}

async function apiFetch(path: string, options: RequestInit = {}): Promise<Response> {
  if (!cachedToken) await login()

  const doRequest = (tok: string) => fetchWithTimeout(`${apiUrl}${path}`, {
    ...options,
    headers: {
      // Only with a body: Fastify answers 400 to an empty body declared as JSON (publish calls).
      ...(options.body !== undefined && { 'Content-Type': 'application/json' }),
      ...options.headers,
      'Authorization': `Bearer ${tok}`,
    },
  })

  let res = await doRequest(cachedToken!)
  if (res.status === 401) {
    cachedToken = null
    await login()
    res = await doRequest(cachedToken!)
  }
  return res
}

async function apiFetchFormData(path: string, formData: FormData): Promise<Response> {
  if (!cachedToken) await login()

  const doRequest = (tok: string) => fetchWithTimeout(`${apiUrl}${path}`, {
    method: 'POST',
    body: formData,
    headers: { 'Authorization': `Bearer ${tok}` },
  })

  let res = await doRequest(cachedToken!)
  if (res.status === 401) {
    cachedToken = null
    await login()
    res = await doRequest(cachedToken!)
  }
  return res
}

async function jsonResponse(res: Response): Promise<{ ok: boolean; data: unknown }> {
  try {
    const data = await res.json()
    return { ok: res.ok, data }
  } catch {
    const text = await res.text().catch(() => '')
    return { ok: res.ok, data: text || null }
  }
}

// ──────────────────────────────────────────────────────────────
// Tool handlers — schemas and descriptions come from the shared contract
// (@betel/shared/mcp-tools, ADR-024); every handler calls the REST API.
// ──────────────────────────────────────────────────────────────

function text(value: string, isError = false): ToolResult {
  return { ...(isError && { isError: true }), content: [{ type: 'text', text: value }] }
}

function errorText(prefix: string, data: unknown): ToolResult {
  return text(`${prefix}: ${JSON.stringify(data)}`, true)
}

// Query string from tool arguments, skipping undefined values.
function query(params: Record<string, string | number | boolean | undefined>): string {
  const qs = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v !== undefined) qs.set(k, String(v))
  const s = qs.toString()
  return s ? `?${s}` : ''
}

// Spec 05 tools: the REST body is the tool output, untouched; a REST `{ error }` is the
// tool error text verbatim, so messages match the remote surface (§6.8).
async function passThrough(res: Response): Promise<ToolResult> {
  const { ok, data } = await jsonResponse(res)
  if (ok) return text(JSON.stringify(data, null, 2))
  const message = data && typeof data === 'object' && typeof (data as { error?: unknown }).error === 'string'
    ? (data as { error: string }).error
    : `Error: ${res.status} ${typeof data === 'string' ? data : JSON.stringify(data)}`
  return text(message, true)
}

// ── Series (spec 10 FR-127) ─────────────────────────────────────
// The remote surface resolves slugs in services/series.ts; here the authenticated admin
// list does it, with the same error messages, before the content REST call gets seriesIds.

async function fetchAdminSeries(): Promise<{ ok: true; series: AdminSeries[] } | { ok: false; result: ToolResult }> {
  const res = await apiFetch('/admin/series')
  const { ok, data } = await jsonResponse(res)
  if (!ok) return { ok: false, result: errorText('Error', data) }
  return { ok: true, series: ((data as { series?: AdminSeries[] }).series ?? []) }
}

/** Slugs → ids: duplicates collapse; more than two or an unknown slug is an error (FR-118). */
async function resolveSeriesSlugs(slugs: string[]): Promise<{ ok: true; ids: string[] } | { ok: false; result: ToolResult }> {
  const distinct = [...new Set(slugs)]
  const shapeError = validateItemSeriesIds(distinct)
  if (shapeError) return { ok: false, result: text(shapeError, true) }
  if (distinct.length === 0) return { ok: true, ids: [] }
  const listed = await fetchAdminSeries()
  if (!listed.ok) return listed
  const bySlug = new Map(listed.series.map(s => [s.slug, s.id]))
  if (!distinct.every(s => bySlug.has(s))) return { ok: false, result: text(SERIES_ERRORS.unknownSeries, true) }
  return { ok: true, ids: distinct.map(s => bySlug.get(s)!) }
}

const handlers: ToolHandlers = {
  list_sites: async () => {
    const res = await apiFetch('/sites')
    const { ok, data } = await jsonResponse(res)
    if (!ok) return errorText('Error', data)
    return text(JSON.stringify(data, null, 2))
  },

  list_groups: async () => {
    const res = await apiFetch('/admin/groups')
    const { ok, data } = await jsonResponse(res)
    if (!ok) return errorText('Error', data)
    return text(JSON.stringify(data, null, 2))
  },

  // Series tools (FR-127, FR-134): REST pass-throughs, so output and errors match the remote surface.
  list_series: async () => passThrough(await apiFetch('/admin/series')),

  create_series: async (args) =>
    passThrough(await apiFetch('/admin/series', { method: 'POST', body: JSON.stringify(args) })),

  update_series: async ({ id, ...fields }) =>
    passThrough(await apiFetch(`/admin/series/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(fields) })),

  publish_series: async ({ id }) =>
    passThrough(await apiFetch(`/admin/series/${encodeURIComponent(id)}/publish`, { method: 'POST' })),

  unpublish_series: async ({ id }) =>
    passThrough(await apiFetch(`/admin/series/${encodeURIComponent(id)}/unpublish`, { method: 'POST' })),

  list_series_translations: async ({ id }) =>
    passThrough(await apiFetch(`/admin/series/${encodeURIComponent(id)}/translations`)),

  update_series_translation: async ({ id, locale, ...fields }) =>
    passThrough(await apiFetch(`/admin/series/${encodeURIComponent(id)}/translations/${encodeURIComponent(locale)}`, {
      method: 'PATCH',
      body: JSON.stringify(fields),
    })),

  list_media: async () => {
    const res = await apiFetch('/admin/media')
    const { ok, data } = await jsonResponse(res)
    if (!ok) return errorText('Error', data)
    return text(JSON.stringify(data, null, 2))
  },

  upload_media: async ({ imageData, filename, mimeType }) => {
    const resolvedMime = mimeType ?? 'image/jpeg'
    if (!resolvedMime.startsWith('image/')) {
      return text(`Unsupported mimeType "${resolvedMime}". Only image/* types are accepted.`, true)
    }
    const buffer = Buffer.from(imageData, 'base64')
    const blob = new Blob([buffer], { type: resolvedMime })
    const formData = new FormData()
    const mimeExtMap: Record<string, string> = {
      'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif',
      'image/webp': 'webp', 'image/avif': 'avif', 'image/tiff': 'tiff',
    }
    const ext = mimeExtMap[resolvedMime] ?? resolvedMime.split('/')[1] ?? 'bin'
    const uploadFilename = filename ?? `upload.${ext}`
    formData.append('file', blob, uploadFilename)

    const res = await apiFetchFormData('/admin/media', formData)
    const { ok, data } = await jsonResponse(res)
    if (!ok) return errorText('Error uploading media', data)
    return text(`Media uploaded:\n${JSON.stringify(data, null, 2)}`)
  },

  list_cards: async () => {
    const res = await apiFetch('/admin/content')
    const { ok, data } = await jsonResponse(res) as { ok: boolean; data: { items?: unknown[] } }
    if (!ok) return errorText('Error', data)
    const listed = await fetchAdminSeries()
    if (!listed.ok) return listed.result
    // seriesIds → slugs, in the admin list's order (series name), as on the remote surface.
    const order = new Map(listed.series.map((s, i) => [s.id, i]))
    const slugOf = new Map(listed.series.map(s => [s.id, s.slug]))
    const cards = (data.items ?? []).filter((i: any) => i.type === 'card').map((i: any) => {
      const { seriesIds = [], ...rest } = i as { seriesIds?: string[] }
      const series = [...seriesIds]
        .filter(id => slugOf.has(id))
        .sort((a, b) => order.get(a)! - order.get(b)!)
        .map(id => slugOf.get(id)!)
      return { ...rest, series }
    })
    return text(JSON.stringify(cards, null, 2))
  },

  create_card: async ({ title, description, thumbnail, startDate, endDate, startTime, location, link, cta, sites, exclusiveSite, groupId, series }) => {
    let seriesIds: string[] | undefined
    if (series !== undefined) {
      const resolved = await resolveSeriesSlugs(series)
      if (!resolved.ok) return resolved.result
      seriesIds = resolved.ids
    }
    const body = {
      type: 'card',
      sites: sites ?? [],
      exclusiveSite: exclusiveSite ?? null,
      groupId: groupId ?? null,
      ...(seriesIds !== undefined && { seriesIds }),
      data: {
        title,
        ...(description !== undefined && { description }),
        ...(thumbnail !== undefined && { thumbnail }),
        ...(startDate !== undefined && { startDate }),
        ...(endDate !== undefined && { endDate }),
        ...(startTime !== undefined && { startTime }),
        ...(location !== undefined && { location }),
        ...(link !== undefined && { link }),
        ...(cta !== undefined && { cta }),
      },
    }

    const res = await apiFetch('/admin/content', {
      method: 'POST',
      body: JSON.stringify(body),
    })
    const { ok, data } = await jsonResponse(res)
    if (!ok) return errorText('Error creating card', data)
    return text(`Card created (draft):\n${JSON.stringify(data, null, 2)}`)
  },

  update_card: async ({ id, title, description, thumbnail, startDate, endDate, startTime, location, link, cta, sites, exclusiveSite, series }) => {
    const dataFields: Record<string, unknown> = {}
    if (title !== undefined) dataFields.title = title
    if (description !== undefined) dataFields.description = description
    if (thumbnail !== undefined) dataFields.thumbnail = thumbnail
    if (startDate !== undefined) dataFields.startDate = startDate
    if (endDate !== undefined) dataFields.endDate = endDate
    if (startTime !== undefined) dataFields.startTime = startTime // null clears it on the API
    if (location !== undefined) dataFields.location = location // null clears it; the API validates it
    if (link !== undefined) dataFields.link = link
    if (cta !== undefined) dataFields.cta = cta

    const body: Record<string, unknown> = {}
    if (Object.keys(dataFields).length > 0) body.data = dataFields
    if (sites !== undefined) body.sites = sites
    if (exclusiveSite !== undefined) body.exclusiveSite = exclusiveSite
    if (series !== undefined) {
      const resolved = await resolveSeriesSlugs(series)
      if (!resolved.ok) return resolved.result
      body.seriesIds = resolved.ids
    }

    const res = await apiFetch(`/admin/content/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    })
    const { ok, data } = await jsonResponse(res)
    if (!ok) return errorText('Error updating card', data)
    return text(`Card updated:\n${JSON.stringify(data, null, 2)}`)
  },

  publish_card: async ({ id }) => {
    const res = await apiFetch(`/admin/content/${id}/publish`, { method: 'POST' })
    const { ok, data } = await jsonResponse(res)
    if (!ok) return errorText('Error publishing card', data)
    return text(`Card published:\n${JSON.stringify(data, null, 2)}`)
  },

  // ── Analytics and short links (spec 05): REST pass-throughs ──

  get_analytics_overview: async ({ from, to, tz, site, granularity, compare }) =>
    passThrough(await apiFetch(`/admin/analytics/range${query({ from, to, tz, site, granularity, compare })}`)),

  get_item_stats: async ({ itemId, from, to, tz, site, granularity, compare }) =>
    passThrough(await apiFetch(`/admin/analytics/items/${encodeURIComponent(itemId)}/stats${query({ from, to, tz, site, granularity, compare })}`)),

  get_top_items: async ({ from, to, tz, site, type, limit }) =>
    passThrough(await apiFetch(`/admin/analytics/top-items${query({ from, to, tz, site, type, limit })}`)),

  get_short_link_stats: async ({ code, itemId, from, to, tz, granularity }) =>
    passThrough(await apiFetch(`/admin/analytics/short-links${query({ code, itemId, from, to, tz, granularity })}`)),

  create_short_link: async ({ itemId, label, siteSlug, previewMode }) =>
    passThrough(await apiFetch(`/admin/content/${encodeURIComponent(itemId)}/short-links`, {
      method: 'POST',
      body: JSON.stringify({ label, siteSlug: siteSlug ?? null, previewMode }),
    })),

  list_short_links: async ({ itemId, site, limit }) =>
    passThrough(await apiFetch(`/admin/short-links${query({ itemId, site, limit })}`)),
}

// ──────────────────────────────────────────────────────────────
// Server
// ──────────────────────────────────────────────────────────────

const server = new McpServer({
  name: 'betel-mcp',
  version: '1.0.0',
})

// A tool exists on both surfaces or on neither: register every contract entry (ADR-024).
for (const name of toolNames) {
  const tool = toolContract[name]
  server.registerTool(
    name,
    { description: tool.description, inputSchema: tool.input, annotations: tool.annotations },
    handlers[name] as never,
  )
}

// ──────────────────────────────────────────────────────────────
// Start
// ──────────────────────────────────────────────────────────────

const transport = new StdioServerTransport()
await server.connect(transport)
