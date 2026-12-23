import { useEffect, useState } from 'react'
import type { Site } from '../../api/client'
import { DialogBody, DialogFooter } from '../ui/Dialog'
import { BUTTON_PRIMARY, BUTTON_QUIET, Choice, ChoiceGroup, FIELD, FieldLabel } from '../ui/form'
import { isSameValue } from './form-model'

/**
 * Group title, site scope (empty = all sites) and the phone card-deck switch, shared by
 * "Grup nou" and "Editează grupul" (FR-114). Test ids are those of the former inline forms.
 */
export default function GroupForm({ groupId, initialTitle = '', initialSites = [], initialSectionPreview = true, availableSites, busy, error, onSubmit, onCancel, onDirtyChange }: {
  /** Present when editing. */
  groupId?: string
  initialTitle?: string
  initialSites?: string[]
  /** Phone section preview (card deck) for this group, on by default. */
  initialSectionPreview?: boolean
  availableSites: Site[]
  busy: boolean
  error: string
  onSubmit: (title: string, sites: string[], sectionPreview: boolean) => void
  onCancel: () => void
  onDirtyChange: (dirty: boolean) => void
}) {
  const isEdit = !!groupId
  const [title, setTitle] = useState(initialTitle)
  const [sites, setSites] = useState<string[]>(initialSites)
  const [sectionPreview, setSectionPreview] = useState(initialSectionPreview)
  const dirty = title !== initialTitle || !isSameValue(sites, initialSites) || sectionPreview !== initialSectionPreview
  useEffect(() => { onDirtyChange(dirty) }, [dirty])  // eslint-disable-line react-hooks/exhaustive-deps

  const toggleSite = (slug: string) =>
    setSites(prev => prev.includes(slug) ? prev.filter(s => s !== slug) : [...prev, slug])
  const canSubmit = !busy && title.trim() !== ''
  const submit = () => { if (canSubmit) onSubmit(title, sites, sectionPreview) }

  return (
    <div
      className="flex flex-col flex-1 min-h-0"
      data-testid={isEdit ? `edit-group-panel-${groupId}` : 'create-group-form'}
    >
      <DialogBody className="space-y-5">
        <div>
          <FieldLabel htmlFor="group-form-title">Titlu grup *</FieldLabel>
          <input
            id="group-form-title"
            value={title}
            onChange={e => setTitle(e.target.value)}
            placeholder={isEdit ? undefined : 'ex. Anunțuri duminică'}
            data-testid={isEdit ? `edit-group-title-${groupId}` : 'create-group-title'}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); submit() } }}
            className={FIELD}
          />
        </div>
        {availableSites.length > 0 && (
          <ChoiceGroup label="Locații" note="(gol = toate)">
            {availableSites.map(s => (
              <Choice key={s.slug} label={s.name}
                checked={sites.includes(s.slug)}
                onChange={() => toggleSite(s.slug)}
                data-testid={isEdit ? `edit-group-site-${s.slug}` : `create-group-site-${s.slug}`} />
            ))}
          </ChoiceGroup>
        )}
        <Choice
          label="Pachet de carduri pe telefon"
          hint="Pe telefon, un grup cu mai mult de 3 elemente apare ca un pachet prin care se glisează. Debifat, grupul se afișează mereu ca listă."
          hintId="group-form-section-preview-hint"
          checked={sectionPreview}
          onChange={e => setSectionPreview(e.target.checked)}
          data-testid={isEdit ? 'edit-group-section-preview' : 'create-group-section-preview'}
        />
        {error && <p role="alert" className="text-(--danger) text-sm font-content">{error}</p>}
      </DialogBody>
      <DialogFooter>
        <div className="ml-auto flex items-center gap-3">
          <button type="button" onClick={onCancel} disabled={busy} data-testid="group-dialog-cancel"
            className={BUTTON_QUIET}>
            Anulează
          </button>
          <button type="button" onClick={submit} disabled={!canSubmit}
            data-testid={isEdit ? `edit-group-save-${groupId}` : 'create-group-submit'}
            className={BUTTON_PRIMARY}>
            {busy ? 'Se salvează…' : isEdit ? 'Salvează' : 'Creează'}
          </button>
        </div>
      </DialogFooter>
    </div>
  )
}
