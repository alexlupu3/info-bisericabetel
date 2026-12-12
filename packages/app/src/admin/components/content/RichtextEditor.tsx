import { useRef } from 'react'
import MarkdownEditor from '../ui/MarkdownEditor'
import { joinTitle, splitTitle } from './richtext-title'

/**
 * A Richtext block's title and body as one Markdown editor whose first line, a level-1
 * heading by default, is the title (FR-130). Reports `{ title, body }` on every edit.
 */
export default function RichtextEditor({ id, title, body, onChange, titlePlaceholder = 'Titlu (opțional)', bodyPlaceholder, testId, ariaLabel }: {
  id?: string
  title: string
  body: string
  onChange: (title: string, body: string) => void
  titlePlaceholder?: string
  bodyPlaceholder?: string
  testId?: string
  ariaLabel?: string
}) {
  // The Markdown the editor last emitted: re-joining title + body may spell it differently,
  // and handing the editor a different string would reload it (and lose the cursor).
  const last = useRef<{ markdown: string; title: string; body: string } | null>(null)
  const value = last.current && last.current.title === title && last.current.body === body
    ? last.current.markdown
    : joinTitle(title, body)

  return (
    <MarkdownEditor
      id={id}
      value={value}
      onChange={markdown => {
        const parts = splitTitle(markdown)
        last.current = { markdown, ...parts }
        onChange(parts.title, parts.body)
      }}
      titleLine={{ placeholder: titlePlaceholder }}
      placeholder={bodyPlaceholder}
      rows={6}
      testId={testId}
      ariaLabel={ariaLabel}
    />
  )
}
