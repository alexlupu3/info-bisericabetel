import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical } from 'lucide-react'
import type { ContentItem, Site } from '../../api/client'
import { Switch } from '../../../ui/Switch'
import { Tooltip } from '../../../ui/Tooltip'
import ContentTypeIcon from './ContentTypeIcon'
import GroupPinToggle from './GroupPinToggle'
import { ItemMenu } from './RowMenus'
import { ItemMeta } from './RowMeta'
import { ROW_BUTTON, rowName } from './list-model'

/** An item on the Content page, at the root or inside a group: its name, a quiet line of facts, its controls. */
export default function ContentRow({ item, dragData, groupItems, availableSites = [], highlighted = false, onEdit, onPublish, onArchive, onDelete, onDuplicate, onTogglePublish }: {
  item: ContentItem
  dragData: Record<string, unknown>
  /** Set on rows inside a group: shows the phone-preview pin toggle (spec 08, FR-104). */
  groupItems?: ContentItem[]
  availableSites?: Site[]
  highlighted?: boolean
  onEdit: () => void
  onPublish: () => void
  onArchive: () => void
  onDelete: () => void
  onDuplicate: () => void
  onTogglePublish: () => void
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: item.id, data: { ...dragData, contentType: item.type } })

  const style = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.3 : 1 }
  const name = rowName(item)
  const published = item.state === 'published'

  return (
    <li ref={setNodeRef} style={style}
        className="admin-row theme-card"
        data-testid={`content-row-${item.id}`}
        data-state={item.state}
        data-highlight={highlighted ? 'true' : undefined}>
      <Tooltip label="Reordonează">
        <button ref={setActivatorNodeRef} {...listeners} {...attributes}
          data-testid={`drag-handle-${item.id}`}
          className={`[grid-area:handle] cursor-grab active:cursor-grabbing ${ROW_BUTTON}`}
          aria-label="Reordonează">
          <GripVertical size={16} />
        </button>
      </Tooltip>
      <ContentTypeIcon type={item.type} />
      <button
        onClick={onEdit}
        data-testid={`content-name-${item.id}`}
        className="admin-row-name font-content text-[0.9375rem] leading-snug hover:text-(--accent) transition-colors"
      >
        <span className="line-clamp-2 sm:line-clamp-1 wrap-anywhere">{name}</span>
      </button>
      <ItemMeta item={item} availableSites={availableSites} />
      <div className="admin-row-actions">
        {groupItems && <GroupPinToggle item={item} />}
        <span className="inline-flex justify-center w-11 shrink-0">
          <Tooltip label={published ? 'Publicat — apasă pentru a depublica' : 'Nepublicat — apasă pentru a publica'}>
            <Switch
              checked={published}
              onCheckedChange={onTogglePublish}
              aria-label={`Publicat: ${name}`}
              data-testid={`publish-toggle-${item.id}`}
            />
          </Tooltip>
        </span>
      </div>
      <div className="[grid-area:menu]">
        <ItemMenu
          itemId={item.id}
          title={name}
          onEdit={onEdit}
          onDelete={onDelete}
          onPublish={onPublish}
          onArchive={onArchive}
          onDuplicate={onDuplicate}
          itemState={item.state}
        />
      </div>
    </li>
  )
}
