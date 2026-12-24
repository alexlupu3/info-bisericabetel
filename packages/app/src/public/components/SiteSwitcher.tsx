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
    <Select
      items={options}
      value={value}
      onValueChange={(next: string | null) => { if (next) onSelect(next === ALL ? null : next) }}
    >
      <SelectTrigger
        data-testid="site-switcher-trigger"
        aria-label={t(UI_KEYS.SITES_SELECT_LABEL, UI_DEFAULTS[UI_KEYS.SITES_SELECT_LABEL])}
        className="betel-switcher group"
      >
        <PinIcon />
        <SelectValue className="min-w-0" />
        <ChevronDown />
      </SelectTrigger>
      <SelectContent align="end">
        {options.map(o => (
          <SelectItem key={o.value} value={o.value} data-testid={`site-tab-${o.value === ALL ? 'all' : o.value}`}>
            <SiteDot accent={o.accent} />
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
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

function PinIcon() {
  return (
    <svg
      className="w-3.5 h-3.5 shrink-0"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      aria-hidden="true"
    >
      <path d="M12 21s7-6.2 7-11.5a7 7 0 1 0-14 0C5 14.8 12 21 12 21z" strokeLinejoin="round" />
      <circle cx="12" cy="9.5" r="2.25" />
    </svg>
  )
}

function ChevronDown() {
  return (
    <svg
      className="w-3 h-3 shrink-0 transition-transform duration-150 group-data-open:rotate-180"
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
