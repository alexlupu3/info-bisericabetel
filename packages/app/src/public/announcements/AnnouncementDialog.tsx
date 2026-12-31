import { useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react'

interface Props {
  /** Ids of the elements that name and explain the dialog. */
  labelledBy: string
  describedBy?: string
  initialFocusRef: RefObject<HTMLElement | null>
  onClose: () => void
  children: ReactNode
}

/**
 * The full-screen stage of an announcement: a native modal `<dialog>`, dark in both themes. The
 * browser keeps focus inside, makes the page inert, closes on Esc (and on Android's back gesture)
 * and returns focus. A tap on the background does nothing: it would lose the only showing.
 */
export default function AnnouncementDialog({ labelledBy, describedBy, initialFocusRef, onClose, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null)

  useLayoutEffect(() => {
    const el = ref.current!
    const root = document.documentElement
    const overflow = root.style.overflow
    root.style.overflow = 'hidden'
    if (!el.open) el.showModal()
    initialFocusRef.current?.focus({ preventScroll: true })
    return () => {
      root.style.overflow = overflow
      if (el.open) el.close()
    }
  }, [initialFocusRef])

  return (
    <dialog
      ref={ref}
      data-theme="dark"
      data-testid="announcement"
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      // `close` arrives late: after StrictMode's remount the dialog is open again.
      onClose={() => { if (!ref.current?.open) onClose() }}
      className="m-0 p-0 w-full h-dvh max-w-none max-h-none overflow-x-hidden overflow-y-auto overscroll-contain
        bg-black/90 text-(--text) backdrop:bg-transparent
        transition-opacity duration-500 starting:open:opacity-0 motion-reduce:transition-none"
    >
      {children}
    </dialog>
  )
}
