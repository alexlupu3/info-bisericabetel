import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  SERIES_CTA_MAX, SERIES_DESCRIPTION_MAX, SERIES_NAME_MAX, SERIES_SLUG_MAX,
  slugifySeries, validateSeriesFields, validateSeriesSlug,
} from '@betel/shared'
import { api, type AdminSeries, type SeriesInput } from '../../api/client'
import { useToast } from '../../context/ToastContext'
import ImagePicker from '../content/ImagePicker'
import { isSameValue } from '../content/form-model'
import { DialogBody, DialogFooter } from '../ui/Dialog'
import { seriesErrorMessage } from './series-errors'

type Fields = {
  name: string; slug: string; description: string; coverImage: string; link: string; ctaText: string
}

function seriesToFields(s?: AdminSeries | null): Fields {
  return {
    name: s?.name ?? '',
    slug: s?.slug ?? '',
    description: s?.description ?? '',
    coverImage: s?.coverImage ?? '',
    link: s?.link ?? '',
    ctaText: s?.ctaText ?? '',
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

const LABEL = 'block text-xs tracking-widest uppercase text-[var(--muted)] font-content mb-1'
const INPUT = 'w-full bg-[var(--field)] px-3 py-2 text-base font-content'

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
    return validateSeriesFields(input)
  }

  const submit = async () => {
    setError('')
    if (!isTranslating) {
      const invalid = validate()
      if (invalid) { setError(seriesErrorMessage(invalid)); return }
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
            if (input[key] !== before[key]) (patch as Record<string, unknown>)[key] = input[key]
          }
          saved = await api.series.update(series.id, patch)
          toast('Serie salvată')
        } else {
          saved = await api.series.create(input)
          toast('Serie creată')
        }
        setBusy(false)
        onSaved(saved ?? null)
        return
      }
    } catch (e) {
      setError(seriesErrorMessage(e instanceof Error ? e.message : String(e)))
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

  const canSubmit = !busy && (isTranslating || form.name.trim() !== '')

  return (
    <div className="flex flex-col flex-1 min-h-0" data-testid={isEdit ? 'series-edit-form' : 'series-create-form'}>
      <DialogBody className="space-y-4">
        {isEdit && languages.length > 0 && (
          <div className="flex items-center gap-3 flex-wrap">
            <div>
              <label htmlFor="series-locale" className={LABEL}>Limbă</label>
              <select id="series-locale" value={transLocale} onChange={e => setTransLocale(e.target.value)}
                data-testid="series-locale-select"
                className="bg-[var(--field)] px-3 py-2 text-base font-content">
                <option value="">Română (original)</option>
                {languages.map(l => <option key={l.code} value={l.code}>{l.name}</option>)}
              </select>
            </div>
            {translations && translations.length > 0 && (
              <div className="flex items-center gap-1.5 pt-4">
                <span className="text-xs text-[var(--muted)] font-content">Traduceri:</span>
                {translations.map(t => (
                  <span key={t.locale}
                    className={`px-1.5 py-0.5 text-[10px] uppercase tracking-wider font-content ${
                      t.locale === transLocale
                        ? 'bg-[var(--accent)] text-[var(--on-accent)]'
                        : 'bg-[var(--surface)] theme-card text-[var(--muted)]'}`}>
                    {t.locale.toUpperCase()}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {error && <p role="alert" data-testid="series-form-error" className="text-[var(--danger)] text-sm font-content">{error}</p>}

        {isTranslating ? (
          <div className="space-y-4">
            {TRANSLATABLE.map(f => (
              <div key={f.key}>
                <label htmlFor={`series-trans-${f.key}`} className={LABEL}>{f.label}</label>
                {f.multiline ? (
                  <textarea id={`series-trans-${f.key}`} rows={6} maxLength={f.maxLength}
                    value={transForm[f.key] ?? ''}
                    onChange={e => setTransForm(p => ({ ...p, [f.key]: e.target.value }))}
                    placeholder={series?.[f.key] ?? ''}
                    data-testid={`series-trans-${f.key}`}
                    className={`${INPUT} placeholder:text-[var(--muted)]/40`} />
                ) : (
                  <input id={`series-trans-${f.key}`} maxLength={f.maxLength}
                    value={transForm[f.key] ?? ''}
                    onChange={e => setTransForm(p => ({ ...p, [f.key]: e.target.value }))}
                    placeholder={series?.[f.key] ?? ''}
                    data-testid={`series-trans-${f.key}`}
                    className={`${INPUT} placeholder:text-[var(--muted)]/40`} />
                )}
              </div>
            ))}
            <p className="text-xs text-[var(--muted)] font-content">Linkul și imaginea sunt aceleași în toate limbile.</p>
          </div>
        ) : (<>
          <div>
            <label htmlFor="series-name" className={LABEL}>Nume *</label>
            <input id="series-name" value={form.name} maxLength={SERIES_NAME_MAX}
              onChange={e => setName(e.target.value)}
              placeholder="ex. Girls Gathering"
              data-testid="series-name-input"
              className={INPUT} />
          </div>

          <div>
            <label htmlFor="series-slug" className={LABEL}>Adresă (slug) *</label>
            <div className={`flex items-baseline bg-[var(--field)] ${slugLocked ? 'opacity-70' : ''}`}>
              <span className="pl-3 text-sm font-content text-[var(--muted)] select-none" aria-hidden="true">/serie/</span>
              <input id="series-slug" value={form.slug} maxLength={SERIES_SLUG_MAX}
                readOnly={slugLocked}
                aria-readonly={slugLocked || undefined}
                aria-describedby="series-slug-hint"
                onChange={e => { setSlugTouched(true); set({ slug: e.target.value.toLowerCase() }) }}
                data-testid="series-slug-input"
                className="flex-1 min-w-0 bg-transparent pr-3 pl-0.5 py-2 text-base font-content read-only:cursor-default" />
            </div>
            <p id="series-slug-hint" data-testid="series-slug-hint" className="mt-1 text-xs text-[var(--muted)] font-content">
              {slugLocked
                ? 'Adresa nu se mai poate schimba după publicare.'
                : 'Litere mici, cifre și cratime. Se poate schimba până la prima publicare.'}
            </p>
          </div>

          <div>
            <label htmlFor="series-description" className={LABEL}>Descriere (Markdown)</label>
            <textarea id="series-description" rows={6} maxLength={SERIES_DESCRIPTION_MAX}
              value={form.description}
              onChange={e => set({ description: e.target.value })}
              placeholder="Ce este și cui se adresează."
              data-testid="series-description-input"
              className={INPUT} />
          </div>

          <ImagePicker
            label="Imagine copertă (opțional)"
            value={form.coverImage}
            onChange={url => set({ coverImage: url })}
            testId="series-cover-input"
          />

          <div className="flex flex-col sm:flex-row gap-3">
            <div className="flex-1">
              <label htmlFor="series-link" className={LABEL}>Link (opțional)</label>
              <input id="series-link" value={form.link} placeholder="https://..."
                onChange={e => set({ link: e.target.value })}
                data-testid="series-link-input"
                className={INPUT} />
            </div>
            <div className="flex-1">
              <label htmlFor="series-cta" className={LABEL}>Text buton (opțional)</label>
              <input id="series-cta" value={form.ctaText} maxLength={SERIES_CTA_MAX}
                placeholder="ex. Intră în grupul de WhatsApp"
                onChange={e => set({ ctaText: e.target.value })}
                data-testid="series-cta-input"
                className={INPUT} />
            </div>
          </div>
        </>)}
      </DialogBody>
      <DialogFooter>
        {isTranslating && translations?.some(t => t.locale === transLocale) && (
          <button type="button" onClick={removeTranslation} disabled={busy}
            className="px-4 py-2 text-xs tracking-widest uppercase font-content text-[var(--danger)] hover:opacity-80 transition-colors disabled:opacity-40">
            Șterge traducerea
          </button>
        )}
        <div className="ml-auto flex items-center gap-3">
          <button type="button" onClick={onCancel} disabled={busy} data-testid="series-dialog-cancel"
            className="px-4 py-2 text-xs tracking-widest uppercase font-content text-[var(--muted)] hover:text-[var(--text)] transition-colors disabled:opacity-40">
            Anulează
          </button>
          <button type="button" onClick={submit} disabled={!canSubmit} data-testid="series-submit-btn"
            className="px-5 py-2 bg-[var(--text)] text-[var(--bg)] text-xs tracking-widest uppercase font-content
                        hover:bg-[var(--accent)] hover:text-[var(--on-accent)] transition-colors disabled:opacity-40 disabled:pointer-events-none">
            {busy ? 'Se salvează…' : isTranslating ? 'Salvează traducerea' : isEdit ? 'Salvează' : 'Salvează ciorna'}
          </button>
        </div>
      </DialogFooter>
    </div>
  )
}
