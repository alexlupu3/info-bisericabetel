// Server-rendered HTML snapshot of a public page (spec 03 FR-070, ADR-022).
//
// A small, dependency-free mirror of what the SPA renders for the default locale:
// hero <h1>, the site switcher as a list of links, groups as <section> + <h2>, items as
// <article> with headings, <time datetime>, plain-text descriptions, links and images
// with alt. React replaces it on mount (createRoot, no hydration).
//
// Keep in sync with packages/app/src/public (HomePage, ItemPage, content components):
// cypress/e2e/snapshot-parity.cy.ts compares (title, date, link) per item.
// Classes are the SPA's Tailwind classes (index.css lists this file as an @source).

import type { PublicSeries, SiteHeaderImage } from '@betel/shared'
import {
  UI_DEFAULTS, groupDomIds, groupSlug, itemDisplayTitle, itemPlainText, itemWhen, previewSlots, deckLayer, deckUnder, readLocation,
  siteAddressLine, tileDate, tileTint, itemSiteSlug, stripMarkdown, stripSeriesPrefix, accentShadeStyle, headerImageAttrs, heroTitle, seriesCoverBox, seriesThemeVars,
} from '@betel/shared'
import { escapeHtml, safeUrl } from './escape.js'
import { itemImagePath } from './item-image.js'
import { groupFeed, type FeedItem, type PageModel, type PublicSite } from './page-model.js'
import { eventSites, hasGeo } from './structured-data.js'

const DATE_LOCALE = 'ro-RO'

/** Map link carrying the site's coordinates (rendered only when the site has them). */
export function siteMapUrl(site: PublicSite): string {
  return `https://www.google.com/maps/search/?api=1&query=${site.latitude},${site.longitude}`
}

export function telHref(telephone: string): string {
  return `tel:${telephone.replace(/[^\d+]/g, '')}`
}

function extractYoutubeId(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw) return null
  const match = raw.match(/(?:youtube\.com\/(?:watch\?v=|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/)
  return match?.[1] ?? (raw.length === 11 ? raw : null)
}

/** Link an item opens: per-site override for the active site, else `data.link` (ADR-007). */
function resolvedLink(item: FeedItem, activeSite: string | null): string | null {
  const d = item.data
  const overrides = d.siteLinks as Record<string, unknown> | undefined
  const override = activeSite && overrides && typeof overrides === 'object' ? overrides[activeSite] : undefined
  return safeUrl(override || d.link)
}

interface RenderContext {
  model: PageModel
  activeSite: string | null
  showSiteLabel: boolean
  /** `hub`: label only in the all-sites view (showSiteLabel); `resolved`: series/item pages (spec 10 §6.4). */
  siteRule: 'hub' | 'resolved'
  /** The series of a series page: left out of every item's series line (FR-122). */
  currentSeries: string | null
  /** True until the first image of the page has been rendered (eager + high priority). */
  firstImage: { pending: boolean }
  /** Accent of the active site (hub: currentColor), as the SPA's useSite(). */
  accent: string
}

/** Per-item options inside a group's deck (spec 08, FR-098 / FR-102). */
interface TileOptions {
  /** An item of a collapsible group: print the tile-only date cover (shown only in the deck). */
  tile: boolean
  /** The tile behind the top one: its link gets no tab stop. */
  back: boolean
}

const NO_TILE: TileOptions = { tile: false, back: false }

function imageAttrs(ctx: RenderContext): string {
  if (ctx.firstImage.pending) {
    ctx.firstImage.pending = false
    return 'fetchpriority="high" decoding="async"'
  }
  return 'loading="lazy" decoding="async"'
}

/** Mirror of SiteLabel.tsx `useLabelSite`: the site an item's label names, or null. */
function labelSite(item: FeedItem, ctx: RenderContext): PublicSite | null {
  const slug = ctx.siteRule === 'resolved'
    ? itemSiteSlug(item)
    : ctx.showSiteLabel && item.sites.length === 1 ? item.sites[0] : null
  return slug ? ctx.model.sites.find(s => s.slug === slug) ?? null : null
}

function siteLabelHtml(site: PublicSite | null, inCollar = false): string {
  if (!site) return ''
  const cls = inCollar ? 'betel-collar-site' : 'flex flex-wrap gap-x-2 gap-y-0.5 -mt-1 mb-3'
  return `<div class="${cls}" data-testid="site-label"><span class="betel-site-signature accent-scope text-(--accent-ink)" style="${escapeHtml(accentShadeStyle(site.accent))}">`
    + `<span class="betel-title-bold">Betel</span><span class="sr-only"> </span><span class="betel-title-condensed">${escapeHtml(site.name)}</span></span></div>`
}

interface RenderedSeries { slug: string; name: string }

/** Mirror of SeriesContext `useItemSeries`: published, named series minus the page's own. */
function itemSeries(item: FeedItem, ctx: RenderContext): RenderedSeries[] {
  const names = ctx.model.seriesNames
  return (item.series ?? [])
    .filter(slug => slug !== ctx.currentSeries && typeof names[slug] === 'string' && names[slug].trim() !== '')
    .map(slug => ({ slug, name: names[slug] }))
}

/** Title shown on the item: without a leading name of a rendered series (FR-122 "Title prefix"). */
function shownTitle(title: string, series: RenderedSeries[]): string {
  return series.length ? stripSeriesPrefix(title, series.map(s => s.name)) : title
}

/** Mirror of SeriesNames.tsx (always links: collapsed-tile plain text is a client-side state). */
function seriesLine(series: RenderedSeries[], opts: { inCollar?: boolean; className?: string; back?: boolean } = {}): string {
  if (series.length === 0) return ''
  const cls = ['betel-series', opts.inCollar ? 'betel-collar-series' : '', opts.className ?? ''].filter(Boolean).join(' ')
  const names = series
    // On a back tile (hidden from keyboard and screen readers) the links leave the tab order too.
    .map(s => `<a href="/serie/${escapeHtml(s.slug)}"${opts.back ? ' tabindex="-1"' : ''} class="betel-series-name betel-series-link">${escapeHtml(s.name)}</a>`)
    .join('<span class="betel-series-sep"> · </span>')
  return `<p data-tile="series" data-testid="series-names" class="${cls}">`
    + `<span class="sr-only">${escapeHtml(UI_DEFAULTS['series.lineLabel'])} </span>${names}</p>`
}

/** Mirror of MediaCollar.tsx: '' when there is neither a series nor a site. */
function mediaCollar(series: RenderedSeries[], site: PublicSite | null, back = false): string {
  if (series.length === 0 && !site) return ''
  const kind = series.length && site ? 'both' : series.length ? 'series' : 'site'
  const accent = site ? ` style="${escapeHtml(accentShadeStyle(site.accent))}"` : ''
  return `<div class="betel-collar${site ? ' betel-collar-accented accent-scope' : ''}" data-testid="media-collar" data-collar="${kind}"${accent}>`
    + seriesLine(series, { inCollar: true, back })
    + siteLabelHtml(site, true)
    + `</div>`
}

// Mirror of packages/app/src/public/components/content/meta-icons.tsx: metadata row
// classes and the calendar / map-pin glyphs of the date and location rows.
const META_ROW_CLASS = 'flex items-center gap-1 text-[10px] tracking-widest uppercase font-content text-(--muted)'
const META_ICON_OPEN = '<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" class="h-[1.2em] w-[1.2em] shrink-0" aria-hidden="true" focusable="false">'
const CALENDAR_ICON = META_ICON_OPEN
  + '<rect x="3" y="4" width="18" height="18" rx="2" stroke="currentColor" stroke-width="1.75"/>'
  + '<path d="M16 2v4M8 2v4M3 10h18" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/></svg>'
const MAP_PIN_ICON = META_ICON_OPEN
  + '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/>'
  + '<circle cx="12" cy="10" r="3" stroke="currentColor" stroke-width="1.75"/></svg>'

const EXTERNAL_LINK_ICON = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">'
  + '<path d="M3 13L13 3M13 3H6M13 3V10" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>'

function whenLine(item: FeedItem): string {
  const when = itemWhen(item.data, DATE_LOCALE)
  if (!when) return ''
  const inner = when.dateTime
    ? `<time datetime="${escapeHtml(when.dateTime)}">${escapeHtml(when.text)}</time>`
    : `<span>${escapeHtml(when.text)}</span>`
  return `<p data-tile="meta" class="${META_ROW_CLASS} mb-2">${CALENDAR_ICON}${inner}</p>`
}

/** Mirror of EventLocation.tsx (spec 07): map pin + visually-hidden label + the location text. */
function locationLine(item: FeedItem): string {
  const location = readLocation(item.data)
  if (!location) return ''
  // Spec 10 order: the location row now sits above the date row (BR-052 amended).
  const spacing = itemWhen(item.data, DATE_LOCALE) ? 'mb-1' : 'mb-2'
  return `<p data-tile="meta" class="${META_ROW_CLASS} ${spacing}" data-testid="event-location">${MAP_PIN_ICON}`
    + `<span class="sr-only">${escapeHtml(UI_DEFAULTS['location.label'])}: </span>`
    + `<span class="min-w-0 wrap-break-word">${escapeHtml(location)}</span></p>`
}

function linkAttrs(href: string, opts: TileOptions): string {
  return `href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer"${opts.back ? ' tabindex="-1"' : ''}`
}

/** Date cover of an imageless hand tile: day over the full month, tinted by the item's site. */
function tileDateCover(item: FeedItem, ctx: RenderContext): string {
  const date = tileDate(item.data, DATE_LOCALE)
  if (!date) return ''
  const tint = tileTint(item.sites, ctx.model.sites)
  return `<div data-tile="cover" aria-hidden="true" hidden${tint ? ` style="--tile-tint:${tint}"` : ''}>`
    + `<span class="betel-title-bold">${escapeHtml(date.day)}</span>`
    + `<span class="betel-title-condensed">${escapeHtml(date.month)}</span></div>`
}

function renderItem(item: FeedItem, level: 2 | 3, ctx: RenderContext, opts: TileOptions = NO_TILE, horizontal = false): string {
  const title = itemDisplayTitle(item)
  const h = `h${level}`
  const id = escapeHtml(item.id)

  switch (item.type) {
    case 'card': {
      // Mirror of CardItem.tsx (spec 10 order): title (stretched link) → series → location →
      // date · time → site label → description → CTA / corner arrow. No outer <a>.
      const thumb = itemImagePath(item)
      const text = itemPlainText(item)
      const link = resolvedLink(item, ctx.activeSite)
      const cta = typeof item.data.cta === 'string' && item.data.cta.trim() && link ? item.data.cta : null
      const arrow = !!link && !cta
      const series = itemSeries(item, ctx)
      const shown = escapeHtml(shownTitle(title ?? '', series))
      const site = labelSite(item, ctx)
      const classes = ['relative theme-card bg-(--surface) overflow-hidden', horizontal ? 'flex flex-col sm:flex-row sm:items-start' : '',
        link ? 'betel-card-link' : ''].filter(Boolean).join(' ')
      const body = horizontal
        ? `p-5 flex flex-col justify-between flex-1 gap-3${arrow ? ' pb-8' : ''}`
        : `p-4${arrow ? ' pb-6' : ''}`
      const heading = link ? `<a ${linkAttrs(link, opts)} class="betel-stretched-link">${shown}</a>` : shown
      return `<article data-item-id="${id}" class="${classes}">`
        + (thumb
          ? `<div class="relative aspect-video overflow-hidden bg-(--surface)${horizontal ? ' sm:w-1/2 shrink-0' : ''}"><img src="${escapeHtml(thumb)}" alt="" width="1600" height="900" ${imageAttrs(ctx)} class="w-full h-full object-cover">`
            + `</div>`
          : (opts.tile ? tileDateCover(item, ctx) : ''))
        + `<div class="${body}"><div>`
        + `<${h} data-tile="title" class="betel-title-bold ${thumb ? 'text-xl' : 'text-2xl'} leading-tight ${series.length ? 'mb-0' : 'mb-2'}">${heading}</${h}>`
        + seriesLine(series, { className: 'mb-3', back: opts.back })
        + locationLine(item)
        + whenLine(item)
        + siteLabelHtml(site)
        + (text ? `<p data-tile="desc" class="font-content text-sm text-(--muted) leading-relaxed${horizontal ? '' : ' mb-4'}">${escapeHtml(text)}</p>` : '')
        + `</div>`
        + (cta ? `<span data-tile="hide" class="self-start inline-block px-4 py-2 text-xs tracking-widest uppercase font-content theme-secondary text-(--text)">${escapeHtml(cta)}</span>` : '')
        + `</div>`
        + (arrow ? `<span data-tile="hide" class="betel-card-arrow absolute bottom-3 right-3 text-(--muted) transition-colors duration-200" aria-hidden="true">${EXTERNAL_LINK_ICON}</span>` : '')
        + `</article>`
    }
    case 'richtext': {
      const text = itemPlainText(item)
      const series = itemSeries(item, ctx)
      return `<article data-item-id="${id}" data-tile="text" class="theme-card p-4">`
        + (title ? `<${h} class="betel-title-bold text-xl leading-tight ${series.length ? 'mb-0' : 'mb-2'}">${escapeHtml(shownTitle(title, series))}</${h}>` : '')
        + seriesLine(series, { className: 'mb-3', back: opts.back })
        + siteLabelHtml(labelSite(item, ctx))
        + (text ? `<div class="prose-betel"><p>${escapeHtml(text)}</p></div>` : '')
        + `</article>`
    }
    case 'poster': {
      // Mirror of PosterItem.tsx: the <a> wraps the image only; the collar is its sibling.
      const src = itemImagePath(item)
      if (!src) return ''
      const link = resolvedLink(item, ctx.activeSite)
      const series = itemSeries(item, ctx)
      const site = labelSite(item, ctx)
      const collar = mediaCollar(series, site, opts.back)
      const media = `<div class="relative"><img src="${escapeHtml(src)}" alt="${escapeHtml(item.data.alt ?? '')}" width="1080" height="1350" ${imageAttrs(ctx)} class="w-full h-auto object-cover">`
        + (link ? `<span data-tile="hide" class="absolute bottom-3 right-3 text-white">${EXTERNAL_LINK_ICON}</span>` : '')
        + `</div>`
      return `<article data-item-id="${id}" data-tile="poster" class="relative overflow-hidden${collar ? ' theme-card betel-media-frame' : ''}${link ? ' betel-media-link' : ''}">`
        + (link ? `<a ${linkAttrs(link, opts)} class="betel-poster-link block cursor-pointer">${media}</a>` : media)
        + collar
        + `</article>`
    }
    case 'video': {
      // Mirror of VideoItem.tsx: title above, then the player (here a link) in one wrapper, framed with the collar.
      const videoId = extractYoutubeId(item.data.url ?? item.data.youtubeId)
      if (!videoId) return ''
      const series = itemSeries(item, ctx)
      const collar = mediaCollar(series, labelSite(item, ctx), opts.back)
      // The player's own box, so nothing moves when the app puts the iframe in it (FR-137).
      const player = `<div class="relative w-full aspect-video bg-(--surface)"><p class="font-content text-sm p-4"><a${opts.back ? ' tabindex="-1"' : ''} href="https://www.youtube.com/watch?v=${escapeHtml(videoId)}">${escapeHtml(title ?? 'YouTube')}</a></p></div>`
      return `<article data-item-id="${id}" data-tile="text">`
        + (title ? `<${h} class="betel-title-bold text-xl leading-tight mb-3">${escapeHtml(shownTitle(title, series))}</${h}>` : '')
        + `<div${collar ? ' class="theme-card betel-media-frame"' : ''}>${player}${collar}</div>`
        + `</article>`
    }
    default:
      return ''
  }
}

/**
 * Mirror of GroupBlock.tsx in its initial (collapsed) state: the title alone (FR-101), and for
 * groups of 4+ that did not opt out the deck markup (data-preview / data-slot, every item as a
 * tile, the tiles lying under the back tile (data-under="next", data-depth="1|2" on the two whose edge shows), the back tile hidden from keyboard and screen readers with the pointer-only overlay),
 * the deck counter and the "Vezi toate · N" button (FR-096 – FR-102). The collapse itself is
 * CSS, so phones paint the deck from the first byte.
 */
function renderGroup(groupId: string, title: string, items: FeedItem[], preview: boolean, ctx: RenderContext): string {
  const ids = groupDomIds(groupId)
  const count = items.length
  const slots = new Map<number, number>()
  previewSlots(items, 0, preview).forEach((itemIndex, slot) => slots.set(itemIndex, slot))
  const collapsible = slots.size > 0
  const under = deckUnder(items, 0, preview)
  const lis = items.map((item, index) => {
    const slot = slots.get(index)
    // Before the first swipe every other tile lies under the back tile; the first two show their edge.
    const lying = slot === undefined ? deckLayer(under, index) : undefined
    const back = (slot !== undefined && slot > 0) || lying?.depth !== undefined
    const html = renderItem(item, 3, ctx, { tile: collapsible, back })
    if (lying) return `<li data-under="${lying.under}"${lying.depth ? ` data-depth="${lying.depth}" aria-hidden="true"` : ''}>${html}</li>`
    return slot === undefined
      ? `<li>${html}</li>`
      : `<li data-slot="${slot}"${back ? ' aria-hidden="true"' : ''}>${html}${back ? '<span data-hand-expand aria-hidden="true"></span>' : ''}</li>`
  })
  const showAll = UI_DEFAULTS['section.showAll'].replaceAll('{count}', String(count))
  return `<section aria-labelledby="${escapeHtml(ids.heading)}" id="${escapeHtml(groupSlug(title))}"${collapsible ? ' data-preview="hand"' : ''} class="relative">`
    + `<header class="flex items-baseline gap-4 mb-5 sm:mb-6">`
    + `<h2 id="${escapeHtml(ids.heading)}" class="betel-title-bold text-3xl sm:text-4xl leading-tight">${escapeHtml(title)}</h2>`
    + (collapsible ? `<span class="betel-deck-count sm:hidden" aria-hidden="true" data-testid="deck-count">1 / ${count}</span>` : '')
    + `</header>`
    + `<ul id="${escapeHtml(ids.list)}" data-preview-list class="relative grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 items-start">${lis.join('')}</ul>`
    + (collapsible
      ? `<div class="sm:hidden mt-5 flex justify-center"><button type="button" class="betel-hand-button" aria-expanded="false" aria-controls="${escapeHtml(ids.list)}">${escapeHtml(showAll)}</button></div>`
      : '')
    + `</section>`
}

function renderFeed(ctx: RenderContext): string {
  const { model } = ctx
  if (model.items.length === 0) {
    const text = model.site
      ? UI_DEFAULTS['content.empty.withSite'].replaceAll('{siteName}', model.site.name)
      : UI_DEFAULTS['content.empty.noSite']
    return `<div class="flex flex-col items-start gap-3"><span class="accent-scope block w-8 h-[3px] mb-2 bg-(--accent-ink)" style="${escapeHtml(accentShadeStyle(ctx.accent))}" aria-hidden="true"></span>`
      + `<p class="font-content text-lg text-(--text) leading-relaxed">${escapeHtml(text)}</p>`
      + `<p class="font-content text-sm text-(--muted) leading-relaxed">${escapeHtml(UI_DEFAULTS['content.empty.hint'])}</p></div>`
  }
  const blocks = groupFeed(model.items).map((block, i, all) => {
    const apart = i > 0 && (block.kind === 'group' || all[i - 1].kind === 'group')
    const html = block.kind === 'group'
      ? renderGroup(block.groupId, block.title, block.items, block.preview, ctx)
      : renderItem(block.item, 2, ctx, NO_TILE, true)
    return `<div${apart ? ' class="pt-6 sm:pt-8"' : ''}>${html}</div>`
  })
  return `<div class="space-y-8">${blocks.join('')}</div>`
}

/** Mirror of HeroPhoto.tsx. */
function renderHeroPhoto(image: SiteHeaderImage): string {
  const a = headerImageAttrs(image)
  return `<img sizes="${escapeHtml(a.sizes)}" srcset="${escapeHtml(a.srcSet)}" src="${escapeHtml(a.src)}" width="${a.width}" height="${a.height}" alt="" fetchpriority="high" decoding="async" class="betel-hero-image">`
}

/** Mirror of PublicHero.tsx: top bar (logo + `nav`) over the one-line brand title and subtitle. */
function renderHero(model: PageModel, nav: string): string {
  const site = model.kind === 'site' || model.kind === 'item' ? model.site : null
  const title = heroTitle(site?.name ?? null)
  const lead = model.kind === 'hub' || model.kind === 'site'
  // Only a site's own page shows its photo (spec 17).
  const photo = model.kind === 'site' ? site?.headerImage : null
  return `<header${photo ? ' class="betel-hero-with-photo"' : ''}>${photo ? renderHeroPhoto(photo) : ''}<div class="max-w-4xl mx-auto w-full px-5 pt-4 sm:pt-6 pb-6 sm:pb-8">`
    + `<div class="flex items-center justify-between gap-5 min-h-12">`
    + `<img src="/icons/favicon-dark.svg" alt="" width="44" height="44" class="shrink-0 betel-logo betel-logo-bar">`
    + `<nav class="min-w-0" aria-label="${escapeHtml(UI_DEFAULTS['nav.sites'])}">${nav}</nav></div>`
    + `<div class="betel-masthead mt-8 sm:mt-12"><h1 class="betel-hero-title" style="--title-ems:${title.ems}"><span class="betel-title-bold">${escapeHtml(title.bold)}</span>${site
      ? `<span class="betel-title-condensed accent-scope text-(--accent-ink)" style="${escapeHtml(accentShadeStyle(site.accent))}">${escapeHtml(title.light)}</span>`
      : `<span class="betel-title-condensed">${escapeHtml(title.light)}</span>`}</h1></div>`
    + `<p class="${lead ? 'betel-hero-lead mt-5 sm:mt-7' : 'mt-4 sm:mt-5 font-content text-sm sm:text-base text-(--muted) leading-relaxed'}">${escapeHtml(UI_DEFAULTS['hero.subtitle'])}</p>`
    + `</div></header>`
}

/** The church's website, in the footer. */
function websiteLink(model: PageModel): string {
  const website = safeUrl(model.config.orgWebsite)
  return website
    ? `<a href="${escapeHtml(website)}" class="betel-website-link text-sm">${escapeHtml(website.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''))}</a>`
    : ''
}

/** Mirror of BrandSignoff.tsx: the brand block above the footer on pages without the hero. */
function renderBrandSignoff(model: PageModel): string {
  return `<div class="theme-divider" data-testid="brand-signoff"><div class="max-w-4xl mx-auto w-full px-5 pt-12 pb-6">`
    + `<img src="/icons/favicon-dark.svg" alt="" width="40" height="40" class="mb-3 betel-logo betel-logo-sm">`
    + `<p class="text-2xl leading-none"><span class="betel-title-bold">BISERICA</span><span class="betel-title-condensed">BETEL</span></p>`
    + `<p class="mt-2 font-content text-xs text-(--muted) leading-relaxed">${escapeHtml(UI_DEFAULTS['hero.subtitle'])}</p>`
    + `</div></div>`
}

const BACK_ICON = '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M7.5 2.5L4 6l3.5 3.5" stroke-linecap="round" stroke-linejoin="round"/></svg>'
const PIN_ICON = '<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" aria-hidden="true"><path d="M12 21s7-6.2 7-11.5a7 7 0 1 0-14 0C5 14.8 12 21 12 21z" stroke-linejoin="round"/><circle cx="12" cy="9.5" r="2.25"/></svg>'
const CHEVRON_ICON = '<svg class="w-3 h-3 shrink-0" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M2 4l4 4 4-4" stroke-linecap="round" stroke-linejoin="round"/></svg>'

/** Mirror of the pages' BackLink. */
function backLink(href: string, label: string, testId = ''): string {
  return `<a href="${escapeHtml(href)}"${testId ? ` data-testid="${testId}"` : ''} class="inline-flex items-center gap-2 text-xs tracking-widest uppercase font-content text-(--muted)">${BACK_ICON}<span>${escapeHtml(label)}</span></a>`
}

/** Slim back link of a series page, which has no hero (the SPA swaps in the visitor's remembered site view). */
function renderSeriesNav(): string {
  return `<nav aria-label="${escapeHtml(UI_DEFAULTS['nav.sites'])}" data-testid="series-nav">`
    + `<div class="max-w-4xl mx-auto w-full px-5 pt-4 pb-3">${backLink('/', UI_DEFAULTS['series.backToHub'], 'series-back-link')}</div></nav>`
}

/**
 * Navigation in the hero's top bar. Hub and site pages: the site switcher as a <details>, whose
 * summary is the SPA's trigger (same size, so nothing moves when the app takes over) and
 * whose list links every site. Item and not-found pages: a way back to the hub (the item's site
 * when it has one).
 */
function renderHeroNav(model: PageModel): string {
  if (model.kind !== 'hub' && model.kind !== 'site') {
    return backLink(model.kind === 'item' && model.site ? `/${model.site.slug}` : '/', UI_DEFAULTS['item.backToHub'])
  }
  const current = model.kind === 'site' ? model.site : null
  const link = (href: string, name: string) =>
    `<li><a href="${escapeHtml(href)}" class="block px-4 py-2 text-xs tracking-widest uppercase text-(--muted)">${escapeHtml(name)}</a></li>`
  return `<details class="relative"><summary class="betel-switcher">${PIN_ICON}<span class="min-w-0">${escapeHtml(current?.name ?? UI_DEFAULTS['sites.all'])}</span>${CHEVRON_ICON}</summary>`
    + `<ul class="theme-overlay absolute right-0 z-10 mt-1 py-1 min-w-44">${link('/', UI_DEFAULTS['sites.all'])}${model.sites.map(s => link(`/${s.slug}`, s.name)).join('')}</ul></details>`
}

/** One site's name + address line (+ phone and map links when known): the visible Church data. */
export function renderSiteAddress(site: PublicSite): string {
  const address = siteAddressLine(site)
  const parts = [
    `<span class="accent-scope block w-3 h-0.5 shrink-0 bg-(--accent-ink)" style="${escapeHtml(accentShadeStyle(site.accent))}" aria-hidden="true"></span>`,
    `<a href="/${escapeHtml(site.slug)}" class="font-bold text-(--text)">${escapeHtml(site.name)}</a>`,
  ]
  if (address) parts.push(`<span>${escapeHtml(address)}</span>`)
  if (site.telephone?.trim()) {
    parts.push(`<a href="${escapeHtml(telHref(site.telephone))}">${escapeHtml(site.telephone.trim())}</a>`)
  }
  if (hasGeo(site)) parts.push(`<a href="${escapeHtml(siteMapUrl(site))}">Google Maps</a>`)
  return `<li class="flex flex-wrap items-center gap-x-2 gap-y-0.5">${parts.join(' ')}</li>`
}

function renderFooter(model: PageModel, footerSites: PublicSite[]): string {
  const year = new Date().getFullYear()
  return `<footer class="theme-divider"><div class="max-w-4xl mx-auto w-full px-5 py-6">`
    + (footerSites.length > 0
      ? `<ul class="mb-4 space-y-2 text-[11px] tracking-wider uppercase text-(--muted) font-content">${footerSites.map(renderSiteAddress).join('')}</ul>`
      : '')
    + websiteLink(model)
    + `<div class="flex items-center min-h-11"><p class="text-balance text-[11px] tracking-wider uppercase text-(--muted) font-content">© ${year} ${escapeHtml(UI_DEFAULTS['footer.copyright'])}</p></div>`
    + `</div></footer>`
}

function renderItemMain(model: PageModel, ctx: RenderContext): string {
  const item = model.item
  if (!item || model.kind !== 'item') {
    return `<p class="font-content text-sm text-(--muted) leading-relaxed">${escapeHtml(UI_DEFAULTS['item.notFound'])}</p>`
      + `<p class="mt-6"><a href="/" class="font-content text-xs tracking-widest uppercase">${escapeHtml(UI_DEFAULTS['item.backToHub'])}</a></p>`
  }
  return `<div class="max-w-xl mx-auto w-full">${renderItem(item, 2, ctx)}</div>`
}

/** One section of a series page (mirror of SeriesPage.tsx `SeriesSection`); '' when empty. */
function renderSeriesSection(id: string, title: string, items: FeedItem[], ctx: RenderContext): string {
  if (items.length === 0) return ''
  return `<section aria-labelledby="${id}-heading" data-testid="${id}">`
    + `<h2 id="${id}-heading" class="betel-title-bold text-3xl sm:text-4xl leading-tight mb-5 sm:mb-6">${escapeHtml(title)}</h2>`
    + `<ul class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 items-start">${items.map(item => `<li>${renderItem(item, 3, ctx)}</li>`).join('')}</ul>`
    + `</section>`
}

/** Description paragraphs of a series (plain text per paragraph, like the item descriptions). */
function seriesDescriptionHtml(markdown: string): string {
  const paragraphs = markdown.split(/\n+/).map(p => stripMarkdown(p)).filter(Boolean)
  if (paragraphs.length === 0) return ''
  return `<div class="prose-betel max-w-2xl" data-testid="series-description">${paragraphs.map(p => `<p>${escapeHtml(p)}</p>`).join('')}</div>`
}

/** Mirror of SeriesPage.tsx `SeriesCover` (FR-139): the whole image at its own proportions. */
function seriesCoverHtml(series: PublicSeries, src: string, ctx: RenderContext): string {
  const box = seriesCoverBox(series.coverWidth, series.coverHeight)
  return `<div class="${series.coverTransparent ? '' : 'theme-card '}mx-auto mb-6 sm:mb-8"${box ? ` style="aspect-ratio:${box.aspectRatio};width:${box.width}"` : ''} data-testid="series-cover">`
    + `<img src="${escapeHtml(src)}" alt=""${box ? ` width="${series.coverWidth}" height="${series.coverHeight}"` : ''} ${imageAttrs(ctx)} class="block w-full ${box ? 'h-full' : 'h-auto'}"></div>`
}

/** Mirror of SeriesPage.tsx (FR-121, FR-144): header, "Urmează", "Recomandate", "Mai multe din serie", or the empty / not-found state. */
function renderSeriesMain(model: PageModel, ctx: RenderContext): string {
  const series = model.series
  const content = model.seriesContent
  if (model.kind !== 'series' || !series || !content) {
    return `<div class="flex flex-col items-start gap-4" data-testid="series-not-found">`
      + `<h1 class="font-content text-sm text-(--muted) leading-relaxed">${escapeHtml(UI_DEFAULTS['series.notFound'])}</h1>`
      + `<a href="/" class="font-content text-xs tracking-widest uppercase">${escapeHtml(UI_DEFAULTS['series.backToHub'])}</a></div>`
  }
  const cover = safeUrl(series.coverImage)
  const link = safeUrl(series.link)
  const header = `<header class="betel-series-header" data-testid="series-header">`
    + (cover ? seriesCoverHtml(series, cover, ctx) : '')
    + `<h1 class="betel-title-bold text-4xl sm:text-6xl leading-[1.05] wrap-break-word" data-testid="series-name">${escapeHtml(series.name)}</h1>`
    + `<span class="block w-8 h-px bg-(--text) mt-5 mb-5" aria-hidden="true"></span>`
    + seriesDescriptionHtml(series.description)
    + (link ? `<a href="${escapeHtml(link)}" target="_blank" rel="noopener noreferrer" class="betel-series-cta mt-7" data-testid="series-cta">${escapeHtml(series.ctaText?.trim() || UI_DEFAULTS['series.ctaDefault'])}</a>` : '')
    + `</header>`
  const empty = content.events.length + content.featured.length + content.items.length === 0
    ? `<div class="flex flex-col items-start gap-3" data-testid="series-empty"><p class="font-content text-sm text-(--muted) leading-relaxed">${escapeHtml(UI_DEFAULTS['series.empty'])}</p></div>`
    : ''
  return `<div class="space-y-14">${header}`
    + renderSeriesSection('series-upcoming', UI_DEFAULTS['series.upcoming'], content.events, ctx)
    + renderSeriesSection('series-featured', UI_DEFAULTS['series.featured'], content.featured, ctx)
    + renderSeriesSection('series-more', UI_DEFAULTS['series.more'], content.items, ctx)
    + empty
    + `</div>`
}

/** The snapshot HTML placed inside <div id="root"> for a public page. */
export function renderSnapshot(model: PageModel): string {
  const activeSite = model.kind === 'site' || model.kind === 'item' ? model.site?.slug ?? null : null
  const ctx: RenderContext = {
    model,
    activeSite,
    showSiteLabel: model.kind === 'hub',
    siteRule: model.kind === 'series' || model.kind === 'item' ? 'resolved' : 'hub',
    currentSeries: model.series?.slug ?? null,
    firstImage: { pending: true },
    accent: (activeSite ? model.site?.accent : null) ?? 'currentColor',
  }
  const isHub = model.kind === 'hub' || model.kind === 'site'
  const seriesPage = model.kind === 'series' || model.seriesNotFound
  const main = isHub ? renderFeed(ctx) : seriesPage ? renderSeriesMain(model, ctx) : renderItemMain(model, ctx)
  // Series pages show the addresses of the sites their Event markup references (FR-124).
  const footerSites = model.kind === 'hub' ? model.sites
    : model.kind === 'series' ? eventSites(model)
    : model.site ? [model.site] : []

  // Series pages open on the series (its name is the <h1>); the brand signs off at the bottom.
  // Both modes' colours are printed; CSS picks the visitor's (FR-141). Values are #rrggbb or a fixed filter.
  const themeVars = model.kind === 'series' ? seriesThemeVars(model.series?.theme) : null
  const themeAttrs = themeVars
    ? ` data-series-theme="" style="${Object.entries(themeVars).map(([k, v]) => `${k}:${v}`).join(';')}"`
    : ''
  return `<div class="min-h-full flex flex-col"${themeAttrs}>`
    + (seriesPage ? renderSeriesNav() : renderHero(model, renderHeroNav(model)))
    + `<main class="flex-1 ${seriesPage ? 'pt-2 pb-12' : 'pt-4 pb-12'}" aria-label="${escapeHtml(UI_DEFAULTS['seo.feedLabel'])}"><div class="max-w-4xl mx-auto w-full px-5 space-y-10">${main}</div></main>`
    + (seriesPage ? renderBrandSignoff(model) : '')
    + renderFooter(model, footerSites)
    + `</div>`
}
