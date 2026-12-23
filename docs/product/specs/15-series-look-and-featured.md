# Spec 15 — Series look and featured content

**Status: ready to build; every product question is decided (section 11).** FR-139 – FR-144, BR-070 – BR-072, ADR-036. Builds on the shipped Series feature (ADR-029, FR-116 – FR-129).

## 1. Summary

Every series page looks the same and shows only its own items. This spec lets a ministry make its page its own, and lets editors bring in content from outside the series:

- **Cover:** shown at the image's own proportions, with transparency kept.
- **Theme:** optional background and text colours per series, one pair for light mode and one for dark mode, accepted only when text is readable and cards stay visible.
- **Featured content:** a separate group on the page for items that do not belong to the series, such as a church-wide event on the Youth Ministry page.

The three parts are independent and can ship as separate PRs.

## 2. Goals / Non-goals

**Goals**
- A slim banner, a square logo or a portrait poster all work as a cover, uncropped and without layout shift.
- The API rejects an unreadable theme, whoever sends it. The admin form explains why and offers a fix.
- Featuring an item never makes it part of the series.

**Non-goals**
- Theming cards, the hub, item pages, share images or feeds. A theme applies to `/serie/:slug` only.
- Fonts, gradients or background images.
- Featuring from the item's own form (decided 2026-12-23: keep it simple for now).
- New MCP tools. MCP can only list series today, not edit them.
- Changing the browser bar colour (`theme-color`); spec 01 owns it.

## 3. Current state

| Area | Today | Where |
|---|---|---|
| Cover | Forced into a 16:9 box with `object-cover`, on a card surface with a shadow | `packages/app/src/public/pages/SeriesPage.tsx` (`series-cover`), mirrored in `renderSeriesMain()` in `packages/api/src/services/seo/render-snapshot.ts` |
| Transparency | Uploads become WebP and **keep** their transparency; the card surface behind the cover hides it. Share images are flattened on white | `routes/admin/media.ts`, `services/og-image.ts` |
| Image size | Not stored anywhere: `media` has no width or height | `packages/api/src/db/schema.ts` |
| Colours | Theme tokens on `:root`. Series pages always use the neutral accent | `packages/app/src/index.css`, `useRootAccent('currentColor')` |
| Contrast maths | `contrastRatio()`, `parseHex()` and `THEME_SURFACES` already exist and are tested against `index.css` | `packages/shared/src/accent.ts` |
| Page content | `events` ("Urmează") and `items` ("Mai multe din serie"), both limited to series members | `listSeriesContent()` in `services/public-content.ts` |
| Parity test | Covers `/` and `/:siteSlug`, **not** `/serie/:slug` | `cypress/e2e/snapshot-parity.cy.ts` |

## 4. User flows

**Visitor.** Opens `/serie/tineret`. In light mode the page is green with cream text and a slim transparent logo on top. Cards look as they do on the hub. After "Urmează" comes "Recomandate" with the church-wide conference, then "Mai multe din serie". Switching to dark mode shows the series' dark colours and dark cards.

**Editor, theme.** Edits the series, turns on "Culori proprii" and picks a background and a text colour under "Mod luminos". The form proposes matching colours under "Mod întunecat", which the editor can change. A preview shows both modes, each with a card. If a rule fails, the form says which one and offers "Folosește cea mai apropiată culoare". Turning the option off returns the page to the default look.

**Editor, featured.** In the same form, under "Recomandate", searches for the conference and adds it. An event leaves the page by itself once it has ended; an item without a date stays until the editor removes it.

**Crawler / AI agent.** Sees the featured items in the server-rendered page. The series' `EventSeries` data and RSS feed list only its own events.

## 5. Requirements

**FR-139 — Cover proportions**
1. The cover shows the whole image at its own aspect ratio. It is never cropped, and never drawn larger than its natural size.
2. It is at most as wide as the content column and at most `max(70svh, 20rem)` high; a tall image gets narrower instead of being cut. It is left-aligned like the title.
3. A cover with transparent areas has no surface, frame or shadow, so the page background shows through. Every other cover keeps today's frame and shadow.
4. Space is reserved before an uploaded image loads (no layout shift), on the server-rendered page and in the app.
5. Existing covers follow the same rules without being uploaded again.
6. The admin preview shows the whole cover, uncropped, on the series' background colour.

**FR-140 — Theme data and validation**
1. A series has an optional theme: a background and a text colour for light mode and another pair for dark mode. All four are set or none, stored as lowercase `#rrggbb`.
2. The API accepts a theme only if it passes every rule of BR-070. It returns 400 with the first failing rule. The same check runs in the admin form.
3. `theme: null` clears it; leaving `theme` out of a `PATCH` keeps it.

**FR-141 — Themed page**
1. On a series with a theme, everything drawn directly on the page uses the pair of the active mode: back link, title, description, button, section headings, video titles, empty message, brand block and footer.
2. Cards, collars, popups and code blocks keep the normal light or dark theme, including their own text colours.
3. Secondary text on the page uses a softer shade derived from the active pair and still reaches 4.5:1.
4. Focus rings are visible (at least 3:1) both on the page and around cards.
5. The right mode's colours are present in the first server-rendered paint, and change at once with the theme toggle or the system setting. Leaving the page restores the normal look.
6. A stored theme that no longer passes BR-070 is ignored and the page uses the default look.

**FR-142 — Theme editor**
1. The series form has a "Culori proprii" switch. It opens two groups, "Mod luminos" and "Mod întunecat", each with a colour picker and hex field for background and text, and a live preview with a card of that mode.
2. Each failing rule is shown in Romanian next to the colour it concerns. Saving is blocked while one fails.
3. "Folosește cea mai apropiată culoare" replaces a failing colour with the closest passing shade.
4. The dark pair is proposed from the light one until the editor changes it by hand; "Propune din nou" restores the proposal.

**FR-143 — Choosing featured content**
1. The series form has a "Recomandate" section: search, add, remove, at most 12 (`SERIES_FEATURED_MAX`).
2. Search offers any content item, of all four types, that is not in the series and has not ended. Drafts are offered and marked "ciornă".
3. The API rejects unknown or deleted items, items already in the series, and more than 12, with 400.
4. Changes are audited as part of `series.update`.

**FR-144 — Featured group**
1. The series page shows a "Recomandate" group between "Urmează" and "Mai multe din serie", with the same layout: events first in chronological order, then the other items in hub order. It is left out when empty.
2. It lists featured items that the hub would consider visible (published, not expired, not ended), from any site.
3. An item appears once on the page. If a featured item later joins the series, it shows only as a member.
4. A featured item names its own series and its site, as elsewhere.
5. The "nothing published" message appears only when all three groups are empty.

## 6. Design

### 6.1 Data model

One migration, `NNNN_series_look_and_featured.sql` (provisional `0019`; split it if the parts ship separately):

```sql
ALTER TABLE "series"
  ADD COLUMN "cover_width"      integer,
  ADD COLUMN "cover_height"     integer,
  ADD COLUMN "cover_transparent" boolean NOT NULL DEFAULT false,
  ADD COLUMN "theme_light_background" text CHECK ("theme_light_background" ~ '^#[0-9a-f]{6}$'),
  ADD COLUMN "theme_light_text"       text CHECK ("theme_light_text" ~ '^#[0-9a-f]{6}$'),
  ADD COLUMN "theme_dark_background"  text CHECK ("theme_dark_background" ~ '^#[0-9a-f]{6}$'),
  ADD COLUMN "theme_dark_text"        text CHECK ("theme_dark_text" ~ '^#[0-9a-f]{6}$'),
  ADD CONSTRAINT "series_theme_complete" CHECK (
    num_nonnulls("theme_light_background", "theme_light_text", "theme_dark_background", "theme_dark_text") IN (0, 4)
  );

CREATE TABLE "series_featured_items" (
  "series_id"       uuid NOT NULL REFERENCES "series"("id") ON DELETE CASCADE,
  "content_item_id" uuid NOT NULL REFERENCES "content_items"("id") ON DELETE CASCADE,
  PRIMARY KEY ("series_id", "content_item_id")
);
CREATE INDEX "series_featured_items_item_idx" ON "series_featured_items" ("content_item_id");
```

A separate table, not a flag on `content_series`: a flag would put featured items into every query that means "belongs to this series" (item labels, feeds, counts, the two-series limit).

### 6.2 Cover

- `createSeries` and `updateSeries` read an `/uploads/…` cover from disk whenever `coverImage` changes and store its size (`sharp().metadata()`) and whether it has transparent areas (`!(await sharp().stats()).isOpaque`; `hasAlpha` alone is also true for a fully opaque PNG). The client never sends these. Reading them here covers every upload route (admin, MCP) in one place.
- Existing covers: at startup, after migrations, fill in both values for series that have an uploaded cover and no size. A missing file is logged and left empty.
- An external URL has no known size or transparency. It keeps the frame and is shown at full column width and natural height, and may shift the layout.
- Reserve the space with inline styles, where *r* = width / height: `aspect-ratio: w / h; width: min(100%, <w>px, calc(max(70svh, 20rem) * r)); height: auto`. Put the calculation in one shared helper used by `SeriesPage.tsx` and `render-snapshot.ts`.
- Drop `theme-card` from the cover only when `coverTransparent` is true (decided 2026-12-23). On other covers the frame wraps the image at its own proportions.
- The form recommends an image at least 1600 px wide, because small images are no longer stretched.

### 6.3 Theme rules (BR-070)

Each pair is checked only against the cards of its own mode. Limits, using WCAG contrast:

| Rule | Limit | Default page today |
|---|---|---|
| Text on background, in both modes | ≥ 4.5:1 (the accent limit, ADR-034) | 15.2:1 light, 18.3:1 dark |
| Light background against the light card (`#ffffff`) | ≥ 1.2:1 | 1.24:1 |
| Dark background against the dark card (`#1f1f23`) | ≥ 1.2:1 | 1.23:1 |

A normal 3:1 limit for the cards would reject the app's own default look; cards are separated by a small step and a shadow (ADR-028). 1.2:1 keeps custom pages about as clear as the default.

The card rules are also the brightness limits, as relative luminance:

- **Light mode: at most 0.825.** Only white and near-white (`#fff8e7`) fail. Cream `#f5e6c8`, yellow `#ffd000` and navy `#1b2a49` all pass.
- **Dark mode: at least 0.027, or below 0.0033.** Shades close to the dark card fail, including navy `#1b2a49` (1.15:1); the form suggests a slightly lighter `#202e4d`. Black passes.

There is no upper limit in dark mode: a bright background is allowed there, but the proposal below is always dark.

A readable text colour exists for every background: black or white always reaches at least 4.58:1.

New file `packages/shared/src/series-theme.ts`, built on `accent.ts`:

- `seriesThemeErrors(theme)` returns every failing rule with its mode, for the form. `validateSeriesTheme(theme)` returns the first one or null, for the API. Light is checked before dark, in this order:
  1. `theme must be null or an object with light and dark, each with background and text`
  2. `theme colours must be #rrggbb`
  3. `theme light background is too close to the light card colour`
  4. `theme light text must have a contrast of at least 4.5:1 with its background`
  5. `theme dark background is too close to the dark card colour`
  6. `theme dark text must have a contrast of at least 4.5:1 with its background`
- `nearestSeriesColours(pair, mode)` mixes a failing colour toward black or white in 1% steps and returns the closest passing one.
- `proposeDarkColours(light)` mixes the light-mode background toward black down to the darkest shade still above the dark card limit, so the hue is kept. A background already darker than that uses the nearest passing shade. The text is the light-mode text if it passes, else the nearest passing shade.
- `seriesThemeVars(theme)` returns the CSS properties of both modes, or null for a theme that fails. The secondary shade mixes the text up to 35% toward the background, stopping at 4.5:1.

Card colours come from named constants tested against `index.css`, as `THEME_SURFACES` is now. If a design pass changes the card colours, FR-141.6 protects pages whose stored theme stops passing.

### 6.4 Applying the theme

The page wrapper gets `data-series-theme` and inline `--series-bg-light`, `--series-bg-dark` and the same for `text` and `muted`, both in `SeriesPage.tsx` and in the snapshot. The server does not know the visitor's mode, so it prints both and CSS picks one. In `index.css`:

- `:root` keeps copies of the normal values: `--base-text: var(--text)`, `--base-muted`, `--base-bg`. They are resolved at the root, so they stay correct inside the themed wrapper.
- `--series-bg`, `--series-text` and `--series-muted` take the active mode's value, with the same three selectors that pick `--accent-ink` (default, system dark, `data-theme`).
- `[data-series-theme]` sets `--bg`, `--text`, `--muted`, `--accent-ink` and `--accent-ring` from the series, plus `background` and `color`.
- Inside it, `.theme-card`, `.theme-raised`, `.theme-overlay`, `.betel-collar`, `.prose-betel code` and `.prose-betel pre` get the `--base-*` values and `color` back.

Easy to miss:

- **Focus rings around cards.** The ring is drawn outside the card, on the page, but would take the card's colour. Use a separate `--page-ring` for card outlines.
- **Accent colours.** `--accent-ink` falls back to `--text` at the root, so it must be set again in the wrapper and in cards. Site-coloured labels in cards must keep their site's shade.
- **Logo in the brand block.** It is inverted by light/dark mode. On a themed page it must follow the text colour of the active mode (light text, light logo), so a light-mode page with light text needs the light logo.
- **Website link in the brand block.** It is at 50% opacity, which fails contrast on any background. Spec 13 fixes it; if this ships first, fix it here.
- **Area past the page edge** when scrolling on phones: set the `<html>` background while the page is open, for the active mode, and clear it on leaving. It must follow the theme toggle.
- **Forced colours** (Windows high contrast) must still win.

### 6.5 Featured content

- `listSeriesContent()` also returns `featured`: joined through `series_featured_items`, same visibility rule, no site filter, excluding members. The list is `selectUpcomingEvents` followed by the remaining items, the same split as `events` and `items`.
- **Site-exclusive items may be featured.** This widens the BR-006 exception: choosing the item is the editor's explicit decision, and the site is named on it.
- Featured items do **not** affect the item's `series` list, RSS, `EventSeries.subEvent`, footer addresses, `itemCount` or the two-series limit.
- They **do** count for the sitemap `lastmod`, and their series names must be added to `pageSeriesNames()` or the first paint misses them.
- Ended events are dropped from the stored list the next time it is saved, so they do not use up the 12 places.
- Items without a date never drop off, so the form lists every featured item with a remove button.
- Duplicating an item does not copy where it is featured. Archiving and restoring keep it. A permanent delete removes it.
- The picker is a search field with a plain list of results and "Adaugă" buttons, inside the form. It needs no popup, so it passes the lint check from spec 12.

### 6.6 API

- `GET /api/series` and `GET /api/series/:slug`: `series` gains `coverWidth`, `coverHeight` (number or null), `coverTransparent` and `theme` (`{ light: { background, text }, dark: { background, text } }` or null).
- `GET /api/series/:slug` gains `featured`. The app reads it as `data.featured ?? []`, since an older cached response may lack it.
- `GET /api/admin/series` gains the same series fields and `featuredItemIds`.
- `POST` and `PATCH /api/admin/series` accept `theme` and `featuredItemIds`. The list replaces the whole set; leaving it out keeps it; `[]` clears it. It is written in the same transaction as the series.
- Errors for featured items: `unknown featured item`, `a featured item cannot belong to the series`, `a series can have at most 12 featured items`.

### 6.7 Text

New UI key `series.featured`, default "Recomandate". Admin text is Romanian, in `series-errors.ts` for the errors above.

### 6.8 Security, performance, configuration

- Colours reach inline styles, so only values that pass `#rrggbb` are ever printed. The database check is a second barrier.
- The size reader accepts only a plain file name directly under `/uploads/`, never a path with `..`.
- One extra query per series page. The page cache is already cleared after admin writes.
- No new environment variables.

## 7. Contracts

**Provides:** `packages/shared/src/series-theme.ts`; `featured` on the series payload; `series_featured_items`.

**Consumes:** ADR-022 (server and app print the same markup), ADR-028 (surfaces), ADR-034 (one accent shade), spec 10's `listSeriesContent`, spec 12's `Switch`.

**Order with other specs:** spec 13 is redesigning the public pages, including the brand block, footer and section headings, and may change card surfaces. Build the theme (6.4) after it. The cover and featured content can go first. Spec 14 changes admin forms, so whichever lands second adapts.

## 8. Rollout

- No flag. Series without a theme or featured content change in one way only: the cover is no longer cropped, and a transparent one loses its frame.
- **Before release,** look at every current cover on staging. Images chosen for a 16:9 crop will show parts that were hidden.
- Suggested PRs: cover, then featured content, then theme.
- Rollback: revert the code. The new columns and table can stay.

## 9. Testing

**Unit (`pnpm test:unit`)**
- `series-theme.test.ts`: both limits of each rule, error order, `#1b2a49` accepted in light mode and rejected in dark mode with a passing suggestion, dark proposals always valid, default colours accepted, secondary shade at 4.5:1 or more across a grid of valid themes, card colours equal to `index.css`.
- Cover size helper: slim, square, portrait, unknown size.
- `seo.test.ts`: snapshot with theme, cover size and featured group; featured items absent from `subEvent`.

**Cypress (API stubbed)**
- Happy flow: themed page with a slim cover and three groups; order and headings.
- Card text keeps the normal colours in light and dark on a themed page; leaving the page restores the look.
- The theme toggle switches between the two pairs; the system setting does too.
- Focus ring around a card on a dark themed page in light mode.
- Admin: dark colours proposed and then kept once edited; failing colour, message, suggestion, save; adding and removing a featured item.
- Only featured items: no empty message.
- Featured group with an event and an undated item: order.
- A transparent cover has no frame; an ordinary one keeps it.
- Add `/serie/:slug` to `snapshot-parity.cy.ts`.

**By hand (routes and SQL have no automated tests)**
- Each 400 above through the API; `PATCH` with and without each new field.
- Startup fill-in of existing covers, including one missing file.
- A site-exclusive item, a draft, an undated item and an ended event as featured.
- A transparent PNG uploaded through the admin, on a light and a dark theme.
- iPhone Safari: scrolling past the edge, and a tall cover.

## 10. Work breakdown

| # | Task | Files | Needs |
|---|---|---|---|
| 1 | Migration, schema, shared types | `db/migrations/`, `db/schema.ts`, `shared/src/series.ts` | — |
| 2 | Cover: size and transparency reading, startup fill-in, display, admin preview | `services/series.ts`, `SeriesPage.tsx`, `render-snapshot.ts`, `SeriesForm.tsx`, `ImagePicker.tsx` | 1 |
| 3 | Featured: query, API, sitemap, series names | `services/{series,public-content}.ts`, `routes/{series,sitemap}.ts`, `services/seo/page-{data,model}.ts` | 1 |
| 4 | Featured: public group and picker | `SeriesPage.tsx`, `render-snapshot.ts`, `keys.ts`, `i18n-defaults.ts`, `SeriesForm.tsx` | 3 |
| 5 | Theme rules and API validation | `shared/src/series-theme.ts`, `services/series.ts` | 1 |
| 6 | Theme on the public page | `index.css`, `SeriesPage.tsx`, `BrandSignoff.tsx`, `render-snapshot.ts` | 5, spec 13 |
| 7 | Theme editor | `SeriesForm.tsx`, `series-errors.ts` | 5 |

Tasks 2, 4, 6 and 7 touch the same files, so do them one after another. Tests and docs go with each task.

## 11. Open questions

None.

**Decided by the product owner, 2026-12-23**

- A series has separate colours for light and dark mode.
- The featured group goes between "Urmează" and "Mai multe din serie", and is called "Recomandate".
- Any content can be featured, not only events.
- No way to feature an item from its own form for now.
- Only covers with transparent areas lose the frame and shadow; ordinary photo covers keep them.

## 12. Doc integration

Applied with the code, not by this spec.

- **`requirements.md`:** add FR-139 – FR-144 to "Planned Features" before the build starts. On shipping, move them to "Series (Serii)" and amend FR-120 (payload), FR-121 (cover, three groups) and FR-126 (`lastmod`).
- **`business-rules.md`:**
  - BR-070: A series theme is a background and a text colour for light mode and another pair for dark mode, all four or none. In each mode, text needs at least 4.5:1 on its background, and the background at least 1.2:1 against that mode's card colour. The API enforces this, and a stored theme that fails is not shown.
  - BR-071: A series can feature up to 12 items of any type that are not its members. They show on its page while visible on the hub, from any site; an ended event drops off, an undated item stays until removed.
  - BR-072: Featuring is not membership. It does not change the item's series, feeds, structured data, counts or the two-series limit.
  - Amend BR-006: a site-exclusive item also shows on the page of a published series that features it. Amend BR-066: the page has three groups.
- **`content-model.md`, `entities.md`, `glossary.md`:** new Series fields, `series_featured_items`, "Featured item (Recomandat)".
- **ADR-036 — Series page theme: a validated colour pair per mode, applied to the page and not to cards.** Records why there are two pairs instead of one, and the 1.2:1 limit. Add an update note to ADR-029 for featured content.
- **`user-flows.md`, `roadmap.md`:** the two editor flows; a line under Series.
- **`frontend-design` skill:** which elements sit on the page and which on cards on a themed page.
