/** One stored size of an uploaded image (`media.variants`, ADR-038). */
export interface MediaVariant {
  filename: string
  width: number
  height: number
  /** Bytes. */
  size: number
}

/** A site's header photo as the API returns it. `variants` is ascending and includes `url`. */
export interface SiteHeaderImage {
  /** The largest size. */
  url: string
  width: number
  height: number
  variants: { url: string; width: number }[]
}

/** Header photos are cropped to 2:1, at most this large (FR-151). */
export const HEADER_IMAGE_WIDTH = 2400
export const HEADER_IMAGE_HEIGHT = 1200

/**
 * A phone draws the photo wider than its screen (`object-fit: cover`). Asking for less than
 * that is deliberate: behind the fade the difference is hard to see (spec 17 §6.5).
 */
export const HEADER_IMAGE_SIZES = '(max-width: 767px) 110vw, 100vw'

/** The `srcset` of a header photo, printed by the app and the server snapshot. */
export function headerImageSrcSet(image: SiteHeaderImage): string {
  return image.variants.map(v => `${v.url} ${v.width}w`).join(', ')
}

/** The attributes both renderers put on the photo, so they cannot drift. */
export function headerImageAttrs(image: SiteHeaderImage) {
  // The `src` is only for browsers without `srcset`: a middle size is enough.
  const fallback = image.variants.find(v => v.width >= 1440)?.url ?? image.url
  // `src` last: some browsers start loading it before they know the other sizes.
  return { sizes: HEADER_IMAGE_SIZES, srcSet: headerImageSrcSet(image), src: fallback, width: image.width, height: image.height }
}
