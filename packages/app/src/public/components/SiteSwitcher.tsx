import type { CSSProperties } from 'react'
import { accentShadeVars } from '@betel/shared'
import { useSites } from '../context/SitesContext'
import { useLanguage } from '../context/LanguageContext'
import { UI_DEFAULTS, UI_KEYS } from '../i18n/keys'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../ui/Select'

interface Props {
  activeSite: string | null
  onSelect: (slug: string | null) => void
}

/** Stands for "all sites" in the list, where null means "nothing chosen". Not a valid slug. */
const ALL = '*'

export default function SiteSwitcher({ activeSite, onSelect }: Props) {
  const sites = useSites()
  const { t } = useLanguage()

  const options: { value: string; label: string; accent: string | null }[] = [
    { value: ALL, label: t(UI_KEYS.SITES_ALL, UI_DEFAULTS[UI_KEYS.SITES_ALL]), accent: null },
    ...sites.map(s => ({ value: s.slug, label: s.name, accent: s.accent })),
  ]
  const value = sites.some(s => s.slug === activeSite) ? activeSite : ALL

  return (
    <div className="px-5 py-3">
      <Select
        items={options}
        value={value}
        onValueChange={(next: string | null) => { if (next) onSelect(next === ALL ? null : next) }}
      >
        <SelectTrigger
          data-testid="site-switcher-trigger"
          aria-label={t(UI_KEYS.SITES_SELECT_LABEL, UI_DEFAULTS[UI_KEYS.SITES_SELECT_LABEL])}
          className="group flex items-center gap-2 text-xs tracking-widest uppercase text-(--muted) hover:text-(--text) transition-colors duration-150"
        >
          <SelectValue className={value === ALL ? undefined : 'text-(--accent-ink)'} />
          <ChevronDown />
        </SelectTrigger>
        <SelectContent>
          {options.map(o => (
            <SelectItem key={o.value} value={o.value} data-testid={`site-tab-${o.value === ALL ? 'all' : o.value}`}>
              <SiteDot accent={o.accent} />
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

/** Marks the chosen option in its site's ink shade (muted for "all sites"). */
function SiteDot({ accent }: { accent: string | null }) {
  return (
    <span
      aria-hidden="true"
      className={`w-1.5 h-1.5 rounded-full shrink-0 invisible group-data-selected/option:visible ${accent ? 'accent-scope bg-(--accent-ink)' : 'bg-(--muted)'}`}
      style={accent ? (accentShadeVars(accent) as CSSProperties) : undefined}
    />
  )
}

function ChevronDown() {
  return (
    <svg
      className="w-3 h-3 transition-transform duration-150 group-data-open:rotate-180"
      viewBox="0 0 12 12"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      aria-hidden="true"
    >
      <path d="M2 4l4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
