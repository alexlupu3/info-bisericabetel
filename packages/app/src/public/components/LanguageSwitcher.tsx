import { useLanguage } from '../context/LanguageContext'
import { UI_DEFAULTS, UI_KEYS } from '../i18n/keys'

export default function LanguageSwitcher() {
  const { locale, setLocale, languages, t } = useLanguage()

  if (languages.length <= 1) return null

  if (languages.length === 2) {
    const other = languages.find(l => l.code !== locale)
    if (!other) return null
    return (
      <button
        onClick={() => setLocale(other.code)}
        data-testid="language-switcher"
        className="min-w-11 min-h-11 text-(--muted) hover:text-(--text) transition-colors duration-200 text-[11px] tracking-widest uppercase font-content"
        aria-label={t(UI_KEYS.LANGUAGE_SWITCHER_SWITCH_TO, UI_DEFAULTS[UI_KEYS.LANGUAGE_SWITCHER_SWITCH_TO], { name: other.name })}
      >
        {locale.toUpperCase()}
      </button>
    )
  }

  // 3+ languages: dropdown
  return (
    <select
      value={locale}
      onChange={e => setLocale(e.target.value)}
      data-testid="language-switcher"
      className="bg-(--field) text-(--muted) text-[11px] tracking-widest uppercase font-content cursor-pointer"
      aria-label={t(UI_KEYS.LANGUAGE_SWITCHER_SELECT, UI_DEFAULTS[UI_KEYS.LANGUAGE_SWITCHER_SELECT])}
    >
      {languages.map(l => (
        <option key={l.code} value={l.code}>{l.name || l.code.toUpperCase()}</option>
      ))}
    </select>
  )
}
