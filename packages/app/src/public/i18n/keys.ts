// Public UI string keys. Romanian defaults live in `UI_DEFAULTS` (@betel/shared,
// packages/shared/src/i18n-defaults.ts) — one source for the SPA, the Translations
// admin page and the server-rendered snapshot. Append-only; each spec uses its own prefix.
export const UI_KEYS = {
  HERO_SUBTITLE: 'hero.subtitle',
  CONTENT_ERROR: 'content.error',
  CONTENT_EMPTY_WITH_SITE: 'content.empty.withSite',
  CONTENT_EMPTY_NO_SITE: 'content.empty.noSite',
  CONTENT_EMPTY_HINT: 'content.empty.hint',
  THEME_LIGHT: 'theme.light',
  THEME_DARK: 'theme.dark',
  FOOTER_COPYRIGHT: 'footer.copyright',
  SITES_ALL: 'sites.all',
  SITES_SELECT_LABEL: 'sites.selectLabel',
  LANGUAGE_SWITCHER_SWITCH_TO: 'languageSwitcher.switchTo',
  // Spec 03 (SEO)
  ITEM_BACK_TO_HUB: 'item.backToHub',
  ITEM_NOT_FOUND: 'item.notFound',
  NAV_SITES: 'nav.sites',
  SEO_FEED_LABEL: 'seo.feedLabel',
  // Spec 02 (RSS feed) — rendered server-side by the feed routes, listed here so they
  // appear on the Translations page
  FEED_TITLE: 'feed.title',
  FEED_TITLE_SITE: 'feed.title.site',
  FEED_DESCRIPTION: 'feed.description',
  FEED_DESCRIPTION_SITE: 'feed.description.site',
  FEED_WHEN: 'feed.when',
  FEED_WHERE: 'feed.where',
  FEED_DETAILS: 'feed.details',
  FEED_UNTITLED: 'feed.untitled',
  // Spec 07 (event location)
  LOCATION_LABEL: 'location.label',
  // Spec 08 (section preview on phones)
  SECTION_SHOW_ALL: 'section.showAll',
  SECTION_SHOW_LESS: 'section.showLess',
  SECTION_EXPANDED: 'section.expanded',
  SECTION_COLLAPSED: 'section.collapsed',
  // Spec 10 (series)
  SERIES_UPCOMING: 'series.upcoming',
  SERIES_FEATURED: 'series.featured',
  SERIES_MORE: 'series.more',
  SERIES_EMPTY: 'series.empty',
  SERIES_NOT_FOUND: 'series.notFound',
  SERIES_BACK_TO_HUB: 'series.backToHub',
  SERIES_CTA_DEFAULT: 'series.ctaDefault',
  SERIES_LINE_LABEL: 'series.lineLabel',
  SERIES_META_FALLBACK: 'series.metaFallback',
  // Spec 10 — rendered server-side by the series feed
  FEED_TITLE_SERIES: 'feed.title.series',
  FEED_DESCRIPTION_SERIES: 'feed.description.series',
  // Accessibility fixes (FR-132)
  LANGUAGE_SWITCHER_SELECT: 'languageSwitcher.select',
  // Spec 18 (New Year 2027 greeting) — temporary, removed with it
  ANNOUNCE_NY2027_TITLE_LEAD: 'announce.newYear2027.titleLead',
  ANNOUNCE_NY2027_TITLE_ACCENT: 'announce.newYear2027.titleAccent',
  ANNOUNCE_NY2027_BODY: 'announce.newYear2027.body',
  ANNOUNCE_NY2027_SIGNATURE: 'announce.newYear2027.signature',
  ANNOUNCE_NY2027_CLOSE: 'announce.newYear2027.close',
} as const

export { UI_DEFAULTS } from '@betel/shared'
