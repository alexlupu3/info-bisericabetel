import type { CSSProperties, ReactNode } from 'react'
import { heroTitle, type Site } from '@betel/shared'
import { useLanguage } from '../context/LanguageContext'
import { UI_DEFAULTS, UI_KEYS } from '../i18n/keys'
import { seoNames } from '../initial-data'

/**
 * Hero of the hub and item pages: a top bar (logo, then the page's navigation on the right) over
 * the masthead, whose title is the page's only <h1> (FR-072) and always one line. Mirrored by
 * renderHero() in packages/api/src/services/seo/render-snapshot.ts.
 */
export default function PublicHero({ site, nav }: { site: Site | null; nav: ReactNode }) {
  const { t } = useLanguage()
  const title = heroTitle(site?.name ?? null)
  const website = seoNames().orgWebsite ?? 'https://bisericabetel.com'

  return (
    <header>
      <div className="max-w-4xl mx-auto w-full px-5 pt-4 sm:pt-6 pb-6 sm:pb-8">
        <div className="flex items-center justify-between gap-5 min-h-12">
          {/* Decorative: the brand name is the <h1> right below. */}
          <img src="/icons/favicon-dark.svg" alt="" width={44} height={44} className="shrink-0 betel-logo betel-logo-bar" />
          <nav className="min-w-0" aria-label={t(UI_KEYS.NAV_SITES, UI_DEFAULTS[UI_KEYS.NAV_SITES])}>
            {nav}
          </nav>
        </div>
        <div className="betel-masthead mt-8 sm:mt-12">
          <h1 className="betel-hero-title" style={{ '--title-ems': title.ems } as CSSProperties}>
            <span className="betel-title-bold">{title.bold}</span><span
              className={site ? 'betel-title-condensed text-(--accent-ink)' : 'betel-title-condensed'}
            >
              {title.light}
            </span>
          </h1>
        </div>
        <p className="mt-4 sm:mt-5 font-content text-sm sm:text-base text-(--muted) leading-relaxed" data-testid="hero-subtitle">
          {t(UI_KEYS.HERO_SUBTITLE, UI_DEFAULTS[UI_KEYS.HERO_SUBTITLE])}
        </p>
        <a
          href={website}
          target="_blank"
          rel="noopener noreferrer"
          className="betel-website-link mt-1 text-sm"
          data-testid="hero-website-link"
        >
          {website.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}
        </a>
      </div>
    </header>
  )
}
