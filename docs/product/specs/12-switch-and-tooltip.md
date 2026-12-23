# Spec 12 — Shared switch and tooltip, and a guard against hand-written popups

Phase 3, part 2. FR-136. Read [README → UI components phase](README.md#ui-components-phase-specs-1114) first.

## 1. Summary

Icon-only admin buttons explain themselves through the browser's `title`, which never shows for keyboard or touch users and looks like the operating system. The one hand-made tooltip cannot be dismissed with Escape. The publish switch is styled inline, so the next switch would be copied. Add `Tooltip` and `Switch` wrappers, use them, and add a check that keeps hand-written popups from coming back.

## 2. Goals / Non-goals

**Goals:** one tooltip and one switch for the app; hints reachable by keyboard; an automatic guard.

**Non-goals:** `title` used to show truncated text (file names, row names); checkboxes; the public app's `title` props (they are component props, not tooltips); visual redesign.

## 3. Current state

Files are under `packages/app/src/admin/`. Line numbers are from `main` at `cac8eb9`.

| Where | Today |
|---|---|
| `pages/ContentPage.tsx` ~L875 publish toggle | `<button role="switch">`, pill-shaped, `title` hints the action |
| `components/series/SeriesForm.tsx` ~L378 locked-slug info | hand-made `role="tooltip"`, CSS only |
| `components/ui/MarkdownEditor.tsx` `ToolButton`, `HeadingMenu` | `title` equal to `aria-label` |
| `components/shell/AdminSidebar.tsx` collapse; `components/ui/Dialog.tsx` close | same |
| `components/content/ShortLinksTab.tsx` copy, copy per language, delete | same |
| `components/content/GroupPinToggle.tsx`; `components/analytics/ItemsTable.tsx` CSV | `title` adds a description |
| `pages/ContentPage.tsx` group sort and add buttons | `title` equal to `aria-label` |
| `pages/ContentPage.tsx` "Extinde / Restrânge toate" | visible text already says it |
| `pages/ContentPage.tsx` `SiteCircles`, content type icon | **meaning only in `title`** on elements that cannot take focus: site names and content type are missing for keyboard and touch users |

## 4. User flows

**Keyboard editor:** Tab to an icon button → its hint shows → Escape hides it, focus stays.
**Phone editor:** tapping the info button beside a locked series link shows the explanation.

## 5. Requirements

**FR-136**

1. Every icon-only admin button shows its name on hover and keyboard focus. Escape hides the tooltip without closing a dialog around it.
2. The locked-slug explanation also opens by tap or press (`toggleable`).
3. A tooltip never holds the only copy of information. `SiteCircles` and the content type icon expose their meaning as text for screen readers.
4. The publish switch looks and behaves as today: stable name ("Publicat: <name>"), state in `aria-checked`, contrast per FR-132, usable with Space and Enter.
5. A check in `pnpm lint` fails when code outside `packages/app/src/ui/` imports `@ui-sdk/*` or writes `role="menu"`, `"menuitem"`, `"listbox"`, `"option"`, `"switch"`, `"tooltip"` or `"combobox"`.

## 6. Design

- **`src/ui/Tooltip.tsx`:** one component, `<Tooltip label="…">{button}</Tooltip>`, using the trigger's `render` prop so the button keeps its own element and `aria-label`. Set one shared delay here. Style: `ui-popup`, `theme-overlay`, `text-xs font-content`, normal case, `max-w-60`.
- **Name or description:** when the text equals the button's `aria-label`, make sure a screen reader does not read it twice. When it adds information (pin toggle), it is a description. See `type` in the tooltip docs.
- **Editor toolbar:** buttons call `preventDefault` on `mousedown` to keep the selection; this must keep working.
- **Disabled buttons** show no tooltip. Leave undo and redo natively disabled.
- **`src/ui/Switch.tsx`:** `checked`, `onCheckedChange`, `aria-label`, test id. Move the existing classes; style from `data-checked`.
- **Publish toggle is optimistic today.** Keep `togglePublishMut`'s behaviour; the switch stays controlled by the item's state.
- **Guard:** a small Node script under `packages/app/scripts/`, run by the app's `lint` script. No ESLint. Scan `.ts` and `.tsx` only: `index.css` names these roles in selectors. `scripts/` at the repo root is mostly gitignored, so do not put it there. Do this last, when nothing is left to report.
- **Cost:** about 7 kB gzip for both together, measured without the app. Check they land in the admin chunk and not the public entry.

## 7. Contracts

Provides `Tooltip` and `Switch`. Spec 01's rollout page should use `Switch`. Consumes spec 11: `SeriesPicker` still has `role="listbox"` and `"option"` until then, so the guard would fail.

## 8. Rollout

One PR after spec 11. Revert to roll back.

## 9. Testing

- Existing: `admin-publish-toggle`, `admin-toast`, `a11y-smoke`, `admin-group-pin`, `admin-sidebar`, `admin-short-links`, `series-admin` (locked slug ~L87).
- New: tooltip on focus and Escape inside a dialog; Space on the publish switch; site names present in the accessible text of a row.
- Guard: show that it fails on a sample violation, then remove the sample.

## 10. Work breakdown

1. `Switch` wrapper and publish toggle.
2. `Tooltip` wrapper and the locked-slug tooltip.
3. Replace `title` on the icon buttons in section 3.
4. Text for `SiteCircles` and the content type icon.
5. Guard script, tests, docs.

## 11. Open questions

1. Remove the hint on "Extinde / Restrânge toate"? Default: yes, the text says it.

## 12. Doc integration

- `requirements.md`: move FR-136 to the admin section as Implemented; drop "tooltips" from FR-132's Deferred list.
- `AGENTS.md`: add switch and tooltip to the code map row; mention the check beside the UI components rule.
- `frontend-design` skill §7: name the new wrappers.
