import { useLanguage } from '../context/LanguageContext'
import { UI_DEFAULTS, UI_KEYS } from '../i18n/keys'
import { seoNames } from '../initial-data'

/**
 * The brand block (logo, BISERICA BETEL, subtitle, website) as a sign-off above the footer, for
 * pages that open straight on their own content instead of the hero (series pages). Not a
 * heading: the page's <h1> is its own title. Mirrored by renderBrandSignoff() in
 * packages/api/src/services/seo/render-snapshot.ts.
 */
export default function BrandSignoff() {
  const { t } = useLanguage()
  const website = seoNames().orgWebsite ?? 'https://bisericabetel.com'
  return (
    <div className="theme-divider" data-testid="brand-signoff">
      <div className="max-w-4xl mx-auto w-full px-5 pt-12 pb-6 text-center">
        <img src="/icons/favicon-dark.svg" alt="" width={34} height={40} className="mb-3 betel-logo betel-logo-sm" />
        <p className="text-2xl leading-none">
          <span className="betel-title-bold">BISERICA</span><span className="betel-title-condensed">BETEL</span>
        </p>
        <p className="mt-2 font-content text-xs text-[var(--muted)] leading-relaxed">
          {t(UI_KEYS.HERO_SUBTITLE, UI_DEFAULTS[UI_KEYS.HERO_SUBTITLE])}
        </p>
        <a
          href={website}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-1 inline-block font-content text-xs text-[var(--muted)] opacity-50 hover:opacity-80 transition-opacity duration-200"
          data-testid="brand-signoff-website"
        >
          {website.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}
        </a>
      </div>
    </div>
  )
}
