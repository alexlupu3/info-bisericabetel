import type { CSSProperties, ReactNode } from 'react'
import { heroTitle, type Site, type SiteHeaderImage } from '@betel/shared'
import { useLanguage } from '../context/LanguageContext'
import { UI_DEFAULTS, UI_KEYS } from '../i18n/keys'
import HeroPhoto from './HeroPhoto'

/**
 * Hero of the hub and item pages: a top bar (logo, then the page's navigation on the right) over
 * the masthead, whose title is the page's only <h1> (FR-072) and always one line. With `lead`
 * (the hub), the line that says what the hub is for is a large subtitle; on item pages it stays
 * small, so the item comes first. A site's own page passes its `photo`. Mirrored by renderHero() in packages/api/src/services/seo/render-snapshot.ts.
 */
export default function PublicHero({ site, nav, lead = false, photo }: {
  site: Site | null; nav: ReactNode; lead?: boolean; photo?: SiteHeaderImage | null
}) {
  const { t } = useLanguage()
  const title = heroTitle(site?.name ?? null)

  return (
    <header className={photo ? 'betel-hero-with-photo' : undefined}>
      {photo && <HeroPhoto image={photo} />}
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
        <p
          className={lead ? 'betel-hero-lead mt-5 sm:mt-7' : 'mt-4 sm:mt-5 font-content text-sm sm:text-base text-(--muted) leading-relaxed'}
          data-testid="hero-subtitle"
        >
          {t(UI_KEYS.HERO_SUBTITLE, UI_DEFAULTS[UI_KEYS.HERO_SUBTITLE])}
        </p>
      </div>
    </header>
  )
}
