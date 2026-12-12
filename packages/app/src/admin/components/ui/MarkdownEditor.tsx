import { useEffect, useRef, useState, type ReactNode } from 'react'
import { EditorContent, useEditor, useEditorState, type Editor, type JSONContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { Markdown } from '@tiptap/markdown'
import { Placeholder } from '@tiptap/extensions'
import {
  Bold, Check, ChevronDown, Italic, Link2, List, ListOrdered, Quote, Redo2, Undo2, X,
} from 'lucide-react'

/**
 * How the public renderer treats a single newline in this field:
 * - `paragraph`: every newline starts a new paragraph (richtext bodies, series descriptions);
 * - `commonmark`: a single newline is a soft break, a blank line starts a paragraph (card descriptions).
 * The visual editor loads the text the way the public site will show it.
 */
export type MarkdownNewlines = 'paragraph' | 'commonmark'

type Mode = 'visual' | 'raw'

const MODE_KEY = 'betel.markdownEditor.mode'

function readMode(): Mode {
  try { return localStorage.getItem(MODE_KEY) === 'raw' ? 'raw' : 'visual' } catch { return 'visual' }
}

function storeMode(mode: Mode) {
  try { localStorage.setItem(MODE_KEY, mode) } catch { /* private mode: keep the default */ }
}

function forEditor(text: string, newlines: MarkdownNewlines): string {
  return newlines === 'paragraph' ? text.replace(/\n+/g, m => (m.length === 1 ? '\n\n' : m)) : text
}

type Level = 1 | 2 | 3 | 4 | 5 | 6
const LEVELS: Level[] = [1, 2, 3, 4, 5, 6]

/**
 * Markdown → editor document. With `titleLine`, the document always starts with a level-1
 * heading (empty when the text has none), which the caller reads back as the title.
 */
function toDoc(editor: Editor, markdown: string, newlines: MarkdownNewlines, titleLine: boolean): JSONContent {
  const doc = editor.markdown!.parse(forEditor(markdown, newlines))
  if (!titleLine) return doc
  const blocks = doc.content ?? []
  const empty = blocks.length === 1 && blocks[0].type === 'paragraph' && !blocks[0].content?.length
  const content = empty ? [] : blocks
  const first = content[0]
  if (first?.type === 'heading' && first.attrs?.level === 1) return { ...doc, content }
  return { ...doc, content: [{ type: 'heading', attrs: { level: 1 } }, ...(content.length ? content : [{ type: 'paragraph' }])] }
}

// Characters the Markdown writer may legitimately spell differently from the source (emphasis
// and list markers, escapes, heading and quote marks, autolink brackets): not compared.
const MARKUP = /[*_\\\-+#>< \t\n\r]/u

/**
 * True when the visual editor cannot hold this Markdown without dropping content: a construct
 * its schema lacks (an image, raw HTML, a table…) would lose characters once parsed and written
 * back. Every character except markup that may be respelled is compared, punctuation included,
 * so `![poster](/_)` counts as lossy too. Such a text stays in the Markdown view, so a first
 * visual edit cannot rewrite it. A false alarm only means the Markdown view.
 */
function losesText(editor: Editor, markdown: string, newlines: MarkdownNewlines): boolean {
  if (!markdown.trim() || !editor.markdown) return false
  const roundTrip = editor.markdown.serialize(editor.markdown.parse(forEditor(markdown, newlines)))
  const counts = new Map<string, number>()
  for (const ch of roundTrip) if (!MARKUP.test(ch)) counts.set(ch, (counts.get(ch) ?? 0) + 1)
  for (const ch of markdown) {
    if (MARKUP.test(ch)) continue
    const left = counts.get(ch) ?? 0
    if (left === 0) return true
    counts.set(ch, left - 1)
  }
  return false
}

/**
 * The editor's Markdown. An empty title line is not written by the serializer, so when the
 * text under it starts with its own level-1 heading an explicit empty `#` line is kept first:
 * otherwise that heading would read back as the title.
 */
function toMarkdown(editor: Editor, titleLine: boolean): string {
  const first = editor.state.doc.firstChild
  const emptyTitle = titleLine && first?.type.name === 'heading' && first.attrs.level === 1 && first.content.size === 0
  if (!emptyTitle || !editor.markdown) return editor.getMarkdown().trim()
  const json = editor.getJSON()
  const rest = editor.markdown.serialize({ ...json, content: (json.content ?? []).slice(1) }).trim()
  return /^#(?:[ \t]|$)/.test(rest) ? `#\n\n${rest}` : rest
}

/**
 * Nothing worth saving: no text other than whitespace and no content node without text (a
 * horizontal rule). A rule left alone after its text was deleted is still content.
 */
function isBlank(editor: Editor): boolean {
  if (editor.isEmpty) return true
  if (editor.state.doc.textContent.trim()) return false
  let leaf = false
  editor.state.doc.descendants(node => {
    if (node.isLeaf && !node.isText && node.type.name !== 'hardBreak') leaf = true
    return !leaf
  })
  return !leaf
}

/** Replaces the document without an update event or an undo step (loading is not an edit). */
function load(editor: Editor, markdown: string, newlines: MarkdownNewlines, titleLine: boolean) {
  editor.chain()
    .setMeta('addToHistory', false)
    .setContent(toDoc(editor, markdown, newlines, titleLine), { emitUpdate: false })
    .run()
}

const UNSUPPORTED_NOTE = 'Textul are formatări pe care editorul vizual nu le poate păstra (de ex. imagini), așa că se editează ca Markdown.'

function safeUrl(raw: string): string | null {
  const value = raw.trim()
  if (!value) return null
  const candidate = /^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`
  try {
    const url = new URL(candidate)
    return ['http:', 'https:', 'mailto:', 'tel:'].includes(url.protocol) ? candidate : null
  } catch {
    return null
  }
}

/**
 * Markdown field with a visual (WYSIWYG) editor and an optional raw Markdown view. The value
 * in and out is always Markdown. Only formatting the public site renders is offered: bold,
 * italic, headings 1–6 (one dropdown), lists, quotes and links. The chosen view is remembered per browser.
 */
export default function MarkdownEditor({
  id, value, onChange, placeholder, rows = 5, maxLength, newlines = 'paragraph', testId, ariaLabel, titleLine,
}: {
  id?: string
  value: string
  onChange: (markdown: string) => void
  placeholder?: string
  /** Approximate visible height, in text rows. */
  rows?: number
  maxLength?: number
  newlines?: MarkdownNewlines
  testId?: string
  /** Used when no `<label htmlFor={id}>` names the field. */
  ariaLabel?: string
  /**
   * The first line is a level-1 heading by default (an empty one is added when the text does
   * not start with one); `placeholder` is shown in it while empty. See `markdown-title.ts`.
   */
  titleLine?: { placeholder: string }
}) {
  const [mode, setMode] = useState<Mode>(readMode)
  // The text uses Markdown the visual editor would lose: it opens in the Markdown view (not
  // remembered), and "Vizual" checks again, so it works once that Markdown is gone.
  const [unsupported, setUnsupported] = useState(false)
  const checkSupport = (e: Editor, markdown: string) => {
    const lossy = losesText(e, markdown, newlines)
    setUnsupported(lossy)
    if (lossy) setMode('raw')
  }
  // The last Markdown this component emitted, to tell our own updates from outside changes.
  const emitted = useRef(value)
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange
  const withTitle = !!titleLine
  const minHeight = `${Math.max(rows, 2) * 1.6 + 1}rem`

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: LEVELS },
        // Inline code, code blocks and rules are CommonMark (rendered publicly): kept so an
        // existing text loads intact. Strike and underline are not, so they stay out.
        strike: false,
        underline: false,
        link: { openOnClick: false, autolink: true, defaultProtocol: 'https' },
      }),
      Markdown,
      Placeholder.configure({
        showOnlyCurrent: false,
        placeholder: ({ editor: e, node, pos }) => {
          if (titleLine && pos === 0 && node.type.name === 'heading') return titleLine.placeholder
          // The body hint: in the only body block (after the title line, if any).
          const blocks = e.state.doc.childCount
          const onlyBody = titleLine ? blocks === 2 && pos > 0 : blocks === 1
          return onlyBody && node.type.name === 'paragraph' ? placeholder ?? '' : ''
        },
      }),
    ],
    onCreate: ({ editor: e }) => {
      checkSupport(e, value)
      load(e, value, newlines, withTitle)
    },
    editorProps: {
      attributes: {
        class: 'markdown-editor-content prose-betel px-3 py-2 outline-none',
        style: `min-height: ${minHeight}`,
        role: 'textbox',
        'aria-multiline': 'true',
        ...(id ? { id } : {}),
        ...(ariaLabel ? { 'aria-label': ariaLabel } : {}),
        ...(testId ? { 'data-testid': testId } : {}),
      },
    },
    onUpdate: ({ editor: e }) => {
      const markdown = isBlank(e) ? '' : toMarkdown(e, withTitle)
      emitted.current = markdown
      onChangeRef.current(markdown)
    },
  })

  // Outside changes (form reset, another translation locale) replace the editor content.
  useEffect(() => {
    if (!editor || value === emitted.current) return
    emitted.current = value
    checkSupport(editor, value)
    load(editor, value, newlines, withTitle)
  }, [editor, value, newlines, withTitle])

  const switchMode = (next: Mode) => {
    if (next === mode) return
    if (next === 'visual' && editor) {
      if (losesText(editor, value, newlines)) { setUnsupported(true); return }
      setUnsupported(false)
      emitted.current = value
      load(editor, value, newlines, withTitle)
    }
    setMode(next)
    storeMode(next)
  }

  return (
    <div className="markdown-editor bg-[var(--field)]" data-mode={mode}>
      <div className="sticky top-0 z-10 flex items-center gap-0.5 flex-wrap px-1 py-1 bg-[var(--surface-2)]">
        {mode === 'visual' && editor ? <Toolbar editor={editor} /> : (
          <span className="px-2 text-xs text-[var(--muted)] font-content">Markdown</span>
        )}
        <div className="ml-auto flex" role="group" aria-label="Mod de editare">
          <ModeButton active={mode === 'visual'} onClick={() => switchMode('visual')} testId={testId && `${testId}-mode-visual`}>
            Vizual
          </ModeButton>
          <ModeButton active={mode === 'raw'} onClick={() => switchMode('raw')} testId={testId && `${testId}-mode-raw`}>
            Markdown
          </ModeButton>
        </div>
      </div>
      {unsupported && (
        <p className="px-3 pt-2 text-xs text-[var(--muted)] font-content" data-testid={testId && `${testId}-unsupported`}>
          {UNSUPPORTED_NOTE}
        </p>
      )}
      {mode === 'visual' ? (
        <EditorContent editor={editor} />
      ) : (
        <textarea
          id={id}
          value={value}
          onChange={e => {
            emitted.current = e.target.value
            onChange(e.target.value)
          }}
          placeholder={placeholder}
          rows={rows}
          maxLength={maxLength}
          aria-label={ariaLabel}
          data-testid={testId}
          className="block w-full bg-transparent px-3 py-2 text-sm font-mono leading-relaxed placeholder:text-[var(--muted)]/40"
        />
      )}
    </div>
  )
}

function ModeButton({ active, onClick, testId, children }: {
  active: boolean; onClick: () => void; testId?: string; children: ReactNode
}) {
  return (
    <button type="button" onClick={onClick} aria-pressed={active} data-testid={testId}
      className={`px-2 py-1 text-[10px] tracking-widest uppercase font-content transition-colors ${
        active ? 'bg-[var(--surface-3)] text-[var(--text)]' : 'text-[var(--muted)] hover:text-[var(--text)]'}`}>
      {children}
    </button>
  )
}

function Toolbar({ editor }: { editor: Editor }) {
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      level: (LEVELS.find(l => e.isActive('heading', { level: l })) ?? 0) as Level | 0,
      bullet: e.isActive('bulletList'),
      ordered: e.isActive('orderedList'),
      quote: e.isActive('blockquote'),
      link: e.isActive('link'),
      href: (e.getAttributes('link').href as string | undefined) ?? '',
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
    }),
  })
  const [linkOpen, setLinkOpen] = useState(false)
  const chain = () => editor.chain().focus()

  return (
    <>
      <ToolButton label="Îngroșat (Ctrl+B)" active={state.bold} onClick={() => chain().toggleBold().run()}><Bold size={15} /></ToolButton>
      <ToolButton label="Cursiv (Ctrl+I)" active={state.italic} onClick={() => chain().toggleItalic().run()}><Italic size={15} /></ToolButton>
      <Separator />
      <HeadingMenu
        level={state.level}
        onPick={level => (level ? chain().setHeading({ level }).run() : chain().setParagraph().run())}
      />
      <Separator />
      <ToolButton label="Listă cu puncte" active={state.bullet} onClick={() => chain().toggleBulletList().run()}><List size={15} /></ToolButton>
      <ToolButton label="Listă numerotată" active={state.ordered} onClick={() => chain().toggleOrderedList().run()}><ListOrdered size={15} /></ToolButton>
      <ToolButton label="Citat" active={state.quote} onClick={() => chain().toggleBlockquote().run()}><Quote size={15} /></ToolButton>
      <div className="relative">
        <ToolButton label="Link" active={state.link || linkOpen} onClick={() => setLinkOpen(o => !o)}><Link2 size={15} /></ToolButton>
        {linkOpen && (
          <LinkPopover
            initial={state.href}
            onApply={href => {
              if (href) chain().extendMarkRange('link').setLink({ href }).run()
              else chain().extendMarkRange('link').unsetLink().run()
              setLinkOpen(false)
            }}
            onClose={() => { setLinkOpen(false); editor.commands.focus() }}
          />
        )}
      </div>
      <Separator />
      <ToolButton label="Anulează" disabled={!state.canUndo} onClick={() => chain().undo().run()}><Undo2 size={15} /></ToolButton>
      <ToolButton label="Refă" disabled={!state.canRedo} onClick={() => chain().redo().run()}><Redo2 size={15} /></ToolButton>
    </>
  )
}

const BLOCK_LABEL: Record<Level | 0, string> = {
  0: 'Text normal', 1: 'Titlu 1', 2: 'Titlu 2', 3: 'Titlu 3', 4: 'Titlu 4', 5: 'Titlu 5', 6: 'Titlu 6',
}

/** Block style picker: normal text or one of the six heading levels, each previewed in its style. */
function HeadingMenu({ level, onPick }: { level: Level | 0; onPick: (level: Level | 0) => void }) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false) }
    // Focus stays in the editor while the menu is open, so Esc is caught before it reaches
    // the dialog (which would otherwise close).
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      setOpen(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', escape, true)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', escape, true)
    }
  }, [open])
  const pick = (l: Level | 0) => { setOpen(false); onPick(l) }
  return (
    <div ref={root} className="relative">
      <button type="button" aria-haspopup="true" aria-expanded={open} title="Stil paragraf"
        onMouseDown={e => e.preventDefault()}
        onClick={() => setOpen(o => !o)}
        data-testid="markdown-heading-menu"
        className={`h-7 min-w-[6.5rem] inline-flex items-center justify-between gap-1 px-2 text-xs font-content transition-colors ${
          open || level ? 'bg-[var(--surface-3)] text-[var(--text)]' : 'text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-3)]'}`}>
        {BLOCK_LABEL[level]}
        <ChevronDown size={13} aria-hidden="true" />
      </button>
      {open && (
        <div className="absolute left-0 top-full mt-1 z-20 w-48 py-1 bg-[var(--surface-3)] theme-shadow-3" role="group" aria-label="Stil paragraf">
          {([0, ...LEVELS] as Array<Level | 0>).map(l => (
            <button key={l} type="button" onMouseDown={e => e.preventDefault()} onClick={() => pick(l)}
              aria-pressed={l === level}
              data-testid={`markdown-heading-option-${l}`}
              className={`markdown-heading-option block w-full text-left px-3 py-1.5 transition-colors hover:bg-[var(--surface-2)] ${
                l === level ? 'shadow-[inset_3px_0_0_var(--accent)] text-[var(--text)]' : 'text-[var(--muted)]'}`}>
              <span className={l ? `markdown-heading-preview markdown-heading-preview-${l}` : 'font-content text-sm'}>{BLOCK_LABEL[l]}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function LinkPopover({ initial, onApply, onClose }: {
  initial: string; onApply: (href: string | null) => void; onClose: () => void
}) {
  const [text, setText] = useState(initial)
  const [invalid, setInvalid] = useState(false)
  const apply = () => {
    if (!text.trim()) { onApply(null); return }
    const href = safeUrl(text)
    if (!href) { setInvalid(true); return }
    onApply(href)
  }
  return (
    <div className="absolute left-0 top-full mt-1 z-20 w-72 p-2 bg-[var(--surface-3)] theme-card shadow-[var(--shadow-3)]"
      data-testid="markdown-link-popover">
      <div className="flex items-center gap-1">
        <input autoFocus value={text} placeholder="https://..."
          aria-label="Adresa linkului"
          onChange={e => { setText(e.target.value); setInvalid(false) }}
          onKeyDown={e => {
            if (e.key === 'Enter') { e.preventDefault(); apply() }
            if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose() }
          }}
          data-testid="markdown-link-input"
          className="flex-1 min-w-0 bg-[var(--field)] px-2 py-1 text-sm font-content" />
        <ToolButton label="Aplică" onClick={apply}><Check size={15} /></ToolButton>
        <ToolButton label="Închide" onClick={onClose}><X size={15} /></ToolButton>
      </div>
      {invalid && <p className="mt-1 text-xs text-[var(--danger)] font-content">Adresă invalidă.</p>}
      {initial && (
        <button type="button" onClick={() => onApply(null)}
          className="mt-1 text-xs text-[var(--muted)] hover:text-[var(--text)] font-content underline">
          Elimină linkul
        </button>
      )}
    </div>
  )
}

function ToolButton({ label, active, disabled, onClick, children }: {
  label: string; active?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode
}) {
  return (
    <button type="button" title={label} aria-label={label} aria-pressed={active ?? undefined}
      disabled={disabled}
      // Keep the editor selection when clicking the toolbar.
      onMouseDown={e => e.preventDefault()}
      onClick={onClick}
      className={`w-7 h-7 inline-flex items-center justify-center transition-colors disabled:opacity-30 ${
        active ? 'bg-[var(--surface-3)] text-[var(--accent)]' : 'text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-3)]'}`}>
      {children}
    </button>
  )
}

function Separator() {
  return <span className="w-2" aria-hidden="true" />
}
