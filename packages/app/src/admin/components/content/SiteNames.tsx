import { Fragment } from 'react'
import { Lock } from 'lucide-react'
import type { Site } from '../../api/client'

/**
 * The sites of an item or a group, each as a coloured dot and its name; nothing when it belongs to
 * every site. An exclusive item says so, with a lock. Screen readers hear the same names once, as a
 * list: the hidden parts only add "Locații:" and the commas.
 */
export default function SiteNames({ sites, exclusiveSite, availableSites }: { sites: string[]; exclusiveSite: string | null; availableSites: Site[] }) {
  const slugs = exclusiveSite !== null ? [exclusiveSite] : sites
  if (slugs.length === 0) return null

  const names = slugs.map((slug, i) => {
    const site = availableSites.find(s => s.slug === slug)
    return (
      <Fragment key={slug}>
        {i > 0 && <span className="sr-only">, </span>}
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="size-2 rounded-full shrink-0" style={{ backgroundColor: site?.accent ?? 'var(--muted)' }} />
          {exclusiveSite !== null && 'Exclusiv '}{site?.name ?? slug}
        </span>
      </Fragment>
    )
  })

  if (exclusiveSite !== null) {
    return (
      <span data-testid={`exclusive-badge-${exclusiveSite}`} className="inline-flex items-center gap-1.5">
        <Lock size={12} aria-hidden="true" className="shrink-0" />
        {names}
      </span>
    )
  }
  return (
    <>
      <span className="sr-only">{slugs.length === 1 ? 'Locație' : 'Locații'}: </span>
      {names}
    </>
  )
}
