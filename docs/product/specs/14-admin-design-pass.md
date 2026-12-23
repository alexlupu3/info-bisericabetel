# Spec 14 — Admin design pass

Phase 4, part 2. FR-138. Read [README → UI components phase](README.md#ui-components-phase-specs-1114) first.

## 1. Summary

The admin works, but its main screen is dense and parts of it speak English. Make the Content page easy to scan, and apply the same treatment to the forms.

**This spec has a gate: mockups first, code after the product owner picks a direction.**

## 2. Goals / Non-goals

**Goals:** a content list that can be scanned in seconds, Romanian labels throughout, consistent controls, a decision on field edges.

**Non-goals:** new features; drag-and-drop behaviour; navigation structure (spec 9); replacing native `<select>` elements (ADR-035 keeps them).

## 3. Current state

- `admin/pages/ContentPage.tsx` renders the list. On one row: drag handle, type icon, name, "expirat", site dots, status text, publish switch, pin, gear menu.
- Observed:
  - The status prints the raw value `{item.state}` ("DRAFT", "PUBLISHED") in a Romanian admin, in the row and in the drag preview.
  - Status text and the switch say the same thing twice. On phones the text is hidden, so the switch is alone.
  - The content form's "Tip" select lists raw values (`card`, `richtext`, `poster`, `video`).
  - The gear icon suggests settings; it opens an actions menu.
  - Fields are 1.16:1 (light) and 1.11:1 (dark) against their surface. ADR-028 accepted this.
  - Chart colours in `components/analytics/ItemDailyModal.tsx` are six fixed hex values outside the theme.
  - That modal and `components/sql/SqlConfirmModal.tsx` do not use the shared `Dialog` yet (FR-110).

## 4. User flows

**Editor:** opens Conținut → sees what is live, draft or expired without reading each row → acts on one item.

## 5. Requirements

**FR-138**

1. The approved mockups are implemented for the Content page and the content and group dialogs, at phone and desktop width, light and dark.
2. State and content type are shown in Romanian everywhere in the admin, from one shared map. Stored values and the API do not change.
3. An item's state is visible on phones, and never by colour alone.
4. Every row action stays available by keyboard and touch. Row controls have a touch target of at least 40 px on phones.
5. Chart colours come from theme tokens and are distinguishable in both themes.
6. The two remaining modals use the shared `Dialog`, with their current confirmation steps unchanged.

## 6. Design

- **Step 1, mockups.** Two directions for the Content page (375 px and 1280 px, light and dark) with a full list: groups open and closed, pinned, expired, draft, exclusive to one site, very long names. Plus one content dialog. Use the `frontend-design` skill and recommend one.
- **Gate.** The product owner picks. Record the choice in this spec.
- **Labels** (proposed): draft → Ciornă, published → Publicat, archived → Arhivat, deleted → Șters; card → Card, richtext → Text, poster → Poster, video → Video. Put them in one file under `admin/`. Series already say "(ciornă)".
- **`ContentPage.tsx`** is still about 950 lines. Move the row, group block and drag previews into their own files first, as a commit with no visual change.
- **Keep** the publish switch's accessible name (FR-132) and the after-save highlight (FR-112).
- Popup motion comes from spec 13.

## 7. Contracts

Consumes `Switch` and `Tooltip` (spec 12) and popup motion (spec 13). Touches the same rows as spec 12, so it starts after 12 is merged.

## 8. Rollout

One PR for the split and labels, one for the look. Revert to roll back.

## 9. Testing

- Update `admin-publish-toggle.cy.ts` L132 and L197, which expect "draft" and "published".
- Existing: `admin-reorder`, `admin-group-*`, `admin-content-dialog`, `admin-archive`, `popup-keyboard`, `borderless-theme`.
- New: Romanian state in the row on desktop and phone width.
- By hand: drag and drop with a mouse and on a phone; screenshots before and after.

## 10. Work breakdown

1. Split `ContentPage.tsx`; shared label map (can ship at once).
2. Mockups. **Stop for approval.**
3. List and groups.
4. Dialog forms.
5. Chart colours, the two modals, tests, docs.

## 11. Open questions

1. Labels as proposed? Default: yes.
2. Field edges: keep ADR-028's borderless fields, or add a subtle 3:1 edge? Default: show both in the mockups, then decide.
3. Gear icon or three dots for row actions? Default: three dots.

## 12. Doc integration

- `requirements.md`: move FR-138 to the admin section as Implemented.
- ADR-028: update note, or a new ADR if field edges change.
- `frontend-design` skill: list-row and form rules.
