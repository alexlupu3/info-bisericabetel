import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical } from 'lucide-react'
import { isItemPast } from '../../../content-expiry'
import type { ContentItem, Site } from '../../api/client'
import { Switch } from '../../../ui/Switch'
import { Tooltip } from '../../../ui/Tooltip'
import { stateLabel, typeLabel } from '../../labels'
import ContentTypeIcon from './ContentTypeIcon'
import GroupPinToggle from './GroupPinToggle'
import { ItemMenu } from './RowMenus'
import SiteCircles from './SiteCircles'
import { rowName, stateColor } from './list-model'

/** An item on the Content page, at the root or inside a group. */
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
  const past = isItemPast(item)
  const name = rowName(item)
  const published = item.state === 'published'

  return (
    <li ref={setNodeRef} style={style}
        className="flex items-center gap-4 theme-card bg-(--surface) px-4 py-3"
        data-testid={`content-row-${item.id}`}
        data-highlight={highlighted ? 'true' : undefined}>
      <Tooltip label="Reordonează">
        <button ref={setActivatorNodeRef} {...listeners} {...attributes}
          data-testid={`drag-handle-${item.id}`}
          className="shrink-0 cursor-grab active:cursor-grabbing text-(--muted) hover:text-(--text) transition-colors p-1"
          aria-label="Reordonează">
          <GripVertical size={16} />
        </button>
      </Tooltip>
      <span title={typeLabel(item.type)} className="w-8 shrink-0 flex items-center text-(--muted)"><ContentTypeIcon type={item.type} /></span>
      <button
        onClick={onEdit}
        data-testid={`content-name-${item.id}`}
        className="flex-1 text-sm font-content truncate text-left hover:text-(--accent) transition-colors cursor-pointer"
      >
        {name}
      </button>
      {past && (
        <span
          data-testid={`past-badge-${item.id}`}
          className="hidden sm:inline shrink-0 text-xs font-content uppercase tracking-widest text-(--warning)"
          title="Conținut din trecut"
        >
          expirat
        </span>
      )}
      <SiteCircles sites={item.sites} exclusiveSite={item.exclusiveSite} availableSites={availableSites} />
      <div className="flex items-center gap-2 shrink-0">
        <span data-testid={`content-state-${item.id}`} className={`hidden sm:inline text-xs font-content uppercase tracking-widest ${stateColor(item.state)}`}>{stateLabel(item.state)}</span>
        <Tooltip label={published ? 'Publicat — apasă pentru a depublica' : 'Nepublicat — apasă pentru a publica'}>
          <Switch
            checked={published}
            onCheckedChange={onTogglePublish}
            aria-label={`Publicat: ${name}`}
            data-testid={`publish-toggle-${item.id}`}
          />
        </Tooltip>
      </div>
      {groupItems && <GroupPinToggle item={item} />}
      <div className="flex items-center gap-2 shrink-0">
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
