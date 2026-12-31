import { safeGet, safeSet } from '../utils/storage'
import type { Announcement } from './types'

const storageKey = (id: string) => `betel-announcement:${id}`

export function wasShown(id: string): boolean {
  return safeGet(storageKey(id)) !== null
}

/** Records the showing and reads it back: false when this device cannot remember it. */
export function markShown(id: string): boolean {
  safeSet(storageKey(id), new Date().toISOString())
  return wasShown(id)
}

function isWithinWindow({ from, until }: Announcement, now: number): boolean {
  return (!from || now >= Date.parse(from)) && (!until || now < Date.parse(until))
}

/**
 * The announcement to show now, if any. A forced id (`?announce=`) ignores the window and what
 * this device has seen; an unknown one counts as none.
 */
export function pickAnnouncement(
  list: Announcement[],
  { now, forcedId, wasShown }: { now: number; forcedId: string | null; wasShown: (id: string) => boolean },
): { announcement: Announcement; forced: boolean } | null {
  const forced = forcedId === null ? undefined : list.find(a => a.id === forcedId)
  if (forced) return { announcement: forced, forced: true }
  const due = list.find(a => isWithinWindow(a, now) && !wasShown(a.id))
  return due ? { announcement: due, forced: false } : null
}
