import { AlignLeft, Image, SquareAsterisk, Video, type LucideIcon } from 'lucide-react'
import { typeLabel } from '../../labels'

const ICONS: Record<string, LucideIcon> = {
  card: SquareAsterisk,
  richtext: AlignLeft,
  video: Video,
  poster: Image,
}

/** The icon of a content type, with the type as text for screen readers. */
export default function ContentTypeIcon({ type }: { type: string }) {
  const Icon = ICONS[type] ?? SquareAsterisk
  const label = typeLabel(type)
  return (
    <span className="relative [grid-area:icon] flex items-center justify-center text-(--muted)">
      <span title={label} aria-hidden="true"><Icon size={16} /></span>
      <span className="sr-only">{label}</span>
    </span>
  )
}
