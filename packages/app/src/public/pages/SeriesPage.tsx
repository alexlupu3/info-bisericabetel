import { useEffect, useMemo } from 'react'
import { useRootAccent } from '../hooks/useRootAccent'
import { useSeriesTheme } from '../hooks/useSeriesTheme'
import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router-dom'
import ReactMarkdown from 'react-markdown'
import { NO_H1 } from '../components/content/markdown-components'
import { itemDisplayTitle, itemSiteSlug, pageTitle, seriesCoverBox, seriesPageTitle, type PublicSeries, type Site } from '@betel/shared'
import { usePageMeta } from '../hooks/usePageMeta'
import { useLanguage } from '../context/LanguageContext'
import { useSites } from '../context/SitesContext'
import { CurrentSeriesProvider } from '../context/SeriesContext'
import { UI_DEFAULTS, UI_KEYS } from '../i18n/keys'
import BrandSignoff from '../components/BrandSignoff'
import PublicFooter from '../components/PublicFooter'
import ContentRenderer from '../components/content/ContentRenderer'
import FeedImage from '../components/content/FeedImage'
import { api, HttpError, type ContentItem } from '../api/client'
import { filterCurrent } from '../api/filter'
import { trackSeriesVisit } from '../api/track'
import { seoNames } from '../initial-data'
import { safeGet } from '../utils/storage'

const CALENDAR_DAY = /^\d{4}-\d{2}-\d{2}$/
/** The hub's remembered site view (useSite.ts). */
const REMEMBERED_SITE_KEY = 'betel-site'

/**
 * A series on its own URL, `/serie/:seriesSlug` (spec 10, FR-121): a slim back link, the
 * header (cover, name as the page's <h1>, description, optional button), "Urmează" (upcoming
 * events), "Recomandate" (items from outside the series, FR-144), "Mai multe din serie" (its
 * other items) and the brand sign-off above the footer. The series' own colours, if any, apply to
 * the page but not to the cards on it (FR-141). The visitor's remembered site is used only for the
 * back link and for analytics: it never changes which items are listed or which link an item opens.
 * Mirrored by render-snapshot.ts (ADR-022).
 */
export default function SeriesPage() {
  const { seriesSlug = '' } = useParams<{ seriesSlug: string }>()
  const sites = useSites()
  const { t, locale } = useLanguage()

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['series', seriesSlug, locale],
    queryFn: () => api.series(seriesSlug, locale),
    // A 404 is an answer, not a transient failure.
    retry: (count, err) => !(err instanceof HttpError && err.status < 500) && count < 1,
    // Keep the page while another language loads (the switcher works as on the hub).
    placeholderData: previous => (previous?.series.slug === seriesSlug ? previous : undefined),
  })

  const storedSite = safeGet(REMEMBERED_SITE_KEY)
  const rememberedSite = storedSite && (sites.length === 0 || sites.some(s => s.slug === storedSite)) ? storedSite : null
  const backHref = rememberedSite ? `/${rememberedSite}` : '/'

  const series = data?.series ?? null
  const events = useMemo(() => filterCurrent(data?.events ?? []), [data])
  const featured = useMemo(() => filterCurrent(data?.featured ?? []), [data])
  const items = useMemo(() => filterCurrent(data?.items ?? []), [data])
  const notFound = isError && error instanceof HttpError && error.status === 404

  // No single site: the page keeps the neutral brand colour.
  useRootAccent('currentColor')
  const themeAttrs = useSeriesTheme(series?.theme)

  useEffect(() => {
    if (series) trackSeriesVisit(series.slug, rememberedSite)
    // Once per series view (the 30-minute window is enforced in trackSeriesVisit).
  }, [series?.slug])

  const title = series
    ? seriesPageTitle(series.name, seoNames())
    : notFound
      ? pageTitle({ kind: 'not-found', message: UI_DEFAULTS[UI_KEYS.SERIES_NOT_FOUND] }, seoNames())
      : null
  usePageMeta(title, `/serie/${seriesSlug}`)

  const footerSites = useMemo(() => eventSites(events, sites), [events, sites])
  const backLabel = t(UI_KEYS.SERIES_BACK_TO_HUB, UI_DEFAULTS[UI_KEYS.SERIES_BACK_TO_HUB])

  return (
    <div className="min-h-full flex flex-col" {...themeAttrs}>
      {/* No hero: the page opens on the series itself; the brand signs off at the bottom. */}
      <nav aria-label={t(UI_KEYS.NAV_SITES, UI_DEFAULTS[UI_KEYS.NAV_SITES])} data-testid="series-nav">
        <div className="max-w-4xl mx-auto w-full px-5 pt-4 pb-3">
          <BackLink href={backHref} label={backLabel} testId="series-back-link" />
        </div>
      </nav>

      <main className="flex-1 pt-2 pb-12" aria-label={t(UI_KEYS.SEO_FEED_LABEL, UI_DEFAULTS[UI_KEYS.SEO_FEED_LABEL])} data-testid="series-page">
        <div className="max-w-4xl mx-auto w-full px-5">
          {isLoading && (
            <div className="animate-pulse space-y-4" data-testid="series-loading">
              <div className="aspect-video bg-(--surface)" />
              <div className="h-8 w-1/2 bg-(--surface)" />
              <div className="h-4 w-full bg-(--surface)" />
            </div>
          )}

          {series && (
            <CurrentSeriesProvider slug={series.slug}>
              <div className="betel-item-reveal space-y-14">
                <header className="betel-series-header" data-testid="series-header">
                  {series.coverImage && <SeriesCover series={series} src={series.coverImage} />}
                  <h1 className="betel-title-bold text-4xl sm:text-6xl leading-[1.05] wrap-break-word" data-testid="series-name">{series.name}</h1>
                  <span className="block w-8 h-px bg-(--text) mt-5 mb-5" aria-hidden="true" />
                  {series.description.trim() && (
                    <div className="prose-betel max-w-2xl" data-testid="series-description">
                      <ReactMarkdown components={NO_H1}>{expandNewlines(series.description)}</ReactMarkdown>
                    </div>
                  )}
                  {series.link && (
                    <a
                      href={series.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="betel-series-cta mt-7"
                      data-testid="series-cta"
                    >
                      {series.ctaText?.trim() || t(UI_KEYS.SERIES_CTA_DEFAULT, UI_DEFAULTS[UI_KEYS.SERIES_CTA_DEFAULT])}
                    </a>
                  )}
                </header>

                <SeriesSection
                  id="series-upcoming"
                  title={t(UI_KEYS.SERIES_UPCOMING, UI_DEFAULTS[UI_KEYS.SERIES_UPCOMING])}
                  items={events}
                />
                <SeriesSection
                  id="series-featured"
                  title={t(UI_KEYS.SERIES_FEATURED, UI_DEFAULTS[UI_KEYS.SERIES_FEATURED])}
                  items={featured}
                />
                <SeriesSection
                  id="series-more"
                  title={t(UI_KEYS.SERIES_MORE, UI_DEFAULTS[UI_KEYS.SERIES_MORE])}
                  items={items}
                />

                {events.length + featured.length + items.length === 0 && (
                  <div className="flex flex-col items-start gap-3" data-testid="series-empty">
                    <span className="block w-6 h-px bg-(--muted)" aria-hidden="true" />
                    <p className="font-content text-sm text-(--muted) leading-relaxed">
                      {t(UI_KEYS.SERIES_EMPTY, UI_DEFAULTS[UI_KEYS.SERIES_EMPTY])}
                    </p>
                  </div>
                )}
              </div>
            </CurrentSeriesProvider>
          )}

          {isError && !series && (
            <div className="flex flex-col items-start gap-4" data-testid="series-not-found">
              <span className="block w-6 h-px bg-(--muted)" aria-hidden="true" />
              <h1 className="font-content text-sm text-(--muted) leading-relaxed">
                {notFound
                  ? t(UI_KEYS.SERIES_NOT_FOUND, UI_DEFAULTS[UI_KEYS.SERIES_NOT_FOUND])
                  : t(UI_KEYS.CONTENT_ERROR, UI_DEFAULTS[UI_KEYS.CONTENT_ERROR])}
              </h1>
              <BackLink href={backHref} label={backLabel} testId="series-not-found-back-link" />
            </div>
          )}
        </div>
      </main>

      <BrandSignoff />
      <PublicFooter sites={footerSites} />
    </div>
  )
}

/**
 * The whole cover at its own proportions (FR-139). A transparent one has no frame, so the page
 * shows through. Without a known size (an external image) it takes the full column width.
 */
function SeriesCover({ series, src }: { series: PublicSeries; src: string }) {
  const box = seriesCoverBox(series.coverWidth, series.coverHeight)
  return (
    <div className={`${series.coverTransparent ? '' : 'theme-card '}mx-auto mb-6 sm:mb-8`} style={box ?? undefined} data-testid="series-cover">
      <FeedImage src={src} alt="" eager
        width={box ? series.coverWidth! : undefined} height={box ? series.coverHeight! : undefined}
        className={`block w-full ${box ? 'h-full' : 'h-auto'}`} />
    </div>
  )
}

/** One section of the page; omitted when it has no items (FR-121). */
function SeriesSection({ id, title, items }: { id: string; title: string; items: ContentItem[] }) {
  if (items.length === 0) return null
  return (
    <section aria-labelledby={`${id}-heading`} data-testid={id}>
      <h2 id={`${id}-heading`} className="betel-title-bold text-3xl sm:text-4xl leading-tight mb-5 sm:mb-6">{title}</h2>
      <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 items-start">
        {items.map(item => (
          <li key={item.id}>
            <ContentRenderer
              item={item}
              accent="currentColor"
              cardVariant="stacked"
              activeSite={null}
              siteLabelRule="resolved"
              headingLevel={3}
            />
          </li>
        ))}
      </ul>
    </section>
  )
}

/**
 * Sites whose address the footer shows (FR-124): those of the upcoming events that are Event
 * rich results (BR-030: a card with a calendar start date, a title and one resolvable site).
 */
function eventSites(events: ContentItem[], sites: Site[]): Site[] {
  const slugs = new Set<string>()
  for (const item of events) {
    if (item.type !== 'card') continue
    const start = item.data.startDate
    if (typeof start !== 'string' || !CALENDAR_DAY.test(start) || !itemDisplayTitle(item)) continue
    const slug = itemSiteSlug(item)
    if (slug) slugs.add(slug)
  }
  return sites.filter(s => slugs.has(s.slug))
}

/** Single newlines become paragraph breaks, as in Richtext. */
function expandNewlines(text: string): string {
  return text.replace(/\n+/g, match => match.length === 1 ? '\n\n' : match)
}

function BackLink({ href, label, testId }: { href: string; label: string; testId: string }) {
  return (
    <Link
      to={href}
      data-testid={testId}
      className="group inline-flex items-center gap-2 text-xs tracking-widest uppercase font-content text-(--muted) hover:text-(--text) transition-colors duration-150"
    >
      <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"
        className="transition-transform duration-200 group-hover:-translate-x-0.5">
        <path d="M7.5 2.5L4 6l3.5 3.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span className="underline-offset-4 group-hover:underline decoration-(--accent-ring)">{label}</span>
    </Link>
  )
}
