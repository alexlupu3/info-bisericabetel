import { useState, useEffect, useRef } from 'react'
import { Link2 } from 'lucide-react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { LOCATION_MAX_LENGTH, LOCATION_SOFT_LENGTH } from '@betel/shared'
import { api, type ContentItem, type Group, type Site } from '../../api/client'
import { useToast } from '../../context/ToastContext'
import { typeLabel } from '../../labels'
import ShortLinksTab from './ShortLinksTab'
import ImagePicker from './ImagePicker'
import MarkdownEditor from '../ui/MarkdownEditor'
import RichtextEditor from './RichtextEditor'
import SiteLinkOverrides from './SiteLinkOverrides'
import SeriesPicker from '../series/SeriesPicker'
import { seriesErrorMessage } from '../series/series-errors'
import { CONTENT_TYPES, formToPayload, itemToForm, isSameValue, type FormData } from './form-model'
import { DialogBody, DialogFooter } from '../ui/Dialog'
import { BUTTON_DANGER, BUTTON_PRIMARY, BUTTON_QUIET, Choice, ChoiceGroup, FIELD, FIELD_HINT, FIELD_SELECT, FieldLabel } from '../ui/form'

// ── Translatable fields per content type ──────────────────────────────────────

const TRANSLATABLE_FIELDS: Record<string, Array<{ key: string; label: string; multiline?: boolean; maxLength?: number }>> = {
  card: [
    { key: 'title', label: 'Titlu' },
    { key: 'description', label: 'Descriere', multiline: true },
    { key: 'cta', label: 'Text buton' },
    { key: 'location', label: 'Loc de desfășurare', maxLength: LOCATION_MAX_LENGTH },
  ],
  richtext: [
    { key: 'title', label: 'Titlu' },
    { key: 'body', label: 'Conținut', multiline: true },
  ],
  poster: [
    { key: 'name', label: 'Nume' },
  ],
  video: [
    { key: 'title', label: 'Titlu' },
  ],
}

// Live length counter for the location input (FR-091): UTF-16 code units, the same
// measure as maxLength and the API; the accent and hint only advise above the soft limit.
function LocationCounter({ value, testId }: { value: string; testId: string }) {
  const long = value.length > LOCATION_SOFT_LENGTH
  return (
    <p className="mt-1.5 text-xs font-content">
      <span data-testid={testId} className={long ? 'text-(--accent)' : 'text-(--muted)'}>
        {value.length} / {LOCATION_MAX_LENGTH}
      </span>
      {long && (
        <span data-testid={testId.replace(/counter$/, 'soft-hint')} className="ml-2 text-(--muted)">
          Peste {LOCATION_SOFT_LENGTH} de caractere, textul se întinde pe două rânduri pe telefon.
        </span>
      )}
    </p>
  )
}

// Translation values that count: empty inputs are not saved (and are not a change).
function nonEmpty(values: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(values).filter(([, v]) => v))
}

const LOCALE_IMAGE_FIELDS: Record<string, Array<{ key: string; label: string; note: string }>> = {
  card:   [{ key: 'thumbnail', label: 'Miniatură', note: '(per limbă)' }],
  poster: [{ key: 'imageUrl', label: 'Imagine', note: '(per limbă)' }],
}

// ── Content form ───────────────────────────────────────────────────────────────

/**
 * The content item form, hosted by `ContentDialog` (spec 09): it renders its scrolling
 * body and its footer actions into the dialog, and reports whether it has unsaved changes
 * (the Romanian form or a translation draft, compared with the values it opened with) and
 * whether a save is in flight.
 */
export default function ContentForm({ item, groups, availableSites, defaultGroupId, onCancel, onSaved, onDirtyChange, onBusyChange }: {
  item?: ContentItem | null
  groups: Group[]
  availableSites: Site[]
  defaultGroupId?: string
  /** "Anulează" / "Închide": the dialog decides whether to ask first. */
  onCancel: () => void
  /** A Romanian create or edit was saved; `saved` is the API's item. */
  onSaved: (saved: ContentItem | null) => void
  onDirtyChange?: (dirty: boolean) => void
  onBusyChange?: (busy: boolean) => void
}) {
  const { toast } = useToast()
  const [activeTab, setActiveTab] = useState<'edit' | 'short-links'>('edit')
  const [initialForm] = useState<FormData>(() => {
    const base = itemToForm(item)
    if (!item && defaultGroupId) return { ...base, groupId: defaultGroupId }
    return base
  })
  const [form, setForm] = useState<FormData>(initialForm)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  // Translation mode state
  const [transLocale, setTransLocale] = useState('')  // '' = editing original
  const [transForm, setTransForm] = useState<Record<string, string>>({})
  // The translation values as loaded (or last saved): a draft differs from them.
  const [transBaseline, setTransBaseline] = useState<Record<string, string>>({})

  // Fetch available languages (non-default, enabled)
  const { data: langData } = useQuery({
    queryKey: ['admin-languages'],
    queryFn: () => api.languages.list(),
    staleTime: 60_000,
  })

  // Fetch existing translations for this item
  const qc = useQueryClient()
  const { data: existingTranslations } = useQuery({
    queryKey: ['content-translations', item?.id],
    queryFn: () => api.content.listTranslations(item!.id),
    enabled: !!item,
  })

  // Every series, drafts included (FR-118); shares the Serii page's cache.
  const { data: seriesList } = useQuery({
    queryKey: ['admin-series'],
    queryFn: () => api.series.list(),
    staleTime: 30_000,
  })

  const nonDefaultLanguages = (langData?.languages ?? []).filter(l => !l.isDefault && l.enabled)
  const isEdit = !!item
  const isTranslating = isEdit && transLocale !== ''

  // Populate transForm when locale changes
  useEffect(() => {
    if (!transLocale || !existingTranslations) {
      setTransForm({})
      setTransBaseline({})
      return
    }
    const allFields = [
      ...(TRANSLATABLE_FIELDS[form.type] ?? []),
      ...(LOCALE_IMAGE_FIELDS[form.type] ?? []),
    ]
    const existing = existingTranslations.translations.find(t => t.locale === transLocale)
    const sourceData = (existing?.data ?? {}) as Record<string, string>
    const populated: Record<string, string> = {}
    for (const f of allFields) {
      populated[f.key] = sourceData[f.key] ?? ''
    }
    setTransForm(populated)
    setTransBaseline(populated)
  }, [transLocale, existingTranslations, form.type])

  // Dirty = differs from the opening values (typing and reverting is not a change; BR-060).
  const formDirty = !isSameValue(formToPayload(form), formToPayload(initialForm))
  const transDirty = isTranslating && !isSameValue(nonEmpty(transForm), nonEmpty(transBaseline))
  const dirty = formDirty || transDirty
  // Switching language loads the other translation: unsaved edits of this one are confirmed first.
  const changeLocale = (code: string) => {
    if (transDirty && !confirm('Ai modificări nesalvate în traducerea curentă. Renunți la ele?')) return
    setTransLocale(code)
  }
  useEffect(() => { onDirtyChange?.(dirty) }, [dirty])  // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { onBusyChange?.(busy) }, [busy])     // eslint-disable-line react-hooks/exhaustive-deps

  const set = (patch: Partial<FormData>) => setForm(f => ({ ...f, ...patch }))
  const toggleSite = (slug: string) =>
    set({ sites: form.sites.includes(slug) ? form.sites.filter(s => s !== slug) : [...form.sites, slug] })

  const setTrans = (key: string, value: string) =>
    setTransForm(prev => ({ ...prev, [key]: value }))

  // A new error is scrolled into view: the form may be scrolled down to the buttons.
  const errorRef = useRef<HTMLParagraphElement>(null)
  useEffect(() => { if (error) errorRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [error])

  const submit = async () => {
    setError('')
    // The title is the first line of a Richtext's content; the text under it is required.
    if (!isTranslating && form.type === 'richtext' && !form.body.trim()) {
      setError(form.title.trim() ? 'Scrie și textul blocului, sub titlu.' : 'Scrie conținutul blocului.')
      return
    }
    setBusy(true)
    try {
      if (isTranslating) {
        // Filter out empty values
        const data = nonEmpty(transForm)
        await api.content.upsertTranslation(item!.id, transLocale, data)
        // The dialog stays open so more locales can be filled in (D-5); the saved values
        // become the new baseline, so the form is clean again.
        setTransBaseline(transForm)
        qc.invalidateQueries({ queryKey: ['content-translations', item!.id] })
        toast('Traducere salvată')
      } else {
        const payload = formToPayload(form)
        let saved: ContentItem | null
        if (item) { saved = await api.content.update(item.id, payload); toast('Salvat') }
        else       { saved = await api.content.create(payload); toast('Element creat') }
        setBusy(false)
        onSaved(saved ?? null)
        return
      }
    } catch (e: any) { setError(seriesErrorMessage(e.message)) }
    setBusy(false)
  }

  // Get the original Romanian value for a field (used as placeholder in translation mode)
  const getOriginalValue = (key: string): string => {
    const d = (item?.data ?? {}) as Record<string, string>
    return d[key] ?? ''
  }

  return (
    <div className="flex flex-col flex-1 min-h-0"
         data-testid={isEdit ? 'edit-form' : 'create-form'}>
      {/* Tab bar — only shown when editing an existing item */}
      {isEdit && (
        <div className="flex px-5 pb-2 shrink-0">
          <button
            onClick={() => setActiveTab('edit')}
            data-testid="tab-edit"
            className={`px-4 min-h-10 text-xs tracking-widest uppercase font-content transition-colors
              ${activeTab === 'edit'
                ? 'theme-selected text-(--accent)'
                : 'text-(--muted) hover:text-(--text)'}`}
          >
            Editează
          </button>
          <button
            onClick={() => setActiveTab('short-links')}
            data-testid="tab-short-links"
            className={`flex items-center gap-1.5 px-4 min-h-10 text-xs tracking-widest uppercase font-content transition-colors
              ${activeTab === 'short-links'
                ? 'theme-selected text-(--accent)'
                : 'text-(--muted) hover:text-(--text)'}`}
          >
            <Link2 size={12} />
            Link-uri scurte
          </button>
        </div>
      )}

      {/* Short links tab */}
      {isEdit && activeTab === 'short-links' && (
        <>
          <DialogBody>
            <ShortLinksTab
              itemId={item!.id}
              itemData={item!.data}
              availableSites={availableSites}
            />
          </DialogBody>
          <DialogFooter>
            <button type="button" onClick={onCancel} data-testid="content-dialog-cancel"
              className={`ml-auto ${BUTTON_QUIET}`}>
              Închide
            </button>
          </DialogFooter>
        </>
      )}

      {/* Edit tab (or create form) */}
      {(!isEdit || activeTab === 'edit') && (<>
      <DialogBody className="space-y-5">

      {/* Language selector — only in edit mode and when non-default languages exist */}
      {isEdit && nonDefaultLanguages.length > 0 && (
        <div className="flex items-end gap-x-4 gap-y-2 flex-wrap">
          <div className="w-full sm:w-auto">
            <FieldLabel htmlFor="content-locale">Limbă</FieldLabel>
            <select
              id="content-locale"
              value={transLocale}
              onChange={e => changeLocale(e.target.value)}
              data-testid="translation-locale-select"
              className={FIELD_SELECT}>
              <option value="">Română (original)</option>
              {nonDefaultLanguages.map(l => (
                <option key={l.code} value={l.code}>{l.name}</option>
              ))}
            </select>
          </div>
          {/* Translation status badges */}
          {existingTranslations && existingTranslations.translations.length > 0 && (
            <div className="flex items-center gap-1.5 sm:pb-2.5">
              <span className="text-xs text-(--muted) font-content">Traduceri:</span>
              {existingTranslations.translations.map(t => (
                <span
                  key={t.locale}
                  className={`px-1.5 py-0.5 text-[10px] uppercase tracking-wider font-content ${
                    t.locale === transLocale
                      ? 'bg-(--accent) text-(--on-accent)'
                      : 'bg-(--surface) theme-card text-(--muted)'
                  }`}>
                  {t.locale.toUpperCase()}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {error && <p ref={errorRef} role="alert" data-testid="content-form-error" className="text-(--danger) text-sm font-content scroll-mt-16">{error}</p>}

      {/* Translation mode — show translatable text fields and optional locale-specific images */}
      {isTranslating ? (
        <div className="space-y-5">
          {form.type === 'richtext' && (
            <div>
              <FieldLabel htmlFor="trans-richtext">Conținut</FieldLabel>
              {/* One editor per language: its undo history never reaches another translation. */}
              <RichtextEditor key={transLocale} id="trans-richtext"
                title={transForm.title ?? ''}
                body={transForm.body ?? ''}
                onChange={(title, body) => setTransForm(prev => ({ ...prev, title, body }))}
                titlePlaceholder={getOriginalValue('title') || 'Titlu (opțional)'}
                bodyPlaceholder={getOriginalValue('body').split('\n')[0]}
                testId="trans-body-input" />
              <p className={FIELD_HINT}>Prima linie (Titlu 1) este titlul blocului.</p>
            </div>
          )}
          {(TRANSLATABLE_FIELDS[form.type] ?? []).filter(() => form.type !== 'richtext').map(field => (
            <div key={field.key}>
              <FieldLabel htmlFor={`trans-${field.key}`}>{field.label}</FieldLabel>
              {field.multiline ? (
                <MarkdownEditor
                  key={transLocale}
                  id={`trans-${field.key}`}
                  value={transForm[field.key] ?? ''}
                  onChange={v => setTrans(field.key, v)}
                  placeholder={getOriginalValue(field.key)}
                  rows={field.key === 'body' ? 5 : 3}
                  newlines={field.key === 'body' ? 'paragraph' : 'commonmark'}
                  ariaLabel={field.label}
                  testId={`trans-${field.key}-input`} />
              ) : (
                <input
                  id={`trans-${field.key}`}
                  value={transForm[field.key] ?? ''}
                  onChange={e => setTrans(field.key, e.target.value)}
                  placeholder={getOriginalValue(field.key)}
                  maxLength={field.maxLength}
                  data-testid={`trans-${field.key}-input`}
                  className={`${FIELD} placeholder:text-(--muted)/40`} />
              )}
              {field.maxLength && <LocationCounter value={transForm[field.key] ?? ''} testId={`trans-${field.key}-counter`} />}
            </div>
          ))}
          {(LOCALE_IMAGE_FIELDS[form.type] ?? []).map(field => (
            <ImagePicker
              key={field.key}
              label={field.label}
              note={field.note}
              value={transForm[field.key] ?? ''}
              onChange={url => setTrans(field.key, url)}
              testId={`trans-${field.key}-input`}
            />
          ))}
        </div>
      ) : (<>
        {/* Original form — unchanged */}
        {!isEdit && (
          <div>
            <FieldLabel htmlFor="content-type">Tip</FieldLabel>
            <select id="content-type" value={form.type} onChange={e => set({ type: e.target.value })}
              data-testid="create-type-select"
              className={FIELD_SELECT}>
              {CONTENT_TYPES.map(t => <option key={t} value={t}>{typeLabel(t)}</option>)}
            </select>
          </div>
        )}

        {form.type === 'card' && (
          <div>
            <FieldLabel htmlFor="content-title">Titlu *</FieldLabel>
            <input id="content-title" value={form.title} onChange={e => set({ title: e.target.value })}
              data-testid="create-title-input"
              className={FIELD} />
          </div>
        )}

        {form.type === 'richtext' && (
          <div>
            <FieldLabel htmlFor="content-body">Conținut *</FieldLabel>
            <RichtextEditor id="content-body" title={form.title} body={form.body}
              onChange={(title, body) => set({ title, body })}
              testId="create-body-input" />
            <p className={FIELD_HINT}>Prima linie (Titlu 1) este titlul blocului.</p>
          </div>
        )}

        {form.type === 'card' && (<>
          <ImagePicker
            label="Miniatură" note="(opțional)"
            value={form.thumbnail}
            onChange={url => set({ thumbnail: url })}
            testId="create-thumbnail-input"
          />
          <div>
            <FieldLabel htmlFor="content-description">Descriere</FieldLabel>
            <MarkdownEditor id="content-description" value={form.description} onChange={description => set({ description })}
              testId="create-description-input" rows={3} newlines="commonmark" />
          </div>
          <div className="flex flex-col sm:flex-row gap-5 sm:gap-3">
            <div className="flex-1">
              <FieldLabel htmlFor="content-link">Link CTA</FieldLabel>
              <input id="content-link" value={form.link} onChange={e => set({ link: e.target.value })} placeholder="https://..."
                data-testid="create-link-input"
                className={FIELD} />
            </div>
            <div className="flex-1">
              <FieldLabel htmlFor="content-cta" note="(opțional)">Text buton</FieldLabel>
              <input id="content-cta" value={form.cta} onChange={e => set({ cta: e.target.value })} placeholder="ex: Înregistrează-te"
                data-testid="create-cta-input"
                className={FIELD} />
            </div>
          </div>
          <SiteLinkOverrides form={form} set={set} availableSites={availableSites} />
        </>)}

        {form.type === 'poster' && (<>
          <div>
            <FieldLabel htmlFor="content-name" note="(admin)">Nume</FieldLabel>
            <input id="content-name" value={form.name} onChange={e => set({ name: e.target.value })}
              placeholder="ex: Poster Paște 2025"
              data-testid="create-poster-name-input"
              className={FIELD} />
          </div>
          <ImagePicker
            label="Imagine *"
            value={form.imageUrl}
            onChange={url => set({ imageUrl: url })}
            testId="create-image-url-input"
          />
          <div>
            <FieldLabel htmlFor="content-link" note="(opțional)">Link</FieldLabel>
            <input id="content-link" value={form.link} onChange={e => set({ link: e.target.value })} placeholder="https://..."
              className={FIELD} />
          </div>
          <SiteLinkOverrides form={form} set={set} availableSites={availableSites} />
        </>)}

        {form.type === 'video' && (<>
          <div>
            <FieldLabel htmlFor="content-url">URL YouTube *</FieldLabel>
            <input id="content-url" value={form.url} onChange={e => set({ url: e.target.value })}
              placeholder="https://youtu.be/... sau ID"
              data-testid="create-url-input"
              className={FIELD} />
          </div>
          <div>
            <FieldLabel htmlFor="content-title" note="(opțional)">Titlu</FieldLabel>
            <input id="content-title" value={form.title} onChange={e => set({ title: e.target.value })}
              className={FIELD} />
          </div>
        </>)}

        {/* Shared date fields — available for all content types */}
        <div className="flex flex-wrap gap-x-3 gap-y-5">
          <div className="flex-1 min-w-40">
            <FieldLabel htmlFor="content-date" note="(opțional)">Dată</FieldLabel>
            <input id="content-date" type="date" value={form.date}
              onChange={e => {
                const v = e.target.value
                // An end date the new start date would pass is dropped, never kept as a
                // reversed range (the API rejects endDate < startDate).
                const endDate = v && form.endDate && form.endDate >= v ? form.endDate : ''
                set({
                  date: v,
                  endDate,
                  startTime: v && (!endDate || endDate === v) ? form.startTime : '',
                })
              }}
              data-testid="create-date-input"
              className={FIELD} />
          </div>
          {form.date && (
            <div className="flex-1 min-w-40">
              <FieldLabel htmlFor="content-end-date" note="(opțional)">Până la</FieldLabel>
              <input id="content-end-date" type="date" value={form.endDate} min={form.date}
                onChange={e => {
                  const v = e.target.value
                  set({ endDate: v, startTime: !v || v === form.date ? form.startTime : '' })
                }}
                data-testid="create-end-date-input"
                className={FIELD} />
              {form.endDate && form.endDate !== form.date && (
                <p data-testid="start-time-multiday-hint" className={FIELD_HINT}>
                  Ora de început se poate seta doar pentru evenimente de o singură zi.
                </p>
              )}
            </div>
          )}
          {form.date && (!form.endDate || form.endDate === form.date) && (
            <div className="flex-1 min-w-40">
              <FieldLabel htmlFor="content-start-time" note="(opțional)">Ora de început</FieldLabel>
              <input id="content-start-time" type="time" step="60" value={form.startTime} onChange={e => set({ startTime: e.target.value })}
                data-testid="create-start-time-input"
                className={FIELD} />
              <p className={FIELD_HINT}>Ora României, doar pentru evenimente de o singură zi.</p>
            </div>
          )}
        </div>

        {/* Event location (spec 07): cards only, directly below the dates row */}
        {form.type === 'card' && (
          <div>
            <FieldLabel htmlFor="content-location" note="(opțional)">Loc de desfășurare</FieldLabel>
            <input id="content-location" value={form.location} onChange={e => set({ location: e.target.value })}
              maxLength={LOCATION_MAX_LENGTH} placeholder="ex: Sala mare, etaj 1"
              data-testid="create-location-input"
              className={FIELD} />
            <LocationCounter value={form.location} testId="create-location-counter" />
          </div>
        )}

        <div className="space-y-3">
          <Choice
            label="Exclusiv unei locații"
            hint="Ascunde elementul din vizualizarea tuturor locațiilor."
            hintId="content-exclusive-hint"
            checked={form.exclusiveSite !== null}
            onChange={e => set(e.target.checked
              ? { exclusiveSite: availableSites[0]?.slug ?? null }
              : { exclusiveSite: null })}
            data-testid="exclusive-toggle"
          />

          {form.exclusiveSite === null ? (
            <ChoiceGroup label="Locații" note="(gol = toate)">
              {availableSites.map(s => (
                <Choice key={s.slug} label={s.name}
                  checked={form.sites.includes(s.slug)}
                  onChange={() => toggleSite(s.slug)}
                  data-testid={`site-check-${s.slug}`} />
              ))}
            </ChoiceGroup>
          ) : (
            <ChoiceGroup label="Locație" note="(obligatoriu)">
              {availableSites.map(s => (
                <Choice key={s.slug} label={s.name} type="radio" name="exclusive-site"
                  checked={form.exclusiveSite === s.slug}
                  onChange={() => set({ exclusiveSite: s.slug })}
                  data-testid={`exclusive-site-radio-${s.slug}`} />
              ))}
            </ChoiceGroup>
          )}
        </div>

        {/* Series (spec 10, FR-118): every content type, below the site scope */}
        <SeriesPicker
          value={form.seriesIds}
          series={seriesList ?? []}
          onChange={seriesIds => set({ seriesIds })}
        />
      </>)}

      </DialogBody>
      <DialogFooter>
        {isTranslating && existingTranslations?.translations.some(t => t.locale === transLocale) && (
          <button type="button" onClick={async () => {
            if (!confirm('Sigur vrei să ștergi această traducere?')) return
            setBusy(true)
            try {
              await api.content.removeTranslation(item!.id, transLocale)
              qc.invalidateQueries({ queryKey: ['content-translations', item!.id] })
              toast('Traducere ștearsă')
            } catch (e: any) { setError(e.message) } finally { setBusy(false) }
          }}
          disabled={busy}
          className={BUTTON_DANGER}>
            Șterge traducerea
          </button>
        )}
        <div className="ml-auto flex items-center gap-3">
          <button type="button" onClick={onCancel} disabled={busy} data-testid="content-dialog-cancel"
            className={BUTTON_QUIET}>
            Anulează
          </button>
          <button type="button" onClick={submit}
            disabled={busy || (form.exclusiveSite !== null && !availableSites.find(s => s.slug === form.exclusiveSite))}
            data-testid="create-submit-btn"
            className={BUTTON_PRIMARY}>
            {busy ? 'Se salvează…' : isTranslating ? 'Salvează traducerea' : isEdit ? 'Salvează' : 'Creează'}
          </button>
        </div>
      </DialogFooter>
      </>)}
    </div>
  )
}
