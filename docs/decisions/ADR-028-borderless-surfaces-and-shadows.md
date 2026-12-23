# ADR-028: Borderless surfaces and shadows

- **Status:** Accepted
- **Date:** 2026-11-06
- **Related:** [ADR-022](ADR-022-server-side-head-injection-and-content-snapshot.md), [ADR-027](ADR-027-admin-dialogs-native-dialog-and-modal-content-form.md)

## Context

The public hub and admin used outlines to separate layers, with little tonal separation in dark mode. A shared surface scale makes depth legible while keeping the editorial typography and sharp corners.

## Options Considered

- Retain borders and increase contrast: explicit boundaries, but preserves the line-heavy appearance.
- Use surface steps with soft shadows: clearer layer hierarchy and fewer lines, with an input-boundary contrast trade-off.

## Decision

Both interfaces share the light/dark surface tokens in `packages/app/src/index.css`, retaining system preference and explicit light/dark overrides. Admin accent, on-accent and status colours remain independent; site accents remain data.

- `--bg` is the page; `--surface` with `--sheen`, `--shadow-1` identifies cards and panels.
- `--surface-2` with `--shadow-2` identifies raised/hovered surfaces; secondary buttons and selected rows use the surface step. Selection may also use a 3px inset accent bar.
- `--surface-3` with `--sheen`, `--shadow-3` identifies dialogs, menus, popovers, toasts and drawers. Backdrops use `--scrim`.
- Inputs use the recessed `--field` fill; admin fields also have a resting bottom line (`--field-edge`, since 2026-12-23). Dividers become spacing or alternating surface bands. The former border token is removed; table collapse/spacing remains structural.
- Corners stay sharp; existing circles remain, and switches are pill-shaped (track and knob, since 2026-12-22). The SSR snapshot uses the same classes and stylesheet as React.
- Interactive elements retain a 2px accent focus-visible outline, offset by 2px. Text fields additionally show a 2px accent inset bottom line on focus. Labels/placeholders remain visible.
- In forced colours, cards, controls, dialogs and menus regain a 1px `CanvasText` border because fills and shadows may disappear. Selected states also receive a system-colour outline.

## Consequences

The recessed field fill alone has less than 3:1 contrast against its surroundings, so under WCAG 1.4.11 it does not identify a control. In the admin, fields therefore have a 1px resting bottom line, `--field-edge` (`#74747e` light, `#8a8a94` dark; at least 3.5:1 on every admin surface), painted as an inset shadow; `.field-frame` gives it to a field made of several parts. The product owner chose it on 2026-12-23 over a full outline and over no edge. The public app's only field, the language `<select>` shown with three or more languages, has no resting edge; no conformance is claimed for it.

Forced colours is a deliberate exception to the borderless theme. Browser regression tests cover light/dark public and admin cards, fields, overlays and focus behaviour; visual QA remains necessary when adding new components.

## Update History

- 2026-12-13: Focus outlines, the focus line on text inputs and the selected-state bar now use the derived `--accent-ring` shade instead of the raw accent ([ADR-033](ADR-033-derived-accent-ink-and-ring.md)). The resting field-edge contrast trade-off above is unchanged.
- 2026-12-23: Admin fields gained the resting `--field-edge` bottom line, replacing the accepted low-contrast trade-off there (see Consequences; FR-138). A 3px accent top rule on public cards without an image was tried the same day and rejected by the product owner: cards stay borderless, except the accent bar at the left of a video's or image's label.
