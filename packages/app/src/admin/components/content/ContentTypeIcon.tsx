import { AlignLeft, Image, SquareAsterisk, Video } from 'lucide-react'

export default function ContentTypeIcon({ type }: { type: string }) {
  switch (type) {
    case 'card':     return <SquareAsterisk size={16} />
    case 'richtext': return <AlignLeft size={16} />
    case 'video':    return <Video size={16} />
    case 'poster':   return <Image size={16} />
    default:         return <SquareAsterisk size={16} />
  }
}
