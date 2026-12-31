import { Component, useEffect, useState, type ComponentType, type ReactNode } from 'react'
import { markShown, pickAnnouncement, wasShown } from './gate'
import { ANNOUNCEMENTS } from './registry'
import type { AnnouncementProps } from './types'

/** Lets the page appear first. */
const OPEN_DELAY_MS = 800

/** Read once: the app may change the URL before the announcement opens. */
const forcedId = new URLSearchParams(window.location.search).get('announce')

/** Outside the component, which remounts when the visitor moves between pages. */
let shownThisPageLoad = false

/** An announcement that crashes disappears; the page's own boundary would replace the hub. */
class SilentBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch(error: Error) { console.error('Announcement failed:', error) }
  render() { return this.state.failed ? null : this.props.children }
}

/** Shows an announcement that is due (FR-153): on opening the page and on returning to it. */
export default function AnnouncementHost() {
  const [Content, setContent] = useState<ComponentType<AnnouncementProps> | null>(null)

  useEffect(() => {
    let cancelled = false
    let timer: number | undefined

    const open = async () => {
      const pickNow = () => pickAnnouncement(ANNOUNCEMENTS, { now: Date.now(), forcedId, wasShown })
      const pick = pickNow()
      if (!pick) return
      try {
        const { default: Loaded } = await pick.announcement.load()
        // Recorded only now, so that a failed download does not use up the one showing.
        if (cancelled || shownThisPageLoad || document.hidden) return
        // Loading takes time: its window may have closed, or another tab may have shown it.
        if (pickNow()?.announcement !== pick.announcement) return
        if (!pick.forced && !markShown(pick.announcement.id)) return
        shownThisPageLoad = true
        setContent(() => Loaded)
      } catch {
        // Offline or replaced by a newer build: try again on the next visit.
      }
    }
    const schedule = () => {
      window.clearTimeout(timer)
      if (!document.hidden && !shownThisPageLoad) timer = window.setTimeout(open, OPEN_DELAY_MS)
    }

    schedule()
    document.addEventListener('visibilitychange', schedule)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', schedule)
    }
  }, [])

  if (!Content) return null
  return (
    <SilentBoundary>
      <Content onClose={() => setContent(null)} />
    </SilentBoundary>
  )
}
