import { Lock } from 'lucide-react'
import type { Site } from '../../api/client'

export default function SiteCircles({ sites, exclusiveSite, availableSites }: { sites: string[]; exclusiveSite: string | null; availableSites: Site[] }) {
  if (exclusiveSite !== null) {
    const site = availableSites.find(s => s.slug === exclusiveSite)
    return (
      <div
        data-testid={`exclusive-badge-${exclusiveSite}`}
        title={`Exclusiv ${site?.name ?? exclusiveSite}`}
        className="flex gap-1 shrink-0 items-center hidden sm:flex"
      >
        <Lock className="w-3 h-3" style={{ color: 'var(--muted)' }} />
        <span
          className="w-2.5 h-2.5 rounded-full shrink-0 cursor-default"
          style={{ backgroundColor: site?.accent ?? '#888' }}
        />
      </div>
    )
  }
  if (sites.length === 0) return null
  return (
    <div className="flex gap-1 shrink-0 items-center hidden sm:flex">
      {sites.map(slug => {
        const site = availableSites.find(s => s.slug === slug)
        return (
          <span
            key={slug}
            title={site?.name ?? slug}
            className="w-2.5 h-2.5 rounded-full shrink-0 cursor-default"
            style={{ backgroundColor: site?.accent ?? '#888' }}
          />
        )
      })}
    </div>
  )
}
