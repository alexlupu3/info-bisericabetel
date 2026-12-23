// Size of a series cover on its page (spec 15, FR-139), shared by the app and the server snapshot.

export interface SeriesCoverBox {
  aspectRatio: string
  width: string
}

/**
 * Inline styles that give a cover its own proportions before the image loads: never wider than
 * the column or than the image itself, and never higher than max(70svh, 20rem) — a tall image
 * gets narrower instead of being cut. Null when the size is unknown.
 */
export function seriesCoverBox(width: number | null | undefined, height: number | null | undefined): SeriesCoverBox | null {
  if (!width || !height || !(width > 0) || !(height > 0)) return null
  const ratio = Math.round((width / height) * 10000) / 10000
  return {
    aspectRatio: `${width} / ${height}`,
    width: `min(100%, ${width}px, calc(max(70svh, 20rem) * ${ratio}))`,
  }
}
