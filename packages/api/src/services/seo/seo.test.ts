import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Language, PublicSeries } from '@betel/shared'
import { readSeoConfig } from './organization.js'
import { buildPageModel, groupFeed, type FeedItem, type PublicSite } from './page-model.js'
import { buildStructuredData } from './structured-data.js'
import { renderHead } from './render-head.js'
import { renderSnapshot } from './render-snapshot.js'
import { parseTemplate } from './template.js'
import { initialData, renderPage } from './render-page.js'
import { registerHeadTags } from './head-tags.js'
import { serializeJsonForScript, escapeHtml } from './escape.js'
import { sitemapEntries, sitemapXml } from './sitemap.js'

const BASE = 'https://hub.test'
const config = readSeoConfig({})
const languages: Language[] = [
  { code: 'ro', name: 'Română', isDefault: true, enabled: true },
  { code: 'en', name: 'English', isDefault: false, enabled: true },
]
const sites: PublicSite[] = [
  { slug: 'centru', name: 'Centru', accent: '#f60', address: 'Str. Centrală 1, Cluj-Napoca' },
  {
    slug: 'vest', name: 'Vest', accent: '#a03', address: null,
    streetAddress: 'Str. Vestului 2', postalCode: '400100', addressLocality: 'Cluj-Napoca',
    latitude: 46.77, longitude: 23.59, telephone: '+40 700 000 000',
  },
]

function item(id: string, over: Partial<FeedItem> & { data?: Record<string, unknown> } = {}): FeedItem {
  return {
    id, type: 'card', state: 'published', sites: [], exclusiveSite: null, orderPosition: 0,
    groupId: null, groupTitle: null, expiresAt: null, createdAt: '2026-10-01T00:00:00Z',
    updatedAt: '2026-10-02T10:00:00Z', ...over, data: { title: `Item ${id}`, ...(over.data ?? {}) },
  }
}

const UUID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

function graphTypes(doc: Record<string, unknown> | null): string[] {
  return ((doc?.['@graph'] as Array<Record<string, unknown>>) ?? []).map(n => String(n['@type']))
}

test('hub page: WebSite, Organization, one Church per site; ItemList only with ≥3 eligible events', () => {
  const items = [
    item(UUID(1), { exclusiveSite: 'centru', data: { startDate: '2099-01-03' } }),
    item(UUID(2), { sites: ['vest'], data: { startDate: '2099-01-01', startTime: '18:00' } }),
    item(UUID(3), { data: { startDate: '2099-01-02' } }), // all sites → no single place → not an event
    item(UUID(4), { type: 'richtext', exclusiveSite: 'centru', data: { body: 'x', startDate: '2099-01-02' } }),
  ]
  let model = buildPageModel({ kind: 'hub', path: '/', baseUrl: BASE, config, sites, languages, items })
  assert.deepEqual(model.events.map(e => e.item.id), [UUID(2), UUID(1)])
  assert.deepEqual(graphTypes(buildStructuredData(model)), ['WebSite', 'Organization', 'Church', 'Church'])

  items.push(item(UUID(5), { sites: ['centru'], data: { startDate: '2099-01-05' } }))
  model = buildPageModel({ kind: 'hub', path: '/', baseUrl: BASE, config, sites, languages, items })
  const doc = buildStructuredData(model)!
  assert.deepEqual(graphTypes(doc), ['WebSite', 'Organization', 'Church', 'Church', 'ItemList'])
  const list = (doc['@graph'] as any[])[4]
  assert.equal(list.itemListElement.length, 3)
  assert.equal(list.itemListElement[0].url, `${BASE}/i/${UUID(2)}`)
  assert.equal(list.itemListElement[0].position, 1)
})

test('Church: geo and telephone only when present; address from structured fields or free text', () => {
  const model = buildPageModel({ kind: 'hub', path: '/', baseUrl: BASE, config, sites, languages, items: [] })
  const [, , centru, vest] = buildStructuredData(model)!['@graph'] as any[]
  assert.equal(centru['@id'], `${BASE}/centru#place`)
  assert.equal(centru.address.streetAddress, 'Str. Centrală 1, Cluj-Napoca')
  assert.equal(centru.address.addressCountry, 'RO')
  assert.equal(centru.geo, undefined)
  assert.equal(centru.telephone, undefined)
  assert.equal(vest.address.postalCode, '400100')
  assert.equal(vest.geo.latitude, 46.77)
  assert.equal(vest.telephone, '+40 700 000 000')
  // ... and the snapshot renders what the markup claims
  const html = renderSnapshot(model)
  assert.match(html, /Str\. Vestului 2, 400100 Cluj-Napoca/)
  assert.match(html, /href="tel:\+40700000000"/)
  assert.match(html, /maps\/search\/\?api=1&amp;query=46\.77,23\.59/)
})

test('item page: Event with Bucharest offset, Place from the resolved site, Church inline', () => {
  const it = item(UUID(7), {
    exclusiveSite: 'centru',
    data: { title: 'Concert', description: '**Seară** de [laudă](https://x)', startDate: '2099-11-14', startTime: '18:00', thumbnail: '/uploads/a.jpg' },
  })
  const model = buildPageModel({ kind: 'item', path: `/i/${UUID(7)}`, baseUrl: BASE, config, sites, languages, item: it })
  const graph = buildStructuredData(model)!['@graph'] as any[]
  assert.deepEqual(graph.map(n => n['@type']), ['WebPage', 'Event', 'Church'])
  const event = graph[1]
  assert.equal(event.startDate, '2099-11-14T18:00:00+02:00')
  assert.equal(event.description, 'Seară de laudă')
  assert.deepEqual(event.image, [`${BASE}/uploads/a.jpg`])
  assert.equal(event.url, `${BASE}/i/${UUID(7)}`)
  assert.equal(event.location['@type'], 'Place')
  assert.equal(event.location.name, 'Centru')
  assert.equal(event.location.containedInPlace['@id'], `${BASE}/centru#place`)
  assert.equal(graph[0].mainEntity['@id'], event['@id'])

  const head = renderHead(model)
  assert.equal(head.title, 'Concert – Centru')
  assert.match(head.tags, /<link rel="canonical" href="https:\/\/hub\.test\/i\/00000000-0000-4000-8000-000000000007">/)
  assert.match(head.tags, /property="og:type" content="article"/)
  assert.match(head.tags, /property="og:image" content="https:\/\/hub\.test\/uploads\/a\.jpg"/)
  assert.match(head.tags, /name="twitter:card" content="summary_large_image"/)
})

test('item page og:image: share derivative when resolved, original image otherwise', () => {
  const it = item(UUID(10), { data: { title: 'Afiș', thumbnail: `/uploads/${UUID(11)}.webp` } })
  const withShare = renderHead(buildPageModel({
    kind: 'item', path: `/i/${UUID(10)}`, baseUrl: BASE, config, sites, languages, item: it,
    shareImage: { name: `${UUID(11)}.v2.jpg`, width: 849, height: 1200 },
  }))
  assert.match(withShare.tags, new RegExp(`property="og:image" content="https://hub\\.test/uploads/og/${UUID(11)}\\.v2\\.jpg"`))
  assert.match(withShare.tags, /property="og:image:type" content="image\/jpeg"/)
  assert.match(withShare.tags, /property="og:image:width" content="849"/)
  assert.match(withShare.tags, /property="og:image:height" content="1200"/)
  assert.match(withShare.tags, /name="twitter:card" content="summary_large_image"/)

  const without = renderHead(buildPageModel({ kind: 'item', path: `/i/${UUID(10)}`, baseUrl: BASE, config, sites, languages, item: it }))
  assert.match(without.tags, new RegExp(`property="og:image" content="https://hub\\.test/uploads/${UUID(11)}\\.webp"`))
  assert.doesNotMatch(without.tags, /og:image:(type|width)/)

  // Hub and site pages never carry a share derivative: the logo stays.
  const hub = buildPageModel({ kind: 'hub', path: '/', baseUrl: BASE, config, sites, languages, items: [], shareImage: { name: 'x.jpg', width: 1, height: 1 } })
  assert.equal(hub.shareImage, null)
})

test('item without a resolvable site is not an Event; multi-day events use date-only startDate', () => {
  const noSite = buildPageModel({ kind: 'item', path: '/i/x', baseUrl: BASE, config, sites, languages, item: item(UUID(8), { data: { startDate: '2099-01-01' } }) })
  assert.deepEqual(graphTypes(buildStructuredData(noSite)), ['WebPage'])
  const multi = buildPageModel({
    kind: 'item', path: '/i/y', baseUrl: BASE, config, sites, languages,
    item: item(UUID(9), { sites: ['vest'], data: { startDate: '2099-01-01', endDate: '2099-01-03', startTime: '18:00' } }),
  })
  const event = (buildStructuredData(multi)!['@graph'] as any[])[1]
  assert.equal(event.startDate, '2099-01-01')
  assert.equal(event.endDate, '2099-01-03')
})

test('404 model: noindex, no canonical, no JSON-LD', () => {
  const model = buildPageModel({ kind: 'not-found', path: '/nope', baseUrl: BASE, config, sites, languages })
  assert.equal(model.status, 404)
  const head = renderHead(model)
  assert.match(head.tags, /<meta name="robots" content="noindex">/)
  assert.doesNotMatch(head.tags, /canonical/)
  assert.doesNotMatch(head.tags, /ld\+json/)
  assert.equal(buildPageModel({ kind: 'gone', path: '/i/z', baseUrl: BASE, config, sites, languages }).status, 410)
})

test('hub and site titles/descriptions follow the shared rules', () => {
  const hub = renderHead(buildPageModel({ kind: 'hub', path: '/', baseUrl: BASE, config, sites, languages, items: [] }))
  assert.equal(hub.title, 'Betel Info – Biserica Baptistă Betel')
  assert.match(hub.tags, /Locații: Centru, Vest\./)
  const site = renderHead(buildPageModel({ kind: 'site', siteSlug: 'centru', path: '/centru', baseUrl: BASE, config, sites, languages, items: [] }))
  assert.equal(site.title, 'Centru – Biserica Baptistă Betel')
  assert.match(site.tags, /Locația Centru, Str\. Centrală 1, Cluj-Napoca\./)
  assert.match(site.tags, /property="og:image:width" content="512"/)
})

test('escaping: database text can neither break HTML nor close the JSON-LD script', () => {
  const evil = '</script><img src=x onerror=alert(1)>'
  const it = item(UUID(10), { exclusiveSite: 'centru', data: { title: evil, startDate: '2099-01-01', description: evil } })
  const model = buildPageModel({ kind: 'hub', path: '/', baseUrl: BASE, config, sites, languages, items: [it] })
  const template = parseTemplate('<!doctype html><html lang="ro"><head><title>Betel Info</title></head><body><div id="root"></div></body></html>')
  const html = renderPage(model, template)
  assert.equal(html.match(/<\/script>/g)?.length, 2) // JSON-LD + inline data, nothing else
  assert.doesNotMatch(html, /<img src=x/)
  assert.match(html, /&lt;\/script&gt;&lt;img src=x onerror=alert\(1\)&gt;/)
  const data = html.match(/<script id="betel-initial-data" type="application\/json">([\s\S]*?)<\/script>/)![1]
  assert.equal(JSON.parse(data).content.items[0].data.title, evil)
  assert.equal(serializeJsonForScript(' <&>'), '"\\u2028\\u003c\\u0026\\u003e"')
  assert.equal(escapeHtml(`"'&`), '&quot;&#39;&amp;')
})

test('template: replaces title and lang, injects head tags, snapshot and inline data; missing anchors fail', () => {
  const template = parseTemplate('<html lang="xx"><head><title>Old</title></head><body><div id="root"></div></body></html>')
  const out = template.render({ lang: 'ro', title: 'A & B', headTags: '<meta name="x">', snapshot: '<p>s</p>', initialData: { a: 1 } })
  assert.match(out, /<html lang="ro">/)
  assert.match(out, /<title>A &amp; B<\/title>/)
  assert.match(out, /<meta name="x">\n {2}<\/head>/)
  assert.match(out, /<div id="root"><p>s<\/p><\/div>/)
  assert.match(out, /<script id="betel-initial-data" type="application\/json">\{"a":1\}<\/script>/)
  assert.throws(() => parseTemplate('<html lang="ro"><head></head><body><div id="root"></div></body></html>'), /<title>/)
})

test('registerHeadTags contributes tags; a failing contributor is skipped', () => {
  const off1 = registerHeadTags(page => page.kind === 'site' ? [`<link rel="alternate" href="/${page.site!.slug}/feed.xml">`] : [])
  const off2 = registerHeadTags(() => { throw new Error('boom') })
  const origError = console.error
  console.error = () => {}
  try {
    const head = renderHead(buildPageModel({ kind: 'site', siteSlug: 'vest', path: '/vest', baseUrl: BASE, config, sites, languages, items: [] }))
    assert.match(head.tags, /<link rel="alternate" href="\/vest\/feed\.xml">/)
  } finally {
    console.error = origError
    off1()
    off2()
  }
})

test('snapshot: one h1, group titles h2 and items h3, root items h2, first image eager', () => {
  const items = [
    item(UUID(11), { data: { thumbnail: '/uploads/1.jpg', startDate: '2099-03-01' } }),
    item(UUID(12), { groupId: 'g', groupTitle: 'Grup', data: { thumbnail: '/uploads/2.jpg' } }),
    item(UUID(13), { type: 'poster', groupId: 'g', groupTitle: 'Grup', data: { imageUrl: '/uploads/3.jpg', alt: 'Afiș' } }),
  ]
  const model = buildPageModel({ kind: 'hub', path: '/', baseUrl: BASE, config, sites, languages, items })
  assert.equal(groupFeed(items).length, 2)
  const html = renderSnapshot(model)
  assert.equal(html.match(/<h1/g)?.length, 1)
  assert.match(html, /<h2 [^>]*>Item 00000000-0000-4000-8000-000000000011<\/h2>/)
  assert.match(html, /<h2 [^>]*>Grup <span class="betel-group-count">· 2<\/span><\/h2>/)
  // A group of 2 never collapses (FR-096): no hand markup, no button.
  assert.doesNotMatch(html, /data-preview=|data-slot=|data-hand-expand|aria-expanded/)
  assert.match(html, /<h3 [^>]*>Item 00000000-0000-4000-8000-000000000012<\/h3>/)
  assert.match(html, /<time datetime="2099-03-01">/)
  assert.match(html, /src="\/uploads\/1\.jpg" alt="" width="1600" height="900" fetchpriority="high"/)
  assert.match(html, /src="\/uploads\/2\.jpg" alt="" width="1600" height="900" loading="lazy"/)
  assert.match(html, /alt="Afiș"/)
})

test('snapshot: a group of 4+ prints the collapsed hand (spec 08, FR-096 – FR-102)', () => {
  const g = { groupId: 'g', groupTitle: 'Evenimente' }
  const items = [
    item(UUID(21), { ...g, data: { title: 'A', thumbnail: '/uploads/a.jpg', startDate: '2099-03-01', link: 'https://a.example' } }),
    item(UUID(22), { ...g, data: { title: 'B', startDate: '2099-03-02', link: 'https://b.example' } }),
    item(UUID(23), { ...g, data: { title: 'C' } }),
    item(UUID(24), { ...g, pinnedInGroup: true, data: { title: 'D', link: 'https://d.example' } }),
  ]
  const html = renderSnapshot(buildPageModel({ kind: 'hub', path: '/', baseUrl: BASE, config, sites, languages, items }))
  assert.match(html, /<section aria-labelledby="group-g-title" id="evenimente" data-preview="hand"/)
  assert.match(html, /Evenimente <span class="betel-group-count">· 4<\/span><\/h2>/)
  // Pinned D is the top tile, A is behind it; B and C have no slot.
  const list = html.slice(html.indexOf('<ul id="group-g-items"'), html.indexOf('</ul>', html.indexOf('group-g-items')))
  assert.equal(list.match(/<li[ >]/g)?.length, 4)
  assert.deepEqual([...html.matchAll(/<li data-slot="(\d)"/g)].map(m => m[1]), ['1', '0'])
  // Back tile (A): aria-hidden, no tab stop on its link, pointer-only overlay.
  assert.match(html, /<li data-slot="1" aria-hidden="true"><article[^]*?<a href="https:\/\/a\.example" target="_blank" rel="noopener noreferrer" tabindex="-1" class="betel-stretched-link"/)
  assert.match(html, /<li data-slot="0"><article[^]*?<a href="https:\/\/d\.example" target="_blank" rel="noopener noreferrer" class="betel-stretched-link"/)
  assert.equal(html.match(/<span data-hand-expand aria-hidden="true"><\/span>/g)?.length, 1)
  // B and C (next in the deck order) lie under the back tile with their edge showing (depth 1
  // and 2), hidden from keyboard and screen readers.
  assert.match(html, /<li data-under="next" data-depth="1" aria-hidden="true"><article[^]*?<a href="https:\/\/b\.example" target="_blank" rel="noopener noreferrer" tabindex="-1" class="betel-stretched-link"/)
  assert.match(html, /<li data-under="next" data-depth="2" aria-hidden="true"><article/)
  assert.equal(html.match(/data-under=/g)?.length, 2)
  assert.equal(html.match(/data-depth=/g)?.length, 2)
  // Every item of the group is printed as a tile: B has no thumbnail, so it gets the date
  // cover (shown only in the deck); A has one, so no date mark on its image.
  assert.match(html, /<div data-tile="cover" aria-hidden="true" hidden(?: style="--tile-tint:#[0-9a-fA-F]+")?><span class="betel-title-bold">2<\/span><span class="betel-title-condensed">[^<.]+<\/span><\/div>/)
  assert.doesNotMatch(html, /data-tile="index"/)
  // The deck position starts at 1.
  assert.match(html, /<span class="betel-deck-count sm:hidden" aria-hidden="true" data-testid="deck-count">1 \/ 4<\/span>/)
  assert.match(html, /<button type="button" class="betel-hand-button" aria-expanded="false" aria-controls="group-g-items">Vezi toate · 4<\/button>/)
})

test('snapshot: a group that opted out of the preview stays a plain list', () => {
  const g = { groupId: 'g', groupTitle: 'Evenimente', groupPreview: false }
  const items = [21, 22, 23, 24].map(n => item(UUID(n), { ...g, data: { title: `T${n}` } }))
  const html = renderSnapshot(buildPageModel({ kind: 'hub', path: '/', baseUrl: BASE, config, sites, languages, items }))
  assert.match(html, /<section aria-labelledby="group-g-title" id="evenimente" class="relative">/)
  assert.doesNotMatch(html, /data-slot=|data-preview="hand"|betel-hand-button|deck-count/)
  assert.match(html, /Evenimente <span class="betel-group-count">· 4<\/span>/)
})

test('sitemap: hub, site pages and each visible item once, lastmod from updatedAt', () => {
  const a = { id: 'a', updatedAt: '2026-10-05T10:00:00Z' }
  const b = { id: 'b', updatedAt: '2026-10-07T10:00:00Z' }
  const entries = sitemapEntries([a], [{ slug: 'centru', items: [a, b] }, { slug: 'vest', items: [] }])
  assert.deepEqual(entries, [
    { path: '/', lastmod: '2026-10-05' },
    { path: '/centru', lastmod: '2026-10-07' },
    { path: '/vest', lastmod: null },
    { path: '/i/a', lastmod: '2026-10-05' },
    { path: '/i/b', lastmod: '2026-10-07' },
  ])
  const xml = sitemapXml(entries)
  assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>/)
  assert.match(xml, /<url><loc>http[^<]+\/i\/b<\/loc><lastmod>2026-10-07<\/lastmod><\/url>/)
})

test('sitemap: one entry per published series, lastmod = newest of the series and its items (spec 10)', () => {
  const a = { id: 'a', updatedAt: '2026-10-05T10:00:00Z' }
  const x = { id: 'x', updatedAt: '2026-10-09T10:00:00Z' }
  const entries = sitemapEntries([a], [], [
    { slug: 'girls-gathering', updatedAt: '2026-10-01T10:00:00Z', items: [a, x] },
    { slug: 'mom-to-mom', updatedAt: '2026-10-08T10:00:00Z', items: [a] },
    { slug: 'el-betel', updatedAt: new Date('2026-10-03T10:00:00Z'), items: [] },
  ])
  assert.deepEqual(entries, [
    { path: '/', lastmod: '2026-10-05' },
    { path: '/serie/girls-gathering', lastmod: '2026-10-09' },
    { path: '/serie/mom-to-mom', lastmod: '2026-10-08' },
    { path: '/serie/el-betel', lastmod: '2026-10-03' },
    { path: '/i/a', lastmod: '2026-10-05' },
    { path: '/i/x', lastmod: '2026-10-09' },
  ])
})

// ── Spec 10: series pages ────────────────────────────────────────

const SERIES = {
  slug: 'girls-gathering', name: 'Girls Gathering', description: 'Seri pentru **fete**.\nVino și tu.',
  coverImage: null, coverWidth: null, coverHeight: null, coverTransparent: false, theme: null,
  link: 'https://chat.whatsapp.com/abc', ctaText: null,
}
const SERIES_NAMES = { 'girls-gathering': 'Girls Gathering', 'fiicele-sarei': 'Fiicele Sarei', draft: undefined as never }

function seriesModel(events: FeedItem[], items: FeedItem[], featured: FeedItem[] = [], extra: Partial<PublicSeries> = {}) {
  return buildPageModel({
    kind: 'series', path: '/serie/girls-gathering', baseUrl: BASE, config, sites, languages,
    series: { ...SERIES, ...extra }, seriesContent: { events, featured, items }, seriesNames: { 'girls-gathering': 'Girls Gathering', 'fiicele-sarei': 'Fiicele Sarei' },
  })
}

test('series page: EventSeries with eligible subEvents only, Church of each event site, footer addresses', () => {
  void SERIES_NAMES
  const events = [
    item(UUID(1), { exclusiveSite: 'vest', series: ['girls-gathering'], data: { startDate: '2099-02-01', startTime: '19:00' } }),
    item(UUID(2), { series: ['girls-gathering'], data: { startDate: '2099-02-03' } }), // no single site → no Event
  ]
  const others = [item(UUID(3), { type: 'poster', series: ['girls-gathering', 'fiicele-sarei'], sites: ['centru'], data: { imageUrl: '/uploads/a.jpg', alt: 'Afiș' } })]
  const model = seriesModel(events, others)
  assert.equal(model.status, 200)
  assert.deepEqual(model.items.map(i => i.id), [UUID(1), UUID(2), UUID(3)])
  const doc = buildStructuredData(model)!
  assert.deepEqual(graphTypes(doc), ['WebPage', 'EventSeries', 'Church'])
  const node = (doc['@graph'] as any[])[1]
  assert.equal(node['@id'], `${BASE}/serie/girls-gathering#series`)
  assert.equal(node.description, 'Seri pentru fete. Vino și tu.')
  assert.equal(node.organizer['@id'], `${BASE}/#organization`)
  assert.deepEqual(node.subEvent.map((e: any) => e['@id']), [`${BASE}/i/${UUID(1)}#event`])
  assert.equal(node.subEvent[0].superEvent, undefined)

  const html = renderSnapshot(model)
  assert.match(html, /data-testid="series-upcoming"/)
  assert.match(html, /data-testid="series-more"/)
  assert.doesNotMatch(html, /data-testid="series-empty"/)
  // No hero: the series name is the page's only <h1>; the brand signs off above the footer.
  assert.equal(html.match(/<h1/g)?.length, 1)
  assert.match(html, /<h1[^>]*data-testid="series-name">Girls Gathering<\/h1>/)
  assert.ok(html.indexOf('data-testid="series-nav"') < html.indexOf('data-testid="series-header"'))
  assert.ok(html.indexOf('data-testid="brand-signoff"') > html.indexOf('</main>'))
  assert.ok(html.indexOf('data-testid="brand-signoff"') < html.indexOf('<footer'))
  // The page's own series is left out of its items; the other one stays, linked.
  assert.doesNotMatch(html, /href="\/serie\/girls-gathering"/)
  assert.match(html, /<a href="\/serie\/fiicele-sarei" class="betel-series-name betel-series-link">Fiicele Sarei<\/a>/)
  // Resolved site labels: the exclusive site and the single sites[] entry; the footer shows the Event's site.
  assert.match(html, /data-collar="both"/)
  assert.match(html, /<footer[^]*Vest[^]*<\/footer>/)
  assert.doesNotMatch(html.slice(html.indexOf('<footer')), />Centru</)

  const head = renderHead(model)
  assert.equal(head.title, `Girls Gathering – ${config.orgName}`)
  assert.match(head.tags, /<meta name="description" content="Seri pentru fete\. Vino și tu\.">/)
  assert.match(head.tags, /<link rel="canonical" href="https:\/\/hub\.test\/serie\/girls-gathering">/)
  assert.doesNotMatch(head.tags, /noindex/)
})

test('series page: empty state, meta fallback, sections omitted; unknown series is a 404 with series wording', () => {
  const model = buildPageModel({
    kind: 'series', path: '/serie/girls-gathering', baseUrl: BASE, config, sites, languages,
    series: { ...SERIES, description: '' }, seriesContent: { events: [], featured: [], items: [] },
  })
  const html = renderSnapshot(model)
  assert.match(html, /data-testid="series-empty"/)
  assert.doesNotMatch(html, /series-upcoming|series-more/)
  assert.match(renderHead(model).tags, /content="Girls Gathering — Biserica Betel"/)

  const missing = buildPageModel({ kind: 'not-found', path: '/serie/nope', baseUrl: BASE, config, sites, languages })
  assert.equal(missing.status, 404)
  assert.match(renderSnapshot(missing), /<h1[^>]*>Seria nu a fost găsită\.<\/h1>/)
  assert.equal(renderSnapshot(missing).match(/<h1/g)?.length, 1)
  assert.match(renderHead(missing).tags, /noindex/)
})

test('series on items: card order, title prefix stripped, stretched link, superEvent on the item page', () => {
  const card = item(UUID(7), {
    exclusiveSite: 'centru', series: ['fiicele-sarei', 'girls-gathering'],
    data: { title: 'Fiicele Sarei: O femeie după inima Lui', startDate: '2099-03-01', location: 'Sala mare', link: 'https://x.ro' },
  })
  const names = { 'girls-gathering': 'Girls Gathering', 'fiicele-sarei': 'Fiicele Sarei' }
  const hub = buildPageModel({ kind: 'hub', path: '/', baseUrl: BASE, config, sites, languages, items: [card], seriesNames: names })
  const html = renderSnapshot(hub)
  const article = html.slice(html.indexOf('<article'), html.indexOf('</article>'))
  assert.match(article, /<h2[^>]*><a href="https:\/\/x\.ro"[^>]*class="betel-stretched-link">O femeie după inima Lui<\/a><\/h2>/)
  assert.doesNotMatch(html, /<a [^>]*>(?:(?!<\/a>).)*<article/)
  const order = ['data-tile="title"', 'data-testid="series-names"', 'data-testid="event-location"', '<time']
    .map(marker => article.indexOf(marker))
  assert.ok(order.every((pos, i) => pos >= 0 && (i === 0 || pos > order[i - 1])), `order ${order}`)

  const page = buildPageModel({ kind: 'item', path: `/i/${UUID(7)}`, baseUrl: BASE, config, sites, languages, item: card, seriesNames: names })
  const event = (buildStructuredData(page)!['@graph'] as any[]).find(n => n['@type'] === 'Event')
  assert.deepEqual(event.superEvent, [{ '@id': `${BASE}/serie/fiicele-sarei#series` }, { '@id': `${BASE}/serie/girls-gathering#series` }])
  // The inline data names only the page's series.
  assert.deepEqual(page.seriesNames, names)
  assert.equal(name(event), 'Fiicele Sarei: O femeie după inima Lui')
})

function name(node: { name?: unknown }) { return node.name }

// ── CodeRabbit review fixes (PR 29) ──────────────────────────────

test('snapshot: series links on a back tile leave the tab order; on the top tile they stay', () => {
  const g = { groupId: 'g', groupTitle: 'Evenimente' }
  const s = { series: ['girls-gathering'] }
  const items = [
    item(UUID(31), { ...g, ...s, data: { title: 'A', link: 'https://a.example' } }),
    item(UUID(32), { ...g, ...s, data: { title: 'B' } }),
    item(UUID(33), { ...g, data: { title: 'C' } }),
    item(UUID(34), { ...g, ...s, pinnedInGroup: true, data: { title: 'D' } }),
  ]
  const html = renderSnapshot(buildPageModel({
    kind: 'hub', path: '/', baseUrl: BASE, config, sites, languages, items, seriesNames: { 'girls-gathering': 'Girls Gathering' },
  }))
  assert.match(html, /<li data-slot="1" aria-hidden="true"><article[^]*?<a href="\/serie\/girls-gathering" tabindex="-1" class="betel-series-name/)
  assert.match(html, /<li data-under="next" data-depth="1" aria-hidden="true"><article[^]*?<a href="\/serie\/girls-gathering" tabindex="-1"/)
  assert.match(html, /<li data-slot="0"><article[^]*?<a href="\/serie\/girls-gathering" class="betel-series-name/)
})

test('series page: subEvent is not capped at 100 events', () => {
  const events = Array.from({ length: 101 }, (_, i) =>
    item(UUID(100 + i), { exclusiveSite: i === 100 ? 'vest' : 'centru', series: ['girls-gathering'], data: { startDate: `2099-0${1 + Math.floor(i / 28)}-${String(1 + (i % 28)).padStart(2, '0')}` } }))
  const model = seriesModel(events, [])
  assert.equal(model.events.length, 101)
  assert.ok(model.events.some(e => e.site.slug === 'vest'))
})

test('series page: an unusable stored cover falls back to the logo instead of failing the render', () => {
  const model = buildPageModel({
    kind: 'series', path: '/serie/girls-gathering', baseUrl: BASE, config, sites, languages,
    series: { ...SERIES, coverImage: 'uploads/x.jpg' }, seriesContent: { events: [], featured: [], items: [] }, seriesNames: {},
  })
  const head = renderHead(model)
  assert.ok(head.tags.includes(`${BASE}${config.orgLogoPath}`) || head.tags.includes(config.orgLogoPath))
  const node = (buildStructuredData(model)!['@graph'] as any[]).find(n => n['@type'] === 'EventSeries')
  assert.match(node.image, /^https?:\/\//)
})

test('series page: featured items are rendered and named, but are not part of the series (spec 15, BR-072)', () => {
  const own = item(UUID(1), { exclusiveSite: 'centru', series: ['girls-gathering'], data: { startDate: '2099-02-01' } })
  const other = item(UUID(2), { series: ['girls-gathering'] })
  const conference = item(UUID(3), { exclusiveSite: 'vest', series: ['fiicele-sarei'], data: { startDate: '2099-01-01' } })
  const model = seriesModel([own], [other], [conference])
  assert.deepEqual(model.items.map(i => i.id), [UUID(1), UUID(2)])
  assert.equal(model.seriesNames['fiicele-sarei'], 'Fiicele Sarei')
  const node = (buildStructuredData(model)!['@graph'] as any[]).find(n => n['@type'] === 'EventSeries')
  assert.deepEqual(node.subEvent.map((e: any) => e['@id']), [`${BASE}/i/${UUID(1)}#event`])
  const html = renderSnapshot(model)
  const order = ['series-upcoming', 'series-featured', 'series-more'].map(id => html.indexOf(`data-testid="${id}"`))
  assert.ok(order.every(i => i > 0) && order[0] < order[1] && order[1] < order[2])
  // The footer lists the sites of the series' own events only.
  assert.doesNotMatch(html.slice(html.indexOf('<footer')), /Str\. Vestului/)
  assert.doesNotMatch(renderSnapshot(seriesModel([], [], [conference])), /data-testid="series-empty"/)
})

test('series page: cover proportions, frame and theme (spec 15)', () => {
  const theme = { light: { background: '#1b5e3c', text: '#f5e6c8' }, dark: { background: '#0b3d24', text: '#f5e6c8' } }
  const html = renderSnapshot(seriesModel([], [], [], { coverImage: '/uploads/a.webp', coverWidth: 1600, coverHeight: 200, coverTransparent: true, theme: { ...theme, dark: { background: '#2f6b4a', text: '#ffffff' } } }))
  assert.match(html, /^<div class="min-h-full flex flex-col" data-series-theme="" style="--series-bg-light:#1b5e3c;--series-bg-dark:#2f6b4a;/)
  assert.match(html, /<div class="mx-auto mb-6 sm:mb-8" style="aspect-ratio:1600 \/ 200;width:min\(100%, 1600px, calc\(max\(70svh, 20rem\) \* 8\)\)" data-testid="series-cover"><img src="\/uploads\/a.webp" alt="" width="1600" height="200"/)
  // An unknown size keeps the frame and has no box; a stored theme that fails BR-070 is ignored.
  const plain = renderSnapshot(seriesModel([], [], [], { coverImage: 'https://x.test/a.jpg', theme: { ...theme, light: { background: '#ffffff', text: '#000000' } } }))
  assert.match(plain, /<div class="theme-card mx-auto mb-6 sm:mb-8" data-testid="series-cover"><img src="https:\/\/x.test\/a.jpg" alt="" (?!width)/)
  assert.doesNotMatch(plain, /data-series-theme/)
})

test('series page: the app is seeded with every list the snapshot shows (FR-144)', () => {
  const model = seriesModel([], [], [])
  const featured = [{ id: 'f1' }] as FeedItem[]
  const data = initialData({ ...model, seriesContent: { events: [], featured, items: [] } })
  assert.deepEqual(data.seriesPage, { series: model.series, events: [], featured, items: [] })
})
