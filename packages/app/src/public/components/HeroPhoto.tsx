import { headerImageAttrs, type SiteHeaderImage } from '@betel/shared'

/**
 * A site's photo behind the top of its page, fading into the page background (spec 17).
 * Decorative. It has no entrance animation: it is likely the page's largest paint, and one
 * would flash when the app replaces the server snapshot. Mirrored by renderHero() in
 * packages/api/src/services/seo/render-snapshot.ts.
 */
export default function HeroPhoto({ image }: { image: SiteHeaderImage }) {
  return (
    // Keyed, so switching sites never shows the previous site's photo while the next one loads.
    <img key={image.url} {...headerImageAttrs(image)} alt="" fetchPriority="high" decoding="async" className="betel-hero-image" data-testid="hero-photo" />
  )
}
