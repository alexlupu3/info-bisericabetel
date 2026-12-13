# ADR-033: Derived accent ink and ring shades for text and focus

- **Status:** Accepted; the separate ring shade and the raw-accent decoration rule are superseded by [ADR-034](ADR-034-one-accent-shade-per-theme.md)
- **Date:** 2026-12-13
- **Related:** [ADR-028](ADR-028-borderless-surfaces-and-shadows.md), [ADR-022](ADR-022-server-side-head-injection-and-content-snapshot.md), [ADR-030](ADR-030-share-image-as-is-and-light-brand.md)
- **Implements:** FR-132

## Context

Site accents are data (`sites.accent`, editable at runtime, FR-019). A raw accent is a brand colour, not a guaranteed readable one: on the light and dark surfaces it can fail 4.5:1 as small text (the site label) and 3:1 as a focus outline or selected-state bar. Fixing this by editing hex values in code is impossible (sites are data) and would break as soon as the super-admin picks another colour. The raw accent must stay available for decoration (hairlines, bars, share images).

## Options Considered

1. **Derive shades from the accent at render time** — a pure helper mixes the accent toward black (light theme) or white (dark theme) until contrast is met.
2. **Per-site `accent_text` column** — editors pick a second colour; explicit, but doubles the data to maintain, needs a migration and Locations UI, and can be wrong in one theme.
3. **Monochrome labels** — drop accent from text and focus; always readable, but loses the per-site identity ADR-028 and the design language rely on.

## Decision

Option 1. `accentShades(hex)` in `packages/shared/src/accent.ts` returns `inkLight`/`inkDark` (≥ 4.5:1) and `ringLight`/`ringDark` (≥ 3:1) against every surface of the theme (`THEME_SURFACES`, checked against `index.css` by a unit test). It mixes toward black (light) or white (dark) in 1% sRGB steps and returns the accent unchanged when it already passes. `accentShadeVars`/`accentShadeStyle` emit `--accent-ink-light`, `--accent-ink-dark`, `--accent-ring-light`, `--accent-ring-dark`; a non-hex accent (e.g. `currentColor`) yields `initial` for all four, so the CSS falls back to `--text`.

`index.css` resolves `--accent-ink` and `--accent-ring` per theme (`data-theme` or `prefers-color-scheme`) under `:root, .accent-scope`; the admin theme sets both to `--accent`. Use `--accent-ink` for accent text, `--accent-ring` for focus outlines, text-input focus lines, selected-state bars and link underlines; raw `--accent` only for decoration. The public app sets the vars on `<html>` (`useRootAccent`) and on each `SiteLabel` (`.accent-scope`); the server snapshot emits the same class and inline style, keeping parity (ADR-022).

## Consequences

- Any accent the super-admin chooses yields readable text and a visible focus ring without extra data entry.
- The derived shade can differ from the brand colour (darker in light theme, lighter in dark); the brand colour still appears in decorative uses and share images.
- The admin accent tokens were nudged to pass on their own (`#bf4800` to `#b24300` light, `#ff6200` to `#ff7824` dark).
- Surface tokens changed in `index.css` must be mirrored in `THEME_SURFACES`; the unit test fails otherwise.
- No WCAG conformance is claimed (NFR-007); the field edge contrast trade-off of ADR-028 is unchanged.
