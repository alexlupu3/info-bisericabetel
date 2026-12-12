// /llms.txt (spec 02 FR-064(b)): an agent-oriented index of the hub pages, the event
// feeds and the public JSON API, following the llms.txt convention (H1, blockquote
// summary, H2 sections of link lines). Pure and deterministic — generated from the
// `sites`, enabled `languages` and published `series` rows. English: it targets agents.

import { absoluteUrl } from './public-url.js'

export interface LlmsTxtInput {
  baseUrl: string
  /** Sites ordered by slug (like GET /api/sites). */
  sites: Array<{ slug: string; name: string }>
  /** Enabled languages. */
  languages: Array<{ code: string; isDefault: boolean }>
  /** Published series, in display order (spec 10 FR-126); the section is omitted when empty. */
  series?: Array<{ slug: string; name: string }>
}

/**
 * An editor-controlled value on one line: control characters (newlines included)
 * become spaces and runs of whitespace collapse, so a site name cannot start a new
 * heading or link line in the document.
 */
function oneLine(text: string): string {
  return text.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim()
}

/** Link text inside `[...]`: one line, brackets escaped so a site name cannot break the Markdown link. */
function linkText(text: string): string {
  return oneLine(text).replace(/[\\[\]]/g, ch => `\\${ch}`)
}

/** "Series" section: each published series' page and feed (spec 10 FR-126); none when empty. */
function seriesSection(series: Array<{ slug: string; name: string }>, url: (path: string) => string): string[] {
  if (series.length === 0) return []
  return [
    '## Series',
    '',
    'A series groups the items of one ministry or recurring gathering across all sites.',
    '',
    ...series.map(s => {
      const page = `/serie/${encodeURIComponent(s.slug)}`
      return `- [${linkText(s.name)}](${url(page)}): upcoming events and other current items of ${oneLine(s.name)} (feed: ${url(`${page}/feed.xml`)})`
    }),
    '',
  ]
}

export function buildLlmsTxt(input: LlmsTxtInput): string {
  const url = (path: string) => absoluteUrl(path, input.baseUrl)
  const slugPath = (slug: string) => `/${encodeURIComponent(slug)}`
  const languages = [...input.languages].sort((a, b) =>
    a.isDefault === b.isDefault ? a.code.localeCompare(b.code) : a.isDefault ? -1 : 1)
  const codes = languages.map(l => (l.isDefault ? `${l.code} (default)` : l.code)).join(', ')

  return [
    '# Betel Info',
    '',
    '> Information hub of Biserica Betel, a multi-site church: current and upcoming events, announcements and useful links, filtered per site (location). Content is authored in Romanian; translations may exist for the languages listed below.',
    '',
    'Dates are calendar dates in Europe/Bucharest; `startTime`, when present, is local wall-clock time.',
    '',
    '## Current and upcoming events (RSS 2.0)',
    '',
    `- [All sites](${url('/feed.xml')}): every current or upcoming event that is not exclusive to a single site`,
    ...input.sites.map(s =>
      `- [${linkText(s.name)}](${url(`${slugPath(s.slug)}/feed.xml`)}): current and upcoming events for ${oneLine(s.name)}`),
    '',
    `Add \`?lang=<code>\` for a translation; available codes: ${codes || 'ro (default)'}.`,
    'Items carry `ev:startdate`, `ev:enddate`, `ev:location` and `betel:*` elements with ISO 8601 dates.',
    '',
    '## Hub pages',
    '',
    `- [All sites](${url('/')})`,
    ...input.sites.map(s => `- [${linkText(s.name)}](${url(slugPath(s.slug))})`),
    '',
    ...seriesSection(input.series ?? [], url),
    '## Public JSON API',
    '',
    `- [Sites](${url('/api/sites')}): \`{ sites: [{ slug, name, accent }] }\``,
    `- [Content](${url('/api/content')}?site=<slug>&locale=<code>): published, non-expired items in display order; \`data.startDate\` / \`data.endDate\` mark events`,
    `- [Languages](${url('/api/languages')}): enabled languages`,
    ...((input.series ?? []).length > 0
      ? [`- [Series](${url('/api/series')}): published series; \`/api/series/<slug>\` returns a series with its upcoming \`events\` and other \`items\``]
      : []),
    '',
  ].join('\n')
}
