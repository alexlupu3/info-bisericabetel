import { useId, useRef, useState } from 'react'
import {
  nearestSeriesColours, normalizeSeriesTheme, proposeDarkColours, seriesThemeErrors, SERIES_THEME_ERRORS,
  type SeriesColours, type SeriesTheme, type SeriesThemeMode,
} from '@betel/shared'
import { Switch } from '../../../ui/Switch'
import { FIELD, FIELD_HINT } from '../ui/form'
import { seriesErrorMessage } from './series-errors'

const HEX = /^#[0-9a-f]{6}$/i
const isPair = (c: SeriesColours) => HEX.test(c.background) && HEX.test(c.text)
const samePair = (a: SeriesColours, b: SeriesColours) => a.background === b.background && a.text === b.text

/** What the switch starts from: the look the page has without a theme. */
const DEFAULT_LIGHT: SeriesColours = { background: '#e6e6ea', text: '#111113' }

const MODES: Array<{ mode: SeriesThemeMode; label: string }> = [
  { mode: 'light', label: 'Mod luminos' },
  { mode: 'dark', label: 'Mod întunecat' },
]
const FIELDS: Array<{ field: keyof SeriesColours; label: string }> = [
  { field: 'background', label: 'Fundal' },
  { field: 'text', label: 'Text' },
]

/**
 * "Culori proprii" of the series form (FR-142): a background and a text colour per mode, each
 * checked with the API's own rules (BR-070), with a preview. The dark pair follows the light one
 * until the editor changes it.
 */
export default function SeriesThemeEditor({ value, onChange, seriesName }: {
  value: SeriesTheme | null
  onChange: (theme: SeriesTheme | null) => void
  seriesName: string
}) {
  const [darkEdited, setDarkEdited] = useState(() =>
    !!value && !(isPair(value.light) && samePair(value.dark, proposeDarkColours(value.light))))
  // Turning the switch off and on again brings the colours back.
  const last = useRef<SeriesTheme | null>(value)
  const id = useId()
  const errors = value ? seriesThemeErrors(value) : []

  const change = (theme: SeriesTheme) => { last.current = theme; onChange(theme) }
  const setPair = (mode: SeriesThemeMode, pair: SeriesColours) => {
    if (!value) return
    if (mode === 'dark') { setDarkEdited(true); change({ ...value, dark: pair }); return }
    change({ light: pair, dark: !darkEdited && isPair(pair) ? proposeDarkColours(pair) : value.dark })
  }
  const toggle = (on: boolean) => {
    if (!on) { onChange(null); return }
    change(last.current ?? { light: DEFAULT_LIGHT, dark: proposeDarkColours(DEFAULT_LIGHT) })
  }
  const fix = (mode: SeriesThemeMode, field: keyof SeriesColours) => {
    if (!value) return
    const passing = nearestSeriesColours(value[mode], mode)
    // A passing text is made for the passing background, so fixing the text settles both.
    setPair(mode, field === 'text' ? passing : { ...value[mode], background: passing.background })
  }

  return (
    <div data-testid="series-theme">
      <div className="flex items-center gap-3 min-h-10">
        <Switch checked={!!value} onCheckedChange={toggle} aria-label="Culori proprii" data-testid="series-theme-switch" />
        <span className="text-sm font-content text-(--text)" aria-hidden="true">Culori proprii</span>
      </div>
      <p className={FIELD_HINT}>Fundalul și textul paginii seriei. Cardurile își păstrează culorile obișnuite.</p>

      {value && (
        <div className="mt-4 grid gap-5 sm:grid-cols-2">
          {MODES.map(({ mode, label }) => (
            <fieldset key={mode} className="min-w-0 space-y-3" data-testid={`series-theme-${mode}`}>
              <legend className="mb-2 text-sm font-content text-(--text)">{label}</legend>
              {FIELDS.map(({ field, label: fieldLabel }) => {
                const colour = value[mode][field]
                const error = errors.find(e => e.mode === mode && e.field === field)
                const inputId = `${id}-${mode}-${field}`
                const set = (v: string) => setPair(mode, { ...value[mode], [field]: v.trim().toLowerCase() })
                return (
                  <div key={field}>
                    <label htmlFor={inputId} className="block mb-1 text-xs font-content text-(--muted)">{fieldLabel}</label>
                    <div className="flex items-center gap-2">
                      <input type="color" value={HEX.test(colour) ? colour : '#000000'} onChange={e => set(e.target.value)}
                        aria-label={`${fieldLabel}, ${label.toLowerCase()}: alege culoarea`}
                        data-testid={`series-theme-${mode}-${field}-picker`}
                        className="size-10 shrink-0 p-1 bg-(--field) cursor-pointer" />
                      <input id={inputId} value={colour} maxLength={7} spellCheck={false} autoComplete="off"
                        onChange={e => set(e.target.value)}
                        aria-invalid={!!error} aria-describedby={error ? `${inputId}-error` : undefined}
                        data-testid={`series-theme-${mode}-${field}`}
                        className={FIELD} />
                    </div>
                    {error && (
                      <div id={`${inputId}-error`} className="mt-1.5 text-xs font-content" data-testid={`series-theme-${mode}-${field}-error`}>
                        <p className="text-(--danger)">{seriesErrorMessage(error.message)}</p>
                        {error.message !== SERIES_THEME_ERRORS.format && isPair(value[mode]) && (
                          <button type="button" onClick={() => fix(mode, field)} data-testid={`series-theme-${mode}-${field}-fix`}
                            className="min-h-10 sm:min-h-8 text-(--text) underline underline-offset-2 hover:text-(--accent)">
                            Folosește cea mai apropiată culoare
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
              <ThemePreview mode={mode} colours={value[mode]} seriesName={seriesName} />
              {mode === 'dark' && (darkEdited ? (
                <button type="button" disabled={!isPair(value.light)} data-testid="series-theme-propose"
                  onClick={() => { setDarkEdited(false); change({ ...value, dark: proposeDarkColours(normalizeSeriesTheme(value).light) }) }}
                  className="min-h-10 sm:min-h-8 text-xs font-content text-(--text) underline underline-offset-2 hover:text-(--accent) disabled:opacity-40">
                  Propune din nou
                </button>
              ) : <p className="text-xs font-content text-(--muted)">Propuse după modul luminos. Le poți schimba.</p>)}
            </fieldset>
          ))}
        </div>
      )}
    </div>
  )
}

/** The page in one mode, with a card. `data-theme` gives the card that mode's normal colours. */
function ThemePreview({ mode, colours, seriesName }: { mode: SeriesThemeMode; colours: SeriesColours; seriesName: string }) {
  return (
    <div data-theme={mode} aria-hidden="true" data-testid={`series-theme-${mode}-preview`}>
      <div className="p-4" style={{ backgroundColor: colours.background, color: colours.text }}>
        <p className="betel-title-bold text-xl leading-tight truncate">{seriesName || 'Numele seriei'}</p>
        <p className="mt-1 text-xs font-content">Text pe pagină</p>
        <div className="theme-card mt-3 p-3 text-(--text)">
          <p className="betel-title-bold text-base leading-tight">Card</p>
          <p className="mt-1 text-xs font-content text-(--muted)">Culorile obișnuite</p>
        </div>
      </div>
    </div>
  )
}
