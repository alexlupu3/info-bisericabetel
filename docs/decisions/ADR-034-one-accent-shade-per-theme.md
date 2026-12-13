# ADR-034: One accent shade per theme for every site-coloured element

- **Status:** Accepted
- **Date:** 2026-12-14
- **Supersedes:** the separate ring shade and the raw-accent decoration rule of [ADR-033](ADR-033-derived-accent-ink-and-ring.md)
- **Related:** [ADR-033](ADR-033-derived-accent-ink-and-ring.md), [ADR-028](ADR-028-borderless-surfaces-and-shadows.md), [ADR-022](ADR-022-server-side-head-injection-and-content-snapshot.md)
- **Implements:** FR-132

## Context

ADR-033 gave site text a derived ink shade (≥ 4.5:1), focus and state cues a lighter ring shade (≥ 3:1), and left hairlines, the collar bar and dots on the raw accent. On a bright accent the three visibly differ: on a light page the Est site name is olive (`#7a6400`) while its hairlines are yellow (`#ffd000`). A site must read as one colour.

## Options Considered

1. **The ink shade everywhere** — one colour per theme; ink already meets every lower target (3:1 for rings and bars).
2. **The raw accent everywhere** — the brand colour, but yellow text on a light page and dark red on a dark one become unreadable (the problem ADR-033 fixed).
3. **Keep three shades** — rejected by the product owner: the mismatch is the problem.

## Decision

Option 1. `accentShades()` returns only `inkLight`/`inkDark`; `accentShadeVars`/`accentShadeStyle` emit `--accent-ink-light` and `--accent-ink-dark`. `index.css` resolves `--accent-ink` per theme and sets `--accent-ring` to the same value (the name stays for focus and state rules). The public app no longer sets the raw `--accent` on `<html>`; hairlines, the collar bar, the switcher dot and blockquote bars use `--accent-ink`, scoped with `.accent-scope` where an element shows another site than the page's. The server snapshot does the same (group hairline, collar, hero site name), keeping parity (ADR-022). The admin theme is unchanged (both names are its `--accent` token).

## Consequences

- Every site-coloured element on a page has the same colour; in the light theme a bright accent is darker than the brand colour everywhere, not only in text.
- Share images and other generated graphics still use the raw brand colour; they are not page UI.
- Focus rings get stronger contrast (≥ 4.5:1 instead of ≥ 3:1).
