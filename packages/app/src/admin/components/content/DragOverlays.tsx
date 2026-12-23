import { GripVertical } from 'lucide-react'
import type { ContentItem } from '../../api/client'
import { stateLabel, typeLabel } from '../../labels'
import ContentTypeIcon from './ContentTypeIcon'
import { stateColor } from './list-model'

/** What follows the pointer while an item or a group is dragged. */

export function ContentRowOverlay({ item }: { item: ContentItem }) {
  return (
    <li className="flex items-center gap-4 theme-selected px-4 py-3 opacity-90 list-none">
      <span className="shrink-0 text-(--muted) p-1"><GripVertical size={16} /></span>
      <span title={typeLabel(item.type)} className="w-8 shrink-0 flex items-center text-(--muted)"><ContentTypeIcon type={item.type} /></span>
      <span className="flex-1 text-sm font-content truncate">{(item.data as any).title ?? (item.data as any).name ?? (item.data as any).url ?? item.id}</span>
      <span className={`text-xs font-content uppercase tracking-widest shrink-0 ${stateColor(item.state)}`}>{stateLabel(item.state)}</span>
    </li>
  )
}

export function GroupBlockOverlay({ title }: { title: string }) {
  return (
    <div className="theme-selected opacity-90">
      <div className="flex items-center gap-2 px-3 py-2">
        <span className="text-(--muted) p-1"><GripVertical size={16} /></span>
        <span className="text-xs tracking-widest uppercase font-content font-bold">{title}</span>
      </div>
    </div>
  )
}
