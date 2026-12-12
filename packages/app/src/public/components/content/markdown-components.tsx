import type { Components } from 'react-markdown'

/**
 * react-markdown components for editor-written Markdown on public pages: a `# heading` renders
 * as an <h2>, so the page keeps exactly one <h1> (FR-072).
 */
export const NO_H1: Components = {
  h1: ({ node: _node, ...props }) => <h2 {...props} />,
}
