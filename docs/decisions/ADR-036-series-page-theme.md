# ADR-036: Series page theme: a validated colour pair per mode, applied to the page and not to cards

- **Status:** Accepted
- **Date:** 2026-12-23
- **Related:** ADR-022 (server-rendered pages), ADR-028 (borderless surfaces), ADR-029 (series), ADR-034 (one accent shade)
- **Implements:** FR-140 – FR-142 ([requirements](../product/requirements.md#series-serii)), BR-070, migration `0019_series_look_and_featured.sql`

## Context
Ministries want their series page to look like their own. The public site has a light and a dark mode, cards that are told apart from the page only by a small tonal step and a shadow (ADR-028), and contrast limits that a free colour choice can easily break.

## Options Considered
- **One colour pair for both modes.** Less to edit, but a visitor in dark mode would get a light page around dark cards, or the reverse.
- **A pair per mode (chosen).** The page follows the visitor's mode; the admin form proposes the dark pair from the light one, so editing one pair is still enough.
- **Theme the cards too.** Every card colour, label, field and popup would need validating against arbitrary input, and items would look different here than on the hub.
- **Require 3:1 between the page and the cards.** The usual limit for surfaces, but it would reject the app's own default look (1.24:1 light, 1.23:1 dark).

## Decision
1. A series stores a background and a text colour for each mode, all four or none. Only the page takes them; cards, collars, popups and code blocks keep the normal theme.
2. BR-070 limits each pair against the cards of its own mode: text at least 4.5:1 on the background (as for accents, ADR-034), background at least 1.2:1 against the card colour, which keeps custom pages about as clear as the default.
3. One set of rules (`packages/shared/src/series-theme.ts`) serves the API, the admin form and both renderers. The API refuses a failing theme, and a stored one that fails is not shown.
4. Secondary text, focus rings and the logo follow from the pair; editors choose nothing else.

## Implementation
`seriesThemeVars()` puts both pairs on the page wrapper (`data-series-theme`), in `SeriesPage.tsx` and the snapshot, because the server does not know the visitor's mode; `index.css` picks the active pair and restores the normal values inside cards. `SERIES_CARD_COLOURS` repeats the card colours of `index.css` and is tested against them.

## Consequences
- In light mode the background's relative luminance is at most 0.825, so only white and near-white fail; in dark mode shades close to the dark card fail. A readable text colour exists for every background (black or white reaches at least 4.58:1).
- A change to the card colours can make a stored theme stop passing; the page then falls back to the default look.
- Anything new drawn on a series page must work with arbitrary page colours: use the theme tokens, and put content that needs the normal colours on a card surface.
- Site shades are only guaranteed on normal surfaces (ADR-034), so site-coloured marks drawn on a themed page take the text colour.
