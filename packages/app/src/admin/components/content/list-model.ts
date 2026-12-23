import type { Over } from '@dnd-kit/core'
import { arrayMove } from '@dnd-kit/sortable'
import { compareEventSchedules, itemPlainText, type EventSchedule } from '@betel/shared'
import type { ContentItem } from '../../api/client'

/** The Content page's list as data: root entries, moves between containers, row names and colours. */

export type ItemEntry  = { kind: 'item';  item: ContentItem }
export type GroupEntry = { kind: 'group'; id: string; title: string; sites: string[]; items: ContentItem[] }
export type RootEntry  = ItemEntry | GroupEntry

export function entryId(e: RootEntry): string {
  return e.kind === 'item' ? e.item.id : e.id
}

/**
 * Returns '__root__' if id is a standalone item or a group block itself,
 * or the groupId if id is an item inside a group.
 */
export function findContainerOf(entries: RootEntry[], id: string): string | null {
  for (const e of entries) {
    if (e.kind === 'item'  && e.item.id === id) return '__root__'
    if (e.kind === 'group') {
      if (e.id === id)                    return '__root__'
      if (e.items.some(i => i.id === id)) return e.id
    }
  }
  return null
}

/**
 * Returns 'before' if the mid-Y of the active draggable is in the upper half
 * of the over element's bounding rect, meaning the item should be inserted
 * before the over element. Returns 'after' otherwise.
 */
export function getInsertPosition(over: Over, activeMidY: number): 'before' | 'after' {
  const rect = over.rect
  const midY = rect.top + rect.height / 2
  return activeMidY < midY ? 'before' : 'after'
}

// Client-side preview of the server's chronological sort (BR-013): same shared comparator.
export function sortByStartDate(items: ContentItem[]): ContentItem[] {
  return [...items].sort((a, b) =>
    compareEventSchedules(a.data as EventSchedule, b.data as EventSchedule))
}

/**
 * Reorders within a container. When insertBefore is true, the active item is
 * placed before the over item; otherwise it is placed after (default arrayMove
 * behaviour when dragging downward).
 */
export function reorderInContainer(
  entries: RootEntry[],
  container: string,
  activeId: string,
  overId: string,
  insertBefore = false,
): RootEntry[] {
  if (container === '__root__') {
    const from = entries.findIndex(e => entryId(e) === activeId)
    let to     = entries.findIndex(e => entryId(e) === overId)
    if (from === -1 || to === -1) return entries
    // When inserting before and the active item is below the target, arrayMove
    // already ends up at `to`. When inserting after and the active item is
    // above the target, arrayMove already ends up at `to`. We only need to
    // adjust when the desired direction disagrees with the default behaviour.
    if (insertBefore && from > to) {
      // active is below target; arrayMove(from, to) would place it at to → correct
    } else if (insertBefore && from < to) {
      // active is above target; arrayMove(from, to) would place it at to (after) → we want to-1
      to = to - 1
    } else if (!insertBefore && from > to) {
      // active is below target; arrayMove(from, to) would place it at to (before) → we want to+1
      to = to + 1
    }
    // else: !insertBefore && from < to → arrayMove already places after → correct
    return arrayMove(entries, from, Math.max(0, Math.min(to, entries.length - 1)))
  }
  return entries.map(e => {
    if (e.kind !== 'group' || e.id !== container) return e
    const from = e.items.findIndex(i => i.id === activeId)
    let to     = e.items.findIndex(i => i.id === overId)
    if (from === -1 || to === -1) return e
    if (insertBefore && from > to) {
      // no adjustment needed
    } else if (insertBefore && from < to) {
      to = to - 1
    } else if (!insertBefore && from > to) {
      to = to + 1
    }
    return { ...e, items: arrayMove(e.items, from, Math.max(0, Math.min(to, e.items.length - 1))) }
  })
}

export function moveToContainer(
  entries: RootEntry[],
  itemId: string,
  fromContainer: string,
  toContainer: string,
  overId: string | null,
): RootEntry[] {
  let moving: ContentItem | null = null

  // Remove from source
  let next = entries.map(e => {
    if (e.kind === 'item' && e.item.id === itemId) {
      moving = e.item; return null
    }
    if (e.kind === 'group' && e.id === fromContainer) {
      moving = e.items.find(i => i.id === itemId) ?? null
      return { ...e, items: e.items.filter(i => i.id !== itemId) }
    }
    return e
  }).filter(Boolean) as RootEntry[]

  if (!moving) return entries

  if (toContainer === '__root__') {
    const idx = overId
      ? next.findIndex(e => (e.kind === 'item' && e.item.id === overId) || (e.kind === 'group' && e.id === overId))
      : -1
    next.splice(idx >= 0 ? idx : next.length, 0, { kind: 'item', item: moving })
  } else {
    next = next.map(e => {
      if (e.kind !== 'group' || e.id !== toContainer) return e
      const idx = overId ? e.items.findIndex(i => i.id === overId) : -1
      const items = [...e.items]
      items.splice(idx >= 0 ? idx : items.length, 0, moving!)
      return { ...e, items }
    })
  }
  return next
}

/** The row's label and the publish switch's name: the first non-empty title, name or URL, then the
 *  start of the text (a richtext may have an empty title), then the id — never blank (FR-132). */
export function rowName(item: { id: string; type: string; data: Record<string, unknown> }): string {
  const pick = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)
  const text = itemPlainText(item).trim()
  return pick(item.data.title) ?? pick(item.data.name) ?? pick(item.data.url)
    ?? (text ? (text.length > 60 ? `${text.slice(0, 60)}…` : text) : null) ?? item.id
}

/** An icon button on a row or group header: at least 40 px on phones and touch screens. */
export const ROW_BUTTON = 'admin-row-button inline-flex items-center justify-center shrink-0 size-10 sm:size-8 pointer-coarse:size-10 text-(--muted) hover:text-(--text) transition-colors'

export const GROUP_TITLE = 'font-bold text-base leading-snug'

/** Text colour of an item's state. */
export function stateColor(state: string): string {
  return state === 'published' ? 'text-(--success)'
    : state === 'archived' ? 'text-(--muted)'
    : state === 'deleted' ? 'text-(--danger)' : 'text-(--warning)'
}
