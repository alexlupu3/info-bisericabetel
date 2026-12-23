import { useDroppable } from '@dnd-kit/core'
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { ArrowUpDown, ChevronDown, ChevronRight, GripVertical, Plus } from 'lucide-react'
import type { ContentItem, Site } from '../../api/client'
import { Tooltip } from '../../../ui/Tooltip'
import ContentRow from './ContentRow'
import { GroupMenu } from './RowMenus'
import SiteCircles from './SiteCircles'
import type { GroupEntry } from './list-model'

/** A group on the Content page: its header and, when open, its sortable items. */
export default function GroupBlock({ entry, availableSites, isCollapsed, onToggleCollapse, highlightedId, onEdit, onEditGroup, onPublish, onArchive, onDelete, onDuplicate, onTogglePublish, onDeleteGroup, onAddContent, onSortChronological }: {
  entry: GroupEntry
  availableSites: Site[]
  isCollapsed: boolean
  onToggleCollapse: () => void
  /** Item or group id carrying the after-save highlight (FR-112). */
  highlightedId: string | null
  onEdit: (item: ContentItem) => void
  /** Opens the "Editează grupul" dialog (FR-114). */
  onEditGroup: () => void
  onPublish: (id: string) => void
  onArchive: (id: string) => void
  onDelete: (id: string) => void
  onDuplicate: (id: string) => void
  onTogglePublish: (id: string, currentState: string) => void
  onDeleteGroup: () => void
  onAddContent: () => void
  onSortChronological: () => void
}) {
  const {
    attributes, listeners, setNodeRef: setSortableRef,
    setActivatorNodeRef, transform, transition, isDragging,
  } = useSortable({ id: entry.id, data: { type: 'group' } })

  const { setNodeRef: setBodyRef, isOver } = useDroppable({
    id: `${entry.id}-body`,
    data: { type: 'group-body', groupId: entry.id },
    disabled: isCollapsed,
  })

  const style = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.4 : 1 }

  return (
    <div ref={setSortableRef} style={style}
         className={`transition-colors ${isOver ? 'theme-selected' : 'theme-card'}`}
         data-testid={`group-block-${entry.id}`}
         data-highlight={highlightedId === entry.id ? 'true' : undefined}>
      <div className="flex items-center gap-2 px-3 py-2 theme-divider">
        <Tooltip label="Reordonează grup">
          <button ref={setActivatorNodeRef} {...listeners} {...attributes}
            className="shrink-0 cursor-grab active:cursor-grabbing text-(--muted) hover:text-(--text) transition-colors p-1"
            aria-label="Reordonează grup">
            <GripVertical size={16} />
          </button>
        </Tooltip>
        <Tooltip label={isCollapsed ? 'Extinde grup' : 'Restrânge grup'}>
          <button
            onClick={onToggleCollapse}
            data-testid={`collapse-toggle-${entry.id}`}
            aria-label={isCollapsed ? 'Extinde grup' : 'Restrânge grup'}
            className="shrink-0 text-(--muted) hover:text-(--text) transition-colors p-1 text-xs leading-none">
            {isCollapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
          </button>
        </Tooltip>
        <button
          onClick={onEditGroup}
          data-testid={`group-name-${entry.id}`}
          className="flex-1 text-xs tracking-widest uppercase font-content font-bold text-left hover:text-(--accent) transition-colors cursor-pointer"
        >{entry.title}</button>
        <SiteCircles sites={entry.sites} exclusiveSite={null} availableSites={availableSites} />
        <Tooltip label="Sortează cronologic">
          <button
            onClick={onSortChronological}
            data-testid={`group-sort-chronological-${entry.id}`}
            className="text-(--muted) hover:text-(--text) transition-colors p-1"
            aria-label="Sortează cronologic"
          >
            <ArrowUpDown size={14} />
          </button>
        </Tooltip>
        <Tooltip label="Adaugă conținut în grup">
          <button
            onClick={onAddContent}
            data-testid={`group-add-content-${entry.id}`}
            className="text-(--muted) hover:text-(--text) transition-colors p-1"
            aria-label="Adaugă conținut în grup"
          >
            <Plus size={14} />
          </button>
        </Tooltip>
        <GroupMenu groupId={entry.id} title={entry.title} onEdit={onEditGroup} onDelete={onDeleteGroup} />
      </div>

      {!isCollapsed && (
        <SortableContext items={entry.items.map(i => i.id)} strategy={verticalListSortingStrategy}>
          <ul ref={setBodyRef} className="min-h-10 flex flex-col gap-2 p-2" data-testid={`container-${entry.id}`}>
            {entry.items.map(item => (
              <ContentRow
                key={item.id} item={item}
                dragData={{ type: 'group-item', groupId: entry.id }}
                groupItems={entry.items}
                availableSites={availableSites}
                highlighted={highlightedId === item.id}
                onEdit={() => onEdit(item)}
                onPublish={() => onPublish(item.id)}
                onArchive={() => onArchive(item.id)}
                onDelete={() => onDelete(item.id)}
                onDuplicate={() => onDuplicate(item.id)}
                onTogglePublish={() => onTogglePublish(item.id, item.state)}
              />
            ))}
            {entry.items.length === 0 && (
              <li className="px-4 py-3 text-xs font-content text-(--muted) italic">
                Trage elemente de conținut aici
              </li>
            )}
          </ul>
        </SortableContext>
      )}
    </div>
  )
}
