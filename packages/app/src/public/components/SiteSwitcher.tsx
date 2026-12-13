import { useState, useRef, useEffect, type CSSProperties } from 'react'
import { accentShadeVars } from '@betel/shared'
import { useSites } from '../context/SitesContext'
import { useLanguage } from '../context/LanguageContext'
import { UI_DEFAULTS, UI_KEYS } from '../i18n/keys'

interface Props {
  activeSite: string | null
  onSelect: (slug: string | null) => void
}

export default function SiteSwitcher({ activeSite, onSelect }: Props) {
  const sites = useSites()
  const { t } = useLanguage()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const activeLabel = activeSite
    ? (sites.find(s => s.slug === activeSite)?.name ?? t(UI_KEYS.SITES_ALL, UI_DEFAULTS[UI_KEYS.SITES_ALL]))
    : t(UI_KEYS.SITES_ALL, UI_DEFAULTS[UI_KEYS.SITES_ALL])

  function handleSelect(slug: string | null) {
    onSelect(slug)
    setOpen(false)
  }

  return (
    <div ref={ref} className="relative px-5 py-3">
      <button
        data-testid="site-switcher-trigger"
        onClick={() => setOpen(o => !o)}
        className="flex items-center gap-2 text-xs tracking-widest uppercase text-(--muted) hover:text-(--text) transition-colors duration-150"
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span className={activeSite ? 'text-(--accent-ink)' : undefined}>{activeLabel}</span>
        <ChevronDown open={open} />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label={t(UI_KEYS.SITES_SELECT_LABEL, UI_DEFAULTS[UI_KEYS.SITES_SELECT_LABEL])}
          className="absolute top-full left-5 mt-1 z-50 theme-overlay py-1 min-w-44"
        >
          <SiteOption
            label={t(UI_KEYS.SITES_ALL, UI_DEFAULTS[UI_KEYS.SITES_ALL])}
            active={activeSite === null}
            accent={null}
            onClick={() => handleSelect(null)}
            testId="site-tab-all"
          />
          {sites.map(site => (
            <SiteOption
              key={site.slug}
              label={site.name}
              active={activeSite === site.slug}
              accent={site.accent}
              onClick={() => handleSelect(site.slug)}
              testId={`site-tab-${site.slug}`}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function ChevronDown({ open }: { open: boolean }) {
  return (
    <svg
      className={`w-3 h-3 transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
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

function SiteOption({
  label,
  active,
  accent,
  onClick,
  testId,
}: {
  label: string
  active: boolean
  /** The site's accent (its ink shade marks the active option); null for "all sites" (muted). */
  accent: string | null
  onClick: () => void
  testId: string
}) {
  return (
    <button
      data-testid={testId}
      onClick={onClick}
      aria-pressed={active}
      className={[
        'w-full text-left px-4 py-2 text-xs tracking-widest uppercase',
        'transition-colors duration-150 ',
        active ? 'theme-selected text-(--text)' : 'text-(--muted) hover:text-(--text)',
      ].join(' ')}
    >
      <span className="flex items-center gap-2">
        <span
          className={[
            'w-1.5 h-1.5 rounded-full shrink-0',
            !active ? 'bg-transparent' : accent ? 'accent-scope bg-(--accent-ink)' : 'bg-(--muted)',
          ].join(' ')}
          style={active && accent ? (accentShadeVars(accent) as CSSProperties) : undefined}
        />
        {label}
      </span>
    </button>
  )
}
