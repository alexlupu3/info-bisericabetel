import { useEffect, useRef, useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import Dialog, { DialogBody, DialogFooter } from '../ui/Dialog'
import { BUTTON_QUIET } from '../ui/form'

export const CONFIRM_WINDOW_MS = 5000

interface Props {
  query: string
  readOnly: boolean
  onConfirm: () => void
  onCancel: () => void
}

/**
 * Warning shown before every console query. The confirm button must be pressed
 * twice within CONFIRM_WINDOW_MS; after that the first press expires.
 */
export default function SqlConfirmModal({ query, readOnly, onConfirm, onCancel }: Props) {
  const [armedAt, setArmedAt] = useState<number | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const cancelRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (armedAt === null) return
    const tick = setInterval(() => {
      const t = Date.now()
      if (t - armedAt >= CONFIRM_WINDOW_MS) setArmedAt(null)
      setNow(t)
    }, 200)
    return () => clearInterval(tick)
  }, [armedAt])

  function handleConfirm() {
    const t = Date.now()
    if (armedAt !== null && t - armedAt < CONFIRM_WINDOW_MS) {
      setArmedAt(null)
      onConfirm()
      return
    }
    setArmedAt(t)
    setNow(t)
  }

  const secondsLeft = armedAt === null ? 0 : Math.max(0, Math.ceil((CONFIRM_WINDOW_MS - (now - armedAt)) / 1000))

  return (
    <Dialog
      testId="sql-confirm-modal"
      title="Interogare directă"
      kind="confirm"
      role="alertdialog"
      describedBy="sql-confirm-body"
      onRequestClose={onCancel}
      initialFocusRef={cancelRef}
    >
      <DialogBody className="space-y-5">
        <div className="flex items-start gap-3">
          <AlertTriangle size={18} aria-hidden="true" className="text-(--accent) mt-0.5 shrink-0" />
          <div id="sql-confirm-body" className="font-content text-sm text-(--muted) space-y-3">
            <p>
              Interogarea rulează direct pe baza de date de producție și ocolește regulile aplicației
              (arhivare, jurnalul de modificări, traduceri). O comandă greșită poate modifica sau
              pierde date în mod ireversibil.
            </p>
            <p>
              Mod:{' '}
              <span data-testid="sql-confirm-mode" className={readOnly ? 'text-(--text)' : 'text-(--accent)'}>
                {readOnly ? 'doar citire' : 'cu modificări de date'}
              </span>
              . Fiecare rulare este înregistrată în jurnal.
            </p>
          </div>
        </div>

        <pre className="font-mono text-xs bg-(--field) p-3 max-h-40 overflow-auto whitespace-pre-wrap break-all">
          {query}
        </pre>

        <p className="font-content text-xs text-(--muted)" aria-live="polite">
          {armedAt !== null
            ? 'Apasă încă o dată pentru a rula interogarea.'
            : 'Butonul trebuie apăsat de două ori în 5 secunde.'}
        </p>
      </DialogBody>
      <DialogFooter>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-3">
          <button
            type="button"
            ref={cancelRef}
            data-testid="sql-confirm-cancel"
            onClick={onCancel}
            className={BUTTON_QUIET}>
            Anulează
          </button>
          <button
            type="button"
            data-testid="sql-confirm-run"
            data-armed={armedAt !== null}
            onClick={handleConfirm}
            className={`min-h-10 px-5 py-2 text-xs tracking-widest uppercase font-content transition-colors
              ${armedAt !== null
                ? 'bg-(--accent) text-(--on-accent)'
                : 'bg-(--surface-3) text-(--text) shadow-(--shadow-1) hover:bg-(--surface)'}`}>
            {armedAt !== null ? `Apasă din nou · ${secondsLeft}s` : 'Confirmă rularea'}
          </button>
        </div>
      </DialogFooter>
    </Dialog>
  )
}
