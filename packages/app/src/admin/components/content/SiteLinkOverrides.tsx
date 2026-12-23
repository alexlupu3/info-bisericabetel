import { useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import type { Site } from '../../api/client'
import type { FormData } from './form-model'

// ── Site link overrides ────────────────────────────────────────────────────────

export default function SiteLinkOverrides({ form, set, availableSites }: {
  form: FormData
  set: (patch: Partial<FormData>) => void
  availableSites: Site[]
}) {
  if (!form.link) return null

  const relevantSites = form.sites.length > 0
    ? availableSites.filter(s => form.sites.includes(s.slug))
    : availableSites

  if (relevantSites.length === 0) return null

  const hasOverrides = relevantSites.some(s => form.siteLinks[s.slug])
  const [expanded, setExpanded] = useState(hasOverrides)

  const setSiteLink = (slug: string, url: string) =>
    set({ siteLinks: { ...form.siteLinks, [slug]: url } })

  return (
    <div>
      <button
        type="button"
        data-testid="site-link-overrides-toggle"
        onClick={() => setExpanded(e => !e)}
        className="flex items-center gap-1 min-h-10 sm:min-h-8 text-sm font-content text-(--muted) hover:text-(--text) transition-colors"
      >
        {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        Link-uri per locație
      </button>
      {expanded && (
        <div className="mt-1 space-y-2 pl-4">
          {relevantSites.map(s => (
            <div key={s.slug} className="flex items-center gap-2">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: s.accent }}
              />
              <label htmlFor={`site-link-${s.slug}`} className="text-sm font-content w-20 shrink-0 truncate">{s.name}</label>
              <input
                id={`site-link-${s.slug}`}
                data-testid={`site-link-input-${s.slug}`}
                value={form.siteLinks[s.slug] ?? ''}
                onChange={e => setSiteLink(s.slug, e.target.value)}
                placeholder="Folosește link-ul implicit"
                className="flex-1 min-w-0 px-3 py-2 text-base font-content"
              />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

