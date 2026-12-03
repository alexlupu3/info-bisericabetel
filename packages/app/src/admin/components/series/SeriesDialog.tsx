import { useState } from 'react'
import type { AdminSeries } from '../../api/client'
import { useUnsavedChanges } from '../../context/UnsavedChangesContext'
import Dialog from '../ui/Dialog'
import DiscardConfirm from '../ui/DiscardConfirm'
import SeriesForm from './SeriesForm'

/**
 * "Serie nouă" / "Editează seria" (spec 10, FR-116): the dialog primitive (ADR-027) with the
 * same dismissal and leave-page rules as the content and group dialogs (BR-060).
 */
export default function SeriesDialog({ series, onClose, onSaved }: {
  /** Present in edit mode. */
  series?: AdminSeries | null
  onClose: () => void
  /** Called after a successful Romanian save, once the form stopped guarding. */
  onSaved: (saved: AdminSeries | null) => void
}) {
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const unsaved = useUnsavedChanges(dirty, { onBlocked: () => setConfirming(true) })

  const keepEditing = () => { unsaved.keepEditing(); setConfirming(false) }
  const discard = () => {
    setConfirming(false)
    if (!unsaved.release()) onClose()
  }
  const requestClose = () => {
    if (busy) return
    if (confirming) { keepEditing(); return }
    if (dirty) setConfirming(true)
    else onClose()
  }

  return (
    <Dialog
      testId="series-dialog"
      closeTestId="series-dialog-close"
      title={series ? 'Editează seria' : 'Serie nouă'}
      description={series?.name}
      layout="centered"
      onRequestClose={requestClose}
      closeDisabled={busy}
      contentInert={confirming}
      overlay={confirming && <DiscardConfirm onKeep={keepEditing} onDiscard={discard} />}
    >
      <SeriesForm
        series={series}
        onCancel={requestClose}
        onDirtyChange={setDirty}
        onBusyChange={setBusy}
        onSaved={saved => {
          // A navigation blocked during the save is dropped, not replayed on top of the close.
          setConfirming(false)
          unsaved.releaseSaved()
          onSaved(saved)
        }}
      />
    </Dialog>
  )
}
