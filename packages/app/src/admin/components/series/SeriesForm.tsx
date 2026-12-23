import { useEffect, useState, type CSSProperties } from 'react'
import { Info, Pencil } from 'lucide-react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  SERIES_CTA_MAX, SERIES_DESCRIPTION_MAX, SERIES_NAME_MAX, SERIES_SLUG_MAX,
  SERIES_ERRORS, seriesThemeVars, slugifySeries, validateSeriesFields, validateSeriesSlug, validateSeriesTheme,
  type SeriesTheme,
} from '@betel/shared'
import { Tooltip } from '../../../ui/Tooltip'
import { api, type AdminSeries, type SeriesInput } from '../../api/client'
import { useToast } from '../../context/ToastContext'
import ImagePicker from '../content/ImagePicker'
import { isSameValue } from '../content/form-model'
import { DialogBody, DialogFooter } from '../ui/Dialog'
import { BUTTON_DANGER, BUTTON_PRIMARY, BUTTON_QUIET, FIELD, FIELD_HINT, FIELD_SELECT, FieldLabel } from '../ui/form'
import MarkdownEditor from '../ui/MarkdownEditor'
import FeaturedPicker from './FeaturedPicker'
import { seriesErrorMessage } from './series-errors'
import SeriesThemeEditor from './SeriesThemeEditor'

type Fields = {
  name: string; slug: string; description: string; coverImage: string; link: string; ctaText: string
  theme: SeriesTheme | null; featuredItemIds: string[]
}

function seriesToFields(s?: AdminSeries | null): Fields {
  return {
    name: s?.name ?? '',
    slug: s?.slug ?? '',
    description: s?.description ?? '',
    coverImage: s?.coverImage ?? '',
    link: s?.link ?? '',
    ctaText: s?.ctaText ?? '',
    theme: s?.theme ?? null,
    featuredItemIds: s?.featuredItemIds ?? [],
  }
}

function fieldsToInput(f: Fields): SeriesInput {
  return {
    slug: f.slug.trim(),
    name: f.name.trim(),
    description: f.description,
    coverImage: f.coverImage || null,
    link: f.link.trim() || null,
    ctaText: f.ctaText.trim() || null,
    theme: f.theme,
    featuredItemIds: f.featuredItemIds,
  }
}

const TRANSLATABLE: Array<{ key: 'name' | 'description' | 'ctaText'; label: string; multiline?: boolean; maxLength: number }> = [
  { key: 'name', label: 'Nume', maxLength: SERIES_NAME_MAX },
  { key: 'description', label: 'Descriere', multiline: true, maxLength: SERIES_DESCRIPTION_MAX },
  { key: 'ctaText', label: 'Text buton', maxLength: SERIES_CTA_MAX },
]

function nonEmpty(values: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(values).filter(([, v]) => v))
}

const SLUG_ERRORS: readonly string[] = [
  SERIES_ERRORS.slugPattern, SERIES_ERRORS.slugLength, SERIES_ERRORS.slugInUse, SERIES_ERRORS.slugLocked,
]
const isSlugError = (message: string) => SLUG_ERRORS.some(e => message.includes(e))

const DISCARD_TRANSLATION = 'Ai modificări nesalvate în traducerea curentă. Renunți la ele?'

/**
 * Series fields (spec 10, FR-116 – FR-119), hosted by `SeriesDialog`. Performs its own API
 * calls (create/update and per-locale translations) and reports dirty / busy state.
 */
export default function SeriesForm({ series, onCancel, onSaved, onDirtyChange, onBusyChange }: {
  /** Present in edit mode. */
  series?: AdminSeries | null
  onCancel: () => void
  onSaved: (saved: AdminSeries | null) => void
  onDirtyChange?: (dirty: boolean) => void
  onBusyChange?: (busy: boolean) => void
}) {
  const { toast } = useToast()
  const qc = useQueryClient()
  const isEdit = !!series
  // BR-068: the slug is locked once the series was published.
  const slugLocked = !!series?.firstPublishedAt
  const [initial] = useState<Fields>(() => seriesToFields(series))
  const [form, setForm] = useState<Fields>(initial)
  // The slug follows the name until the editor types in it (an existing custom slug counts).
  // The slug input stays hidden behind the URL preview until the editor asks to change it.
  const [slugEditing, setSlugEditing] = useState(false)
  const [slugTouched, setSlugTouched] = useState(() => !!series && series.slug !== slugifySeries(series.name))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const [transLocale, setTransLocale] = useState('')
  const [transForm, setTransForm] = useState<Record<string, string>>({})
  const [transBaseline, setTransBaseline] = useState<Record<string, string>>({})

  const { data: langData } = useQuery({
    queryKey: ['admin-languages'],
    queryFn: () => api.languages.list(),
    staleTime: 60_000,
  })
  const { data: translations } = useQuery({
    queryKey: ['series-translations', series?.id],
    queryFn: () => api.series.listTranslations(series!.id),
    enabled: isEdit,
  })
  const languages = (langData?.languages ?? []).filter(l => !l.isDefault && l.enabled)
  const isTranslating = isEdit && transLocale !== ''

  useEffect(() => {
    if (!transLocale || !translations) { setTransForm({}); setTransBaseline({}); return }
    const existing = translations.find(t => t.locale === transLocale)
    const populated: Record<string, string> = {}
    for (const f of TRANSLATABLE) populated[f.key] = existing?.[f.key] ?? ''
    setTransForm(populated)
    setTransBaseline(populated)
  }, [transLocale, translations])

  const formDirty = !isSameValue(form, initial)
  const transDirty = isTranslating && !isSameValue(nonEmpty(transForm), nonEmpty(transBaseline))
  const dirty = formDirty || transDirty
  // Switching language loads the other translation: unsaved edits of this one are confirmed first.
  const changeLocale = (code: string) => {
    if (transDirty && !confirm(DISCARD_TRANSLATION)) return
    setTransLocale(code)
  }
  // A translated CTA text is shown only with a Romanian one (FR-119), so it is offered only then.
  const translatable = TRANSLATABLE.filter(f => f.key !== 'ctaText' || !!series?.ctaText)
  useEffect(() => { onDirtyChange?.(dirty) }, [dirty])  // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { onBusyChange?.(busy) }, [busy])     // eslint-disable-line react-hooks/exhaustive-deps

  const setName = (name: string) =>
    setForm(f => ({ ...f, name, slug: slugTouched || slugLocked ? f.slug : slugifySeries(name) }))
  const set = (patch: Partial<Fields>) => setForm(f => ({ ...f, ...patch }))

  const validate = (): string | null => {
    const input = fieldsToInput(form)
    if (!slugLocked) {
      const slugError = validateSeriesSlug(input.slug)
      if (slugError) return slugError
    }
    return validateSeriesFields(input) ?? validateSeriesTheme(form.theme)
  }

  const submit = async () => {
    setError('')
    if (!isTranslating) {
      const invalid = validate()
      if (invalid) {
        if (isSlugError(invalid)) setSlugEditing(true)
        setError(seriesErrorMessage(invalid))
        return
      }
    }
    setBusy(true)
    try {
      if (isTranslating) {
        const values = nonEmpty(transForm)
        await api.series.upsertTranslation(series!.id, transLocale, {
          name: values.name ?? null,
          description: values.description ?? null,
          ctaText: values.ctaText ?? null,
        })
        setTransBaseline(transForm)
        qc.invalidateQueries({ queryKey: ['series-translations', series!.id] })
        toast('Traducere salvată')
      } else {
        const input = fieldsToInput(form)
        let saved: AdminSeries | null
        if (series) {
          const before = fieldsToInput(initial)
          const patch: Partial<SeriesInput> = {}
          for (const key of Object.keys(input) as Array<keyof SeriesInput>) {
            if (key === 'slug' && slugLocked) continue
            if (!isSameValue(input[key], before[key])) (patch as Record<string, unknown>)[key] = input[key]
          }
          saved = await api.series.update(series.id, patch)
          toast('Serie salvată')
        } else {
          // A new series has no theme or featured items unless they were chosen.
          const { theme, featuredItemIds, ...fields } = input
          saved = await api.series.create({
            ...fields, ...(theme && { theme }), ...(featuredItemIds?.length && { featuredItemIds }),
          })
          toast('Serie creată')
        }
        setBusy(false)
        onSaved(saved ?? null)
        return
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e)
      if (isSlugError(message)) setSlugEditing(true)
      setError(seriesErrorMessage(message))
    }
    setBusy(false)
  }

  const removeTranslation = async () => {
    if (!confirm('Sigur vrei să ștergi această traducere?')) return
    setBusy(true)
    try {
      await api.series.removeTranslation(series!.id, transLocale)
      qc.invalidateQueries({ queryKey: ['series-translations', series!.id] })
      toast('Traducere ștearsă')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally { setBusy(false) }
  }

  // The cover's preview sits on the series' background, in the admin's current mode (FR-139).
  const themeVars = seriesThemeVars(form.theme)
  const coverPreview = themeVars ? { 'data-series-theme': '', style: themeVars as CSSProperties } : {}

  const canSubmit = !busy && (isTranslating || form.name.trim() !== '')

  return (
    <div className="flex flex-col flex-1 min-h-0" data-testid={isEdit ? 'series-edit-form' : 'series-create-form'}>
      <DialogBody className="space-y-5">
        {isEdit && languages.length > 0 && (
          <div className="flex items-end gap-x-4 gap-y-2 flex-wrap">
            <div className="w-full sm:w-auto">
              <FieldLabel htmlFor="series-locale">Limbă</FieldLabel>
              <select id="series-locale" value={transLocale} onChange={e => changeLocale(e.target.value)}
                data-testid="series-locale-select"
                className={FIELD_SELECT}>
                <option value="">Română (original)</option>
                {languages.map(l => <option key={l.code} value={l.code}>{l.name}</option>)}
              </select>
            </div>
            {translations && translations.length > 0 && (
              <div className="flex items-center gap-1.5 sm:pb-2.5">
                <span className="text-xs text-(--muted) font-content">Traduceri:</span>
                {translations.map(t => (
                  <span key={t.locale}
                    className={`px-1.5 py-0.5 text-[10px] uppercase tracking-wider font-content ${
                      t.locale === transLocale
                        ? 'bg-(--accent) text-(--on-accent)'
                        : 'bg-(--surface) theme-card text-(--muted)'}`}>
                    {t.locale.toUpperCase()}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {error && <p role="alert" data-testid="series-form-error" className="text-(--danger) text-sm font-content">{error}</p>}

        {isTranslating ? (
          <div className="space-y-5">
            {translatable.map(f => (
              <div key={f.key}>
                <FieldLabel htmlFor={`series-trans-${f.key}`}>{f.label}</FieldLabel>
                {f.multiline ? (
                  // One editor per language: its undo history never reaches another translation.
                  <MarkdownEditor key={transLocale} id={`series-trans-${f.key}`} rows={6} maxLength={f.maxLength}
                    value={transForm[f.key] ?? ''}
                    onChange={v => setTransForm(p => ({ ...p, [f.key]: v }))}
                    placeholder={series?.[f.key] ?? ''}
                    testId={`series-trans-${f.key}`} />
                ) : (
                  <input id={`series-trans-${f.key}`} maxLength={f.maxLength}
                    value={transForm[f.key] ?? ''}
                    onChange={e => setTransForm(p => ({ ...p, [f.key]: e.target.value }))}
                    placeholder={series?.[f.key] ?? ''}
                    data-testid={`series-trans-${f.key}`}
                    className={`${FIELD} placeholder:text-(--muted)/40`} />
                )}
              </div>
            ))}
            <p className="text-xs text-(--muted) font-content">Linkul și imaginea sunt aceleași în toate limbile.</p>
          </div>
        ) : (<>
          <div>
            <FieldLabel htmlFor="series-name">Nume *</FieldLabel>
            <input id="series-name" value={form.name} maxLength={SERIES_NAME_MAX}
              onChange={e => setName(e.target.value)}
              placeholder="ex. Girls Gathering"
              data-testid="series-name-input"
              className={FIELD} />
          </div>

          <SlugField
            slug={form.slug}
            locked={slugLocked}
            editing={slugEditing}
            onEdit={() => setSlugEditing(true)}
            onChange={slug => { setSlugTouched(true); set({ slug }) }}
          />

          <div>
            <FieldLabel htmlFor="series-description">Descriere</FieldLabel>
            <MarkdownEditor id="series-description" rows={6} maxLength={SERIES_DESCRIPTION_MAX}
              value={form.description}
              onChange={description => set({ description })}
              placeholder="Ce este și cui se adresează."
              testId="series-description-input" />
          </div>

          <ImagePicker
            label="Imagine copertă" note="(opțional)"
            value={form.coverImage}
            onChange={url => set({ coverImage: url })}
            testId="series-cover-input"
            hint="Se afișează întreagă, la proporțiile ei. Recomandat: cel puțin 1600 px lățime, pentru că imaginile mici nu sunt mărite."
            wholePreview={coverPreview}
          />

          <SeriesThemeEditor value={form.theme} onChange={theme => set({ theme })} seriesName={form.name} />

          <div className="flex flex-col sm:flex-row gap-5 sm:gap-3">
            <div className="flex-1">
              <FieldLabel htmlFor="series-link" note="(opțional)">Link</FieldLabel>
              <input id="series-link" value={form.link} placeholder="https://..."
                onChange={e => set({ link: e.target.value })}
                data-testid="series-link-input"
                className={FIELD} />
            </div>
            <div className="flex-1">
              <FieldLabel htmlFor="series-cta" note="(opțional)">Text buton</FieldLabel>
              <input id="series-cta" value={form.ctaText} maxLength={SERIES_CTA_MAX}
                placeholder="ex. Intră în grupul de WhatsApp"
                onChange={e => set({ ctaText: e.target.value })}
                data-testid="series-cta-input"
                className={FIELD} />
            </div>
          </div>

          <FeaturedPicker value={form.featuredItemIds} onChange={featuredItemIds => set({ featuredItemIds })} seriesId={series?.id} />
        </>)}
      </DialogBody>
      <DialogFooter>
        {isTranslating && translations?.some(t => t.locale === transLocale) && (
          <button type="button" onClick={removeTranslation} disabled={busy}
            className={BUTTON_DANGER}>
            Șterge traducerea
          </button>
        )}
        <div className="ml-auto flex items-center gap-3">
          <button type="button" onClick={onCancel} disabled={busy} data-testid="series-dialog-cancel"
            className={BUTTON_QUIET}>
            Anulează
          </button>
          <button type="button" onClick={submit} disabled={!canSubmit} data-testid="series-submit-btn"
            className={BUTTON_PRIMARY}>
            {busy ? 'Se salvează…' : isTranslating ? 'Salvează traducerea' : isEdit ? 'Salvează' : 'Salvează ciorna'}
          </button>
        </div>
      </DialogFooter>
    </div>
  )
}

/**
 * The series address (FR-117, BR-068): a preview of the public URL with an edit button that
 * reveals the slug input. Once the series was published the button becomes an info icon.
 */
function SlugField({ slug, locked, editing, onEdit, onChange }: {
  slug: string
  locked: boolean
  editing: boolean
  onEdit: () => void
  onChange: (slug: string) => void
}) {
  const host = typeof window === 'undefined' ? '' : window.location.host
  if (editing && !locked) {
    return (
      <div>
        <FieldLabel htmlFor="series-slug">Adresă (slug) *</FieldLabel>
        <div className="field-frame flex items-baseline">
          <span className="pl-3 text-sm font-content text-(--muted) select-none" aria-hidden="true">/serie/</span>
          <input id="series-slug" value={slug} maxLength={SERIES_SLUG_MAX} autoFocus
            aria-describedby="series-slug-hint"
            onChange={e => onChange(e.target.value.toLowerCase())}
            data-testid="series-slug-input"
            className="flex-1 min-w-0 pr-3 pl-0.5 py-2 text-base font-content" />
        </div>
        <p id="series-slug-hint" data-testid="series-slug-hint" className={FIELD_HINT}>
          Litere mici, cifre și cratime. Se poate schimba până la prima publicare.
        </p>
      </div>
    )
  }
  return (
    <div data-testid="series-slug-preview">
      <FieldLabel>Link</FieldLabel>
      <div className="flex items-center gap-2 min-w-0">
        <p className="min-w-0 truncate text-sm font-content text-(--muted)" data-testid="series-slug-url">
          {host}/serie/<span className="text-(--text)">{slug || '…'}</span>
        </p>
        {locked ? (
          <Tooltip label="Link-ul seriei nu mai poate fi modificat după prima publicare." toggleable
            testId="series-slug-locked-tooltip">
            <button type="button" data-testid="series-slug-locked-info" aria-label="Informații despre link"
              className="shrink-0 w-7 h-7 inline-flex items-center justify-center text-(--muted) hover:text-(--text) cursor-help">
              <Info size={15} aria-hidden="true" />
            </button>
          </Tooltip>
        ) : (
          <button type="button" onClick={onEdit} data-testid="series-slug-edit"
            className="shrink-0 inline-flex items-center gap-1.5 px-2 py-1 text-[10px] tracking-widest uppercase font-content
                       text-(--muted) bg-(--surface-2) hover:bg-(--surface-3) hover:text-(--text) transition-colors">
            <Pencil size={12} aria-hidden="true" />
            Editează
          </button>
        )}
      </div>
    </div>
  )
}
