import { useId, useRef, useState } from 'react'
import Cropper from 'react-easy-crop'
import { useMutation } from '@tanstack/react-query'
import { api, type Site } from '../../api/client'
import { useUnsavedChanges } from '../../context/UnsavedChangesContext'
import Dialog, { DialogBody, DialogFooter } from '../ui/Dialog'
import DiscardConfirm from '../ui/DiscardConfirm'
import { BUTTON_PRIMARY, BUTTON_QUIET, FIELD_HINT, FieldLabel } from '../ui/form'
import { cropPhoto, type CropArea, type LoadedPhoto } from './crop-photo'

const MAX_ZOOM = 3
/** Narrower crops look soft on large screens (FR-151). */
const SHARP_WIDTH = 1200

/**
 * Positions a photo in the fixed 2:1 frame and uploads the crop (spec 17, FR-151). Same
 * dismissal and leave-page rules as the other form dialogs (BR-060).
 */
export default function HeaderPhotoDialog({ site, photo, onClose, onSaved, returnFocus }: {
  site: Site
  photo: LoadedPhoto
  onClose: () => void
  onSaved: (site: Site) => void
  returnFocus: () => HTMLElement | null
}) {
  const [crop, setCrop] = useState({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(1)
  const [area, setArea] = useState<CropArea | null>(null)
  const [dirty, setDirty] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const zoomId = useId()
  const helpId = useId()

  const save = useMutation({
    mutationFn: async (selected: CropArea) =>
      api.sites.setHeaderImage(site.slug, await cropPhoto(photo, selected), photo.name),
    onSuccess: saved => {
      unsaved.releaseSaved()
      onSaved(saved)
    },
  })
  const busy = save.isPending
  // A blocked navigation stays blocked while the upload is on its way.
  const busyRef = useRef(false)
  busyRef.current = busy
  const unsaved = useUnsavedChanges(dirty || busy, {
    onBlocked: () => { if (busyRef.current) unsaved.keepEditing(); else setConfirming(true) },
  })

  const keepEditing = () => { unsaved.keepEditing(); setConfirming(false) }
  const discard = () => {
    setConfirming(false)
    if (!unsaved.release()) onClose()
  }
  const requestClose = () => {
    if (busy) return
    if (confirming) keepEditing()
    else if (dirty) setConfirming(true)
    else onClose()
  }

  return (
    <Dialog
      testId="header-photo-dialog"
      closeTestId="header-photo-close"
      title="Fotografie antet"
      description={site.name}
      layout="wide"
      onRequestClose={requestClose}
      closeDisabled={busy}
      contentInert={confirming}
      returnFocus={returnFocus}
      overlay={confirming && <DiscardConfirm onKeep={keepEditing} onDiscard={discard} />}
    >
      <DialogBody>
        {/* The frame is the crop, so what shows is what is saved. */}
        <div className="relative w-full aspect-2/1 overflow-hidden bg-(--field)" data-testid="header-photo-frame">
          <Cropper
            image={photo.url}
            aspect={2}
            objectFit="cover"
            showGrid={false}
            crop={crop}
            zoom={zoom}
            maxZoom={MAX_ZOOM}
            onCropChange={setCrop}
            onZoomChange={setZoom}
            onCropAreaChange={(_percent, pixels) => setArea(pixels)}
            onInteractionStart={() => setDirty(true)}
            style={{ cropAreaStyle: { border: 0, boxShadow: 'none' } }}
            cropperProps={{ 'aria-label': 'Poziția fotografiei', 'aria-describedby': helpId, role: 'group' }}
            mediaProps={{ alt: '' }}
          />
          <div aria-hidden="true" className="header-photo-guides" />
        </div>
        <div aria-live="polite">
          {area && area.width < SHARP_WIDTH && (
            <p className="mt-2 text-sm font-content text-(--warning)" data-testid="header-photo-small">
              Fotografia e mică și poate părea neclară pe ecrane mari.
            </p>
          )}
        </div>
        <p id={helpId} className={FIELD_HINT}>
          Trage fotografia sau folosește săgețile ca să o așezi. Între linii este partea care se vede pe telefon.
        </p>

        <div className="mt-5">
          <FieldLabel htmlFor={zoomId}>Mărire</FieldLabel>
          <input
            id={zoomId}
            type="range"
            min={1}
            max={MAX_ZOOM}
            step={0.01}
            value={zoom}
            aria-valuetext={`${Math.round(zoom * 100)}%`}
            onChange={e => { setZoom(Number(e.target.value)); setDirty(true) }}
            data-testid="header-photo-zoom"
            className="block w-full min-h-10 accent-(--accent)"
          />
        </div>

      </DialogBody>
      <DialogFooter>
        {/* Beside the buttons: the end of the body can be scrolled out of view. */}
        {save.isError && (
          <p role="alert" className="w-full text-sm font-content text-(--danger)" data-testid="header-photo-error">
            Fotografia nu a putut fi salvată. Încearcă din nou.
          </p>
        )}
        <button type="button" className={BUTTON_PRIMARY} disabled={!area || busy} data-testid="header-photo-save"
          onClick={() => { if (area) save.mutate(area) }}>
          {busy ? 'Se salvează…' : 'Salvează'}
        </button>
        <button type="button" className={BUTTON_QUIET} disabled={busy} onClick={requestClose}>Anulează</button>
      </DialogFooter>
    </Dialog>
  )
}
