// Server-rendered <head> metadata for public pages (spec 03 FR-067, §6.4).
// Pure: PageModel → title text + HTML tags inserted before </head>.

import {
  UI_DEFAULTS,
  hubDescription,
  itemDateLine,
  itemDisplayTitle,
  itemPlainText,
  pageTitle,
  siteDescription,
  stripMarkdown,
  truncateText,
  type SeoPage,
} from '@betel/shared'
import { absoluteUrl } from '../public-url.js'
import { escapeHtml, serializeJsonForScript } from './escape.js'
import { collectHeadTags } from './head-tags.js'
import { DEFAULT_LOGO_PATH, DEFAULT_LOGO_SIZE } from './organization.js'
import type { PageModel } from './page-model.js'
import { buildStructuredData } from './structured-data.js'
import { itemImagePath, seriesCoverPath } from './item-image.js'

const DESCRIPTION_MAX = 300
/** FR-123: a series page's description is the first 160 characters of its plain-text description. */
const SERIES_DESCRIPTION_MAX = 160

const OG_LOCALES: Record<string, string> = { ro: 'ro_RO', en: 'en_US', de: 'de_DE', hu: 'hu_HU' }

/** Open Graph locale (ro → ro_RO), mapped as LanguageContext maps date locales; null when unknown. */
export function ogLocale(code: string): string | null {
  if (OG_LOCALES[code]) return OG_LOCALES[code]
  return /^[a-z]{2}[-_][A-Z]{2}$/.test(code) ? code.replace('-', '_') : null
}

export function seoPageOf(model: PageModel): SeoPage {
  switch (model.kind) {
    case 'hub': return { kind: 'hub' }
    case 'site': return { kind: 'site', siteName: model.site?.name ?? '' }
    case 'item': return {
      kind: 'item',
      title: model.item ? itemDisplayTitle(model.item) : null,
      siteName: model.site?.name ?? null,
    }
    case 'series': return { kind: 'series', seriesName: model.series?.name ?? '' }
    default: return { kind: 'not-found', message: notFoundMessage(model) }
  }
}

/** The not-found wording: the series one for `/serie/:slug`, else the item one. */
export function notFoundMessage(model: PageModel): string {
  return model.seriesNotFound ? UI_DEFAULTS['series.notFound'] : UI_DEFAULTS['item.notFound']
}

export function pageDescription(model: PageModel): string {
  const subtitle = UI_DEFAULTS['hero.subtitle']
  switch (model.kind) {
    case 'hub':
      return hubDescription(subtitle, model.sites.map(s => s.name))
    case 'site':
      return model.site ? siteDescription(subtitle, model.site) : subtitle
    case 'item': {
      const item = model.item
      if (!item) return subtitle
      const text = itemPlainText(item)
      if (text) return truncateText(text, DESCRIPTION_MAX)
      const fallback = [itemDateLine(item.data), model.site?.name].filter(Boolean).join(' · ')
      return fallback || itemDisplayTitle(item) || subtitle
    }
    case 'series': {
      const series = model.series
      if (!series) return subtitle
      const text = stripMarkdown(series.description)
      return text
        ? truncateText(text, SERIES_DESCRIPTION_MAX)
        : UI_DEFAULTS['series.metaFallback'].replaceAll('{name}', series.name)
    }
    default:
      return notFoundMessage(model)
  }
}

function meta(attr: 'name' | 'property', key: string, content: string | number | null | undefined): string | null {
  if (content === null || content === undefined || content === '') return null
  return `<meta ${attr}="${key}" content="${escapeHtml(content)}">`
}

export interface RenderedHead {
  /** Text of the <title> element (unescaped). */
  title: string
  /** HTML inserted before </head>. */
  tags: string
}

export function renderHead(model: PageModel): RenderedHead {
  const { config, baseUrl } = model
  const title = pageTitle(seoPageOf(model), config)
  const description = pageDescription(model)
  const indexable = model.kind === 'hub' || model.kind === 'site' || model.kind === 'item' || model.kind === 'series'
  const canonical = indexable ? absoluteUrl(model.path, baseUrl) : null

  // Item pages prefer the crawler-safe derivative (spec 06 FR-087), then the original image,
  // then the organisation logo.
  const share = model.kind === 'item' || model.kind === 'series' ? model.shareImage : null
  const ownImage = model.kind === 'item' && model.item
    ? itemImagePath(model.item)
    : model.kind === 'series' ? seriesCoverPath(model.series?.coverImage) : null
  const image = absoluteUrl(share ? `/uploads/og/${share.name}` : ownImage ?? config.orgLogoPath, baseUrl)
  const knownLogoSize = !ownImage && config.orgLogoPath === DEFAULT_LOGO_PATH ? DEFAULT_LOGO_SIZE : null
  const imageWidth = share ? share.width : knownLogoSize
  const imageHeight = share ? share.height : knownLogoSize

  const tags: Array<string | null> = [
    meta('name', 'description', description),
    indexable ? null : '<meta name="robots" content="noindex">',
    canonical ? `<link rel="canonical" href="${escapeHtml(canonical)}">` : null,
    model.kind === 'hub' && config.googleSiteVerification
      ? meta('name', 'google-site-verification', config.googleSiteVerification)
      : null,
    meta('property', 'og:title', title),
    meta('property', 'og:description', description),
    canonical ? meta('property', 'og:url', canonical) : null,
    meta('property', 'og:type', model.kind === 'item' ? 'article' : 'website'),
    meta('property', 'og:site_name', config.orgName),
    meta('property', 'og:image', image),
    meta('property', 'og:image:type', share ? 'image/jpeg' : null),
    meta('property', 'og:image:width', imageWidth),
    meta('property', 'og:image:height', imageHeight),
    meta('property', 'og:locale', ogLocale(model.lang)),
    meta('name', 'twitter:card', ownImage ? 'summary_large_image' : 'summary'),
  ]

  const jsonLd = buildStructuredData(model)
  if (jsonLd) tags.push(`<script type="application/ld+json">${serializeJsonForScript(jsonLd)}</script>`)

  tags.push(...collectHeadTags(model))

  return { title, tags: tags.filter((t): t is string => !!t).join('\n    ') }
}
