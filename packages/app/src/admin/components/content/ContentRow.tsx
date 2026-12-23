import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical } from 'lucide-react'
import { isItemPast } from '../../../content-expiry'
import type { ContentItem, Site } from '../../api/client'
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
      <button ref={setActivatorNodeRef} {...listeners} {...attributes}
        data-testid={`drag-handle-${item.id}`}
        className="shrink-0 cursor-grab active:cursor-grabbing text-(--muted) hover:text-(--text) transition-colors p-1"
        aria-label="Reordonează">
        <GripVertical size={16} />
      </button>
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
        {/* Stable name ("Publicat: …") with the state in aria-checked; the title only hints the action.
            Both states clear 3:1 (FR-132): on = --success track, off = --muted edge and knob. */}
        <button
          role="switch"
          aria-checked={published}
          aria-label={`Publicat: ${name}`}
          data-testid={`publish-toggle-${item.id}`}
          onClick={onTogglePublish}
          title={published ? 'Publicat — apasă pentru a depublica' : 'Nepublicat — apasă pentru a publica'}
          className={`relative inline-flex h-5 w-9 p-0.5 shrink-0 rounded-full cursor-pointer transition-colors duration-200
            ${published ? 'bg-(--success)' : 'bg-(--surface-2) shadow-[inset_0_0_0_1px_var(--muted)]'}`}
        >
          <span
            className={`inline-block h-4 w-4 transform rounded-full shadow transition-transform duration-200
              ${published ? 'translate-x-4 bg-(--surface)' : 'translate-x-0 bg-(--muted)'}`}
          />
        </button>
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
