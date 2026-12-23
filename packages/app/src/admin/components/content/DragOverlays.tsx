import { ChevronRight, GripVertical } from 'lucide-react'
import type { ContentItem, Site } from '../../api/client'
import ContentTypeIcon from './ContentTypeIcon'
import { GroupMeta, ItemMeta } from './RowMeta'
import { GROUP_TITLE, ROW_BUTTON, rowName, type GroupEntry } from './list-model'

/** What follows the pointer while an item or a group is dragged: the row without its controls. */

const Handle = () => <span className={`[grid-area:handle] ${ROW_BUTTON}`}><GripVertical size={16} /></span>

export function ContentRowOverlay({ item, availableSites }: { item: ContentItem; availableSites: Site[] }) {
  return (
    <div className="admin-row theme-selected opacity-95" data-state={item.state} data-testid="drag-preview">
      <Handle />
      <ContentTypeIcon type={item.type} />
      <span className="admin-row-name font-content text-[0.9375rem] leading-snug">
        <span className="line-clamp-2 sm:line-clamp-1 wrap-anywhere">{rowName(item)}</span>
      </span>
      <ItemMeta item={item} availableSites={availableSites} />
    </div>
  )
}

export function GroupBlockOverlay({ entry, availableSites }: { entry: GroupEntry; availableSites: Site[] }) {
  return (
    <div className="admin-row theme-selected opacity-95" data-testid="drag-preview">
      <Handle />
      <span className={`[grid-area:icon] ${ROW_BUTTON}`}><ChevronRight size={16} /></span>
      <span className={`admin-row-name ${GROUP_TITLE}`}><span className="wrap-anywhere">{entry.title}</span></span>
      <GroupMeta id={`${entry.id}-preview`} items={entry.items} sites={entry.sites} availableSites={availableSites} />
    </div>
  )
}
