# ADR-035: ui-sdk provides popup behaviour in both apps, behind our own styled wrappers

- **Status:** Accepted
- **Date:** 2026-12-22
- **Related:** [ADR-027](ADR-027-admin-dialogs-native-dialog-and-modal-content-form.md), [ADR-028](ADR-028-borderless-surfaces-and-shadows.md), [ADR-034](ADR-034-one-accent-shade-per-theme.md), [ADR-022](ADR-022-server-side-head-injection-and-content-snapshot.md)
- **Implements:** FR-133

## Context

Menus and lists were written by hand, once per place. They closed on an outside click but had no arrow keys, no Escape and no focus return, and the site switcher's list had the wrong roles. More such components are planned, in both apps.

[ui-sdk](https://ui-sdk.dev) is a headless library (Apache-2.0): it supplies roles, keyboard, focus and placement and no visual style, so the Betel look stays ours. It is in beta and releases often.

## Options Considered

1. **ui-sdk in both apps.** One way to build components everywhere. Costs every public visitor about 64 kB gzip more JavaScript for one control.
2. **ui-sdk in the admin only**, with a small hand-written switcher in the public app. No public cost, but two ways to build components.
3. **Keep writing them by hand.** No dependency; each component needs its own keyboard and focus work and tests.

## Decision

Option 1, chosen by the product owner on 2026-12-22 with the measured cost known.

- Components import ui-sdk only through the wrappers in `packages/app/src/ui/` (`Menu`, `Select`). Wrappers own the look and do not accept a class name for popups and options.
- `@ui-sdk/react` and `@ui-sdk/core` are pinned to an exact version. Upgrades get their own PR.
- The site switcher is a `Select`, although choosing a site changes the URL: it is a single choice from a list, and it keeps its compact look. The server snapshot still prints plain site links for crawlers (ADR-022).
- Kept as they are: our `Dialog` (ADR-027), the toasts, and native `<select>` elements in admin forms, which are already accessible and use the phone's own picker.

## Consequences

- Public entry JavaScript grows from 147.7 kB to 211.8 kB gzip and the admin chunk from 334.6 kB to 347.8 kB. This is an accepted exception to NFR-006. Later components are cheaper because they share most of the code. The effect on LCP (FR-073) has not been measured.
- Popups use the browser's top layer and render in place, so clicks inside them bubble to the elements around them. Do not put them inside clickable cards.
- `Dialog` ignores an Escape that a ui-sdk control inside it already handled (other handled Escapes, such as the Markdown editor's, still close it), so Escape closes an open list before the dialog.
- ui-sdk's bottom-sheet code is a separate chunk that is excluded from the service worker's precache. A public popup that uses `presentation="sheet"` or `"auto"` must remove that exclusion, or it breaks offline.
- Replacing the library means rewriting the files in `src/ui/`, not their callers.

## Update History

- 2026-12-23: Added the `Switch` and `Tooltip` wrappers (FR-136) and a check in `pnpm lint` that enforces the wrapper rule (`packages/app/scripts/check-ui-wrappers.mjs`). Both are used only by the admin, but share ui-sdk code with `Select`, so the public entry grew by 3.4 kB gzip (now about 215.6 kB). The collapsed sidebar rail keeps its hand-made `RailTooltip`. Popups gained a shared open/close transition in `.ui-popup` (FR-137).
