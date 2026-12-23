# Spec 11 — Series picker and heading menu on the shared menu

Phase 3, part 1. FR-135. Read [README → UI components phase](README.md#ui-components-phase-specs-1114) first.

## 1. Summary

Two admin popups are still written by hand: the "Adaugă serie" list in the content form and the paragraph-style menu in the Markdown editor. Neither can be operated with the arrow keys, and both carry their own outside-click and Escape code. Move both onto the shared `Menu` (ADR-035).

## 2. Goals / Non-goals

**Goals:** full keyboard use, correct roles and focus return for both; delete their outside-click and Escape code.

**Non-goals:** a search field in the series list; the editor's link popover; other toolbar buttons (their tooltips shipped, FR-136); any new look.

## 3. Current state

- `packages/app/src/admin/components/series/SeriesPicker.tsx` — `role="listbox"` whose options are separate Tab stops. Choosing one removes it from the list; at `SERIES_PER_ITEM_MAX` (2) the add button disappears, and focus is lost with it.
- `packages/app/src/admin/components/ui/MarkdownEditor.tsx`, `HeadingMenu` — `role="group"` of `aria-pressed` buttons. Focus stays in the editor, so Escape is caught by a capturing `document` listener.
- `packages/app/scripts/check-ui-wrappers.mjs` (run by `pnpm lint`) — `EXCEPTIONS` allows `SeriesPicker.tsx` its `listbox` and `option` roles; the check fails once the entry is no longer needed.
- `packages/app/src/ui/Menu.tsx` — wrapper with `Menu`, `MenuTrigger`, `MenuContent`, `MenuItem` (uppercase, `text-xs`).
- `packages/app/src/admin/components/content/RowMenus.tsx` — reference usage.
- Both popups live inside an admin `Dialog`. They are the first ui-sdk popups to do so.

## 4. User flows

**Editor, series:** Tab to "Adaugă serie" → Enter opens → arrows or typing a letter move → Enter adds the chip and closes. Escape closes the list only; the dialog stays open.

**Editor, heading:** opens "Stil paragraf" with the current style marked → chooses → the style applies to the selection and the caret is back in the text.

## 5. Requirements

**FR-135**

1. Both popups open with Enter, Space or Arrow Down, move with arrows, Home and End, choose with Enter, and close on Escape without choosing.
2. Escape in an open popup never closes the dialog around it; the next Escape does (BR-060 still applies).
3. Series: after adding, focus returns to "Adaugă serie", or to the last chip's remove button when the maximum is reached. After removing a chip, focus goes to "Adaugă serie".
4. Series: empty states keep their text ("Nicio serie creată încă.", "Nicio altă serie.") and can be reached by a screen reader. Drafts keep "(ciornă)".
5. Heading: exactly one style is marked as current. After choosing, the editor has focus and the selection is unchanged. After Escape, focus is on the menu button.
6. Heading options keep their style previews.

## 6. Design

- **Series is a `Menu`, not a `Select` or `Combobox`.** Choosing runs an action (add) and nothing stays selected. The code is already loaded; Combobox would add about 10 kB gzip for a list of this size.
- **Wrapper additions** in `src/ui/Menu.tsx`:
  - `MenuItem` gets `plain?: boolean`: normal case, `text-sm`, for names and previews.
  - `MenuRadioGroup` and a styled `MenuRadioItem` with `closeOnSelect`. Mark the current item with the 3 px accent bar: extend `.ui-option[data-selected]` in `index.css` to `[data-checked]`.
- **Series focus:** use `finalFocus` on `MenuContent`, or move focus in the handler as `useRowMenu()` does. Check the case where the trigger unmounts.
- **Heading focus:** `onPick` already calls `editor.chain().focus()`. Make sure the closing menu does not take focus back to the button afterwards.
- **Popup motion** comes from `.ui-popup` (FR-137); add none. Closed content stays mounted until the exit ends, so tests wait for it to go.
- **Keep every `data-testid`:** `series-field`, `series-add-btn`, `series-options`, `series-option-<id>`, `series-chip-<id>`, `series-chip-remove-<id>`, `markdown-heading-menu`, `markdown-heading-option-<level>`.
- No API, data, configuration or security change. Public bundle: `Menu` and its radio parts are already in the public entry; measure and report the difference (baseline about 215.6 kB gzip).

## 7. Contracts

Provides `MenuItem plain`, `MenuRadioGroup` and `MenuRadioItem`. Consumes `Dialog`'s Escape rule (spec 9, ADR-035).

## 8. Rollout

One PR, no flag. Revert the PR to roll back.

## 9. Testing

- Existing: `series-admin.cy.ts` (heading menu ~L153, picker ~L296–342).
- New in `popup-keyboard.cy.ts`: both popups by keyboard, focus after adding the first and second series, focus and selection after choosing a heading.
- Replace the stand-in test "Escape handled by a ui-sdk control inside a dialog…" with the real series menu. Keep "Escape in the Markdown editor closes the dialog".
- By hand: VoiceOver and a phone.

## 10. Work breakdown

1. Wrapper additions and styles (`src/ui/Menu.tsx`, `index.css`).
2. `SeriesPicker.tsx` (after 1).
3. `HeadingMenu` in `MarkdownEditor.tsx` (after 1).
   With 2: remove the `SeriesPicker.tsx` entry from `EXCEPTIONS` in `check-ui-wrappers.mjs`.
4. Tests and docs.

## 11. Open questions

None. Default if series grow past about 25: revisit Combobox.

## 12. Doc integration

- `requirements.md`: move FR-135 to the admin section as Implemented; drop "series picker" from FR-132's Deferred list.
- `overview.md` → Shared UI components: no change unless a new wrapper file is added.
