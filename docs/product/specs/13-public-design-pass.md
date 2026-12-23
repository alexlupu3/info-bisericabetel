# Spec 13 — Public hub design pass

Phase 4, part 1. FR-137. Read [README → UI components phase](README.md#ui-components-phase-specs-1114) first.

## 1. Summary

The groundwork (accent shades, React 19, keyboard support) deliberately left the look alone. The product owner's original goal was "top-notch aesthetics", and noted after Phase 2 that "everything still looks the same". This spec makes the home page visibly better, inside the Betel style.

**This spec has a gate: mockups first, code after the product owner picks a direction.**

## 2. Goals / Non-goals

**Goals:** a stronger first screen, clearer hierarchy between groups and cards, a site switcher people notice, quiet motion.

**Non-goals:** new fonts, new colours, rounded cards or a different brand; new features; content or data changes; the phone deck's behaviour (ADR-026); the admin (spec 14).

## 3. Current state

- `public/pages/HomePage.tsx`, `components/PublicHero.tsx`, `SiteSwitcher.tsx`, `components/content/{GroupBlock,CardItem,PosterItem,VideoItem,RichtextItem}.tsx`, `PublicFooter.tsx`.
- `packages/api/src/services/seo/render-snapshot.ts` prints the same markup and classes on the server (ADR-022).
- Observed:
  - The switcher is a small grey uppercase label (`text-xs`, `--muted`); it is the page's main control.
  - The hero `<h1>` is `text-4xl` at every width, with a lot of empty space around it on desktop.
  - Group headings (`text-sm`) are smaller than the card titles under them (`text-xl`).
  - Cards with and without an image have very different weight next to each other.
  - The hero's website link is `--muted` at 50% opacity: 1.99:1 in light and 2.72:1 in dark. Text needs 4.5:1. `BrandSignoff.tsx` uses the same style, and the empty state on `HomePage.tsx` uses 60%.
  - Menus and lists appear without a transition.

## 4. User flows

Unchanged. A visitor should know within one screen which site they are looking at and how to change it.

## 5. Requirements

**FR-137**

1. The approved mockups are implemented for `/` and `/:siteSlug`, at phone and desktop width, light and dark. Item and series pages stay consistent with them.
2. All text reaches 4.5:1 and all controls 3:1, for every site accent (FR-132).
3. The switcher shows the current site at a glance and has a touch target of at least 44 px.
4. Popups open and close with a short transition (at most 180 ms); none under `prefers-reduced-motion`.
5. No layout shift between the server snapshot and the app. FR-073's limits hold.

## 6. Design

- **Step 1, mockups.** Two or three directions for the home page, each at 375 px and 1280 px, light and dark, with real content shapes: a group of cards, a single card with and without an image, a poster, a video, a richtext, the empty state, and a site page in a bright accent. Use the `frontend-design` skill. Say what each direction trades off and recommend one.
- **Gate.** The product owner picks. Record the choice in this spec.
- **Step 2, build** in small commits: hero and switcher → groups and cards → footer and empty states → motion.
- **Snapshot parity:** any markup or class change is made in `render-snapshot.ts` in the same commit. `snapshot-parity.cy.ts` guards it, and `index.css` scans that file for Tailwind classes.
- **Popup motion** belongs in `.ui-popup` (`index.css`), through `data-starting-style`, `data-ending-style` and `--transform-origin`. It applies to the admin too. Closed content stays mounted until the exit transition ends, so tests that expect it gone must wait for it.
- **Sites are data:** names vary in length and accents in brightness. Try a long name.
- **Performance:** CSS only, no animation library. Before changing anything, record the LCP median FR-073 asks for; it has never been measured, and Phase 2 added 64 kB gzip to the public JavaScript. Measure again at the end.

## 7. Contracts

Provides popup motion for spec 14. Consumes ADR-022, ADR-026, ADR-028, ADR-034.

## 8. Rollout

One PR. CSS and markup only; revert to roll back. Installed apps update through the service worker.

## 9. Testing

- Existing: `snapshot-parity`, `borderless-theme`, `a11y-smoke`, `home`, `site-label`, `section-preview`, `semantic-html`.
- New: contrast of the hero link in both themes; switcher touch target.
- By hand: screenshots before and after for the PR (both widths, both themes, every site); a real iPhone in Safari.

## 10. Work breakdown

1. LCP baseline and mockups. **Stop for approval.**
2. Hero, switcher, contrast fixes.
3. Groups, cards, footer, empty state.
4. Popup motion.
5. LCP after, screenshots, tests, docs.

## 11. Open questions

1. Which direction? Decided at the gate.
2. May groups get larger headings than today? Default: yes.
3. Any site whose look the product owner admires? Ask before drawing.

## 12. Doc integration

- `requirements.md`: move FR-137 to the public section as Implemented; record the LCP median in FR-073.
- `frontend-design` skill: write down the rules the chosen direction adds (type scale, card weights, motion).
- An ADR only if the direction changes a rule of ADR-028.
