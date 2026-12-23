import { createContext, useContext, useState, useCallback, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { Tooltip } from '../../ui/Tooltip'
import { useTopDialogElement } from '../components/ui/DialogStackContext'

type ToastType = 'success' | 'error'
interface Toast { id: number; message: string; type: ToastType }

interface ToastCtx {
  toast: (message: string, type?: ToastType) => void
}

const Ctx = createContext<ToastCtx | null>(null)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const nextId = useRef(0)
  // While a dialog is open the top layer covers everything else: render the toasts inside
  // the top-most dialog so they stay visible (FR-109, ADR-027).
  const topDialog = useTopDialogElement()

  const dismiss = useCallback((id: number) => setToasts(t => t.filter(x => x.id !== id)), [])

  // Success toasts leave after 3 s; errors stay until closed, so they can be read (FR-132).
  const toast = useCallback((message: string, type: ToastType = 'success') => {
    const id = ++nextId.current
    setToasts(t => [...t, { id, message, type }])
    if (type !== 'error') setTimeout(() => dismiss(id), 3000)
  }, [dismiss])

  // Phones: above the FAB, full width minus 1 rem gutters, right-aligned (FR-109).
  const stack = (
    <div
      data-testid="toast-container"
      aria-live="polite"
      className="fixed z-(--z-toast) flex flex-col items-end gap-2 pointer-events-none
                 left-4 right-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))]
                 md:left-auto md:right-5 md:bottom-5"
    >
      {toasts.map(t => (
        <div
          key={t.id}
          data-testid="toast"
          role={t.type === 'error' ? 'alert' : 'status'}
          className={`pointer-events-auto max-w-full px-4 py-3 text-xs font-content tracking-wide theme-overlay animate-fade-in
            ${t.type === 'error'
              ? 'flex items-start gap-3 text-(--danger)'
              : 'text-(--text)'
            }`}>
          {t.type === 'error' ? (
            <>
              <span className="min-w-0">{t.message}</span>
              <Tooltip label="Închide mesajul">
                <button type="button" onClick={() => dismiss(t.id)} aria-label="Închide mesajul"
                  data-testid="toast-close"
                  className="-my-1 -mr-2 p-1 shrink-0 text-(--muted) hover:text-(--text) transition-colors">
                  <X size={14} aria-hidden="true" />
                </button>
              </Tooltip>
            </>
          ) : t.message}
        </div>
      ))}
    </div>
  )

  return (
    <Ctx.Provider value={{ toast }}>
      {children}
      {createPortal(stack, topDialog ?? document.body)}
    </Ctx.Provider>
  )
}

export function useToast() {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useToast must be used within ToastProvider')
  return ctx
}
