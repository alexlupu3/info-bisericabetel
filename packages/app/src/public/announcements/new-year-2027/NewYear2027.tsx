import { useEffect, useId, useRef } from 'react'
import { accentShades } from '@betel/shared'
import { useLanguage } from '../../context/LanguageContext'
import { useSites } from '../../context/SitesContext'
import { UI_DEFAULTS, UI_KEYS } from '../../i18n/keys'
import AnnouncementDialog from '../AnnouncementDialog'
import type { AnnouncementProps } from '../types'
import { startFireworks } from './fireworks'

/** New Year 2027 greeting (FR-154): fireworks in the colours of all sites. */
export default function NewYear2027({ onClose }: AnnouncementProps) {
  const { t } = useLanguage()
  const text = (key: keyof typeof UI_DEFAULTS) => t(key, UI_DEFAULTS[key])
  const titleId = useId()
  const bodyId = useId()
  const closeRef = useRef<HTMLButtonElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  // The shade made for dark surfaces, so a dark accent still shows. White until sites load.
  const colours = useSites().flatMap(s => accentShades(s.accent)?.inkDark ?? [])
  const latestColours = useRef(colours)
  latestColours.current = colours

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let next = 0
    return startFireworks(canvasRef.current!, () => {
      const list = latestColours.current
      return list.length > 0 ? list[next++ % list.length] : '#ffffff'
    })
  }, [])

  return (
    <AnnouncementDialog labelledBy={titleId} describedBy={bodyId} initialFocusRef={closeRef} onClose={onClose}>
      <canvas ref={canvasRef} aria-hidden="true" className="fixed inset-0 size-full pointer-events-none" />
      <div className="relative min-h-full flex flex-col items-center justify-center px-6 py-[max(1.5rem,env(safe-area-inset-bottom))] text-center">
        <h2 id={titleId} className="text-[min(8rem,13vw,20dvh)] leading-[0.95] text-balance">
          <span className="block font-bold tracking-tight">{text(UI_KEYS.ANNOUNCE_NY2027_TITLE_LEAD)}</span>{' '}
          <span className="block font-condensed italic text-[1.15em]">{text(UI_KEYS.ANNOUNCE_NY2027_TITLE_ACCENT)}</span>
        </h2>
        <p id={bodyId} className="mt-[min(2rem,4dvh)] max-w-md font-content text-lg leading-relaxed text-balance">
          {text(UI_KEYS.ANNOUNCE_NY2027_BODY)}
          <span className="block mt-[min(1rem,2dvh)] text-sm text-(--muted)">{text(UI_KEYS.ANNOUNCE_NY2027_SIGNATURE)}</span>
        </p>
        <button
          ref={closeRef}
          type="button"
          data-testid="announcement-close"
          onClick={onClose}
          className="mt-[min(2.5rem,5dvh)] min-h-12 px-8 bg-white text-black text-base font-bold hover:underline underline-offset-4"
        >
          {text(UI_KEYS.ANNOUNCE_NY2027_CLOSE)}
        </button>
      </div>
    </AnnouncementDialog>
  )
}
