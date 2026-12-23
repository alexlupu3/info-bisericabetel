import { Lock } from 'lucide-react'
import type { Site } from '../../api/client'

/**
 * The sites of an item or a group as coloured dots, with their names as text for screen readers.
 * The dots are hidden on phones; the text is not.
 */
export default function SiteCircles({ sites, exclusiveSite, availableSites }: { sites: string[]; exclusiveSite: string | null; availableSites: Site[] }) {
  const slugs = exclusiveSite !== null ? [exclusiveSite] : sites
  if (slugs.length === 0) return null

  const shown = slugs.map(slug => {
    const site = availableSites.find(s => s.slug === slug)
    return { slug, name: site?.name ?? slug, accent: site?.accent ?? '#888' }
  })
  const text = exclusiveSite !== null
    ? `Exclusiv ${shown[0].name}`
    : `${shown.length === 1 ? 'Locație' : 'Locații'}: ${shown.map(s => s.name).join(', ')}`

  return (
    <>
      <span className="sr-only">{text}</span>
      <div
        aria-hidden="true"
        data-testid={exclusiveSite !== null ? `exclusive-badge-${exclusiveSite}` : undefined}
        title={exclusiveSite !== null ? text : undefined}
        className="gap-1 shrink-0 items-center hidden sm:flex"
      >
        {exclusiveSite !== null && <Lock className="w-3 h-3" style={{ color: 'var(--muted)' }} />}
        {shown.map(s => (
          <span
            key={s.slug}
            title={exclusiveSite !== null ? undefined : s.name}
            className="w-2.5 h-2.5 rounded-full shrink-0 cursor-default"
            style={{ backgroundColor: s.accent }}
          />
        ))}
      </div>
    </>
  )
}
