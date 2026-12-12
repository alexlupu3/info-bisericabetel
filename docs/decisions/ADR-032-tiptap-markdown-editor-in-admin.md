# ADR-032: Visual Markdown editor (TipTap) in the admin

- **Status:** Accepted
- **Date:** 2026-12-08
- **Related:** [ADR-005](ADR-005-merge-pwa-admin-into-app.md), [ADR-029](ADR-029-series-site-independent-taxonomy.md)
- **Implements:** FR-130

## Context

Editors wrote Markdown (richtext body, card description, series description) in plain textareas. During UAT, non-technical editors could not be expected to know the syntax. The stored value must stay Markdown: the public site renders it with `react-markdown` (CommonMark, no GFM), the API, translations and MCP tools all exchange Markdown, and no data migration is wanted.

## Options Considered

- **Plain textarea with a live preview.** No new dependency, but editors still type syntax.
- **MDXEditor.** Full-featured, but large, opinionated UI and MDX-oriented, which does not fit the Betel look or the CommonMark-only renderer.
- **Milkdown.** Markdown-native, but a plugin-heavy setup with a smaller community and more styling work.
- **TipTap 3 with `@tiptap/markdown` (chosen).** Headless (the toolbar and styling are ours), an official Markdown parse/serialize round-trip, and a small, controllable feature surface.

## Decision

1. One reusable component, `packages/app/src/admin/components/ui/MarkdownEditor.tsx`, replaces every Markdown textarea in the admin (content form and series form, base and translation mode). Behaviour and toolbar are specified in FR-130.
2. TipTap packages (`@tiptap/react`, `starter-kit`, `markdown`, `extensions`, `pm`) are pinned to the exact same version. The admin is lazy-loaded, so they ship only in the admin chunk, not the public hub.
3. The editor offers only what the public renderer shows; other node types are disabled so editors cannot produce Markdown that the hub would not display.
4. Stored values remain Markdown; there is no API or schema change.

## Consequences

- Markdown is normalised by the serializer when a value is saved through the editor (list markers, escaping and blank lines may be rewritten). The editor never emits a change on load, so opening and closing an item does not mark the form dirty or alter stored text.
- Content that uses unsupported syntax (e.g. GFM tables) is not editable visually; the raw "Markdown" view remains the escape hatch.
- Upgrading TipTap means re-checking the round-trip for headings, lists, links and the `newlines` modes.
- 2026-12-08: the Richtext form builds on this to edit the title as the first (level-1 heading) line of the content; `data.title` / `data.body` storage is unchanged (FR-130).
