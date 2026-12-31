import type { ComponentType } from 'react'

export interface AnnouncementProps {
  onClose: () => void
}

/** A full-screen message shown at most once per device (FR-153). */
export interface Announcement {
  /** Part of the storage key and of `?announce=<id>`. Never reuse one. */
  id: string
  /** ISO date-times with an explicit offset, so the window is the same moment everywhere. */
  from?: string   // inclusive
  until?: string  // exclusive
  /** Loaded only when the announcement is about to show. */
  load: () => Promise<{ default: ComponentType<AnnouncementProps> }>
}
