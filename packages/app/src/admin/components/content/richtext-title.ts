// A Richtext block is edited as one Markdown text whose first line, a level-1 heading, is the
// block's title (FR-130). Storage is unchanged: `data.title` (plain text) + `data.body`.

const H1_LINE = /^#(?:[ \t]+(.*?))?[ \t]*#*[ \t]*$/
const ESCAPABLE = /[\\`*_[\]#]/g
const ESCAPED = /\\([\\`*_{}[\]()#+\-.!|<>~])/g

/** `data.title` + `data.body` → the editor's Markdown (`# Title` first when there is a title). */
export function joinTitle(title: string, body: string): string {
  const heading = title.trim().replace(/\s+/g, ' ').replace(ESCAPABLE, m => `\\${m}`)
  if (!heading) return body
  return body.trim() ? `# ${heading}\n\n${body}` : `# ${heading}`
}

/**
 * The editor's Markdown → `{ title, body }`: a first line `# …` is the title (plain text,
 * inline formatting dropped), the rest is the body. Without one the title is empty.
 */
export function splitTitle(markdown: string): { title: string; body: string } {
  const text = markdown.replace(/^\s*\n/, '')
  const newline = text.indexOf('\n')
  const first = newline === -1 ? text : text.slice(0, newline)
  const match = H1_LINE.exec(first)
  if (!match) return { title: '', body: markdown }
  const rest = newline === -1 ? '' : text.slice(newline + 1)
  return { title: plainHeading(match[1] ?? ''), body: rest.replace(/^\s*\n/, '').replace(/^\n+/, '') }
}

function plainHeading(markdown: string): string {
  return markdown
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')       // links → their text
    .replace(/(\*\*|__)(.+?)\1/g, '$2')             // bold
    .replace(/(\*|_)(.+?)\1/g, '$2')                // italic
    .replace(ESCAPED, '$1')
    .trim()
}
