# Spec 10 — Series (Serii)

- **Status:** Ready for implementation
- **Date:** 2026-11-10 (item display revised 2026-11-17; coherence review applied 2026-12-03)
- **Reserved IDs:** FR-116 – FR-134 (FR-116 – FR-129 used), BR-065 – BR-069, ADR-029
- **Migration (provisional):** next free file after `0016_group_section_preview.sql` (`0017_series.sql` today; spec 01 may take it first — whoever merges second renumbers)
- **Coordination:** [README.md](README.md) row 10

## 1. Summary

Many recurring gatherings in the church belong to a specific ministry: Mom to Mom, Girls Gathering, Young Professionals, Familii, Fiicele Sarei, El-Betel. Today each event is an isolated card. Nothing ties together the cards of one ministry, and a visitor who likes one Girls Gathering evening cannot find the next one.

A **Series** ("Serie" in the admin and in public copy) is a named label an editor attaches to content items. Each published series gets a public home page `/serie/:slug` with a short description (what it is, who it is for), an optional call to action, and everything currently published in that series: its upcoming events first, then its other items (posters, texts, videos). Every item in the hub names its series, linking to that page: on cards and texts as a quiet line under the title, on posters and videos in a "collar" attached to the bottom of the media, together with the site.

Series are **independent of sites** (BR-065). Some series happen at one site (Girls Gathering → Centru, Fiicele Sarei → Mănăștur), others are church-wide (El-Betel, Mom to Mom). The site is still known from each item, and the series page shows it next to each event.

## 2. Goals / Non-goals

### Goals
- A `series` entity managed by every admin, with a many-to-many link to content items.
- A public series page with a description and every visible item of the series from every site, including site-exclusive items: upcoming events first, then the rest.
- The series shown on every item type in the hub (Card, Richtext, Poster, Video), linking to the series page, without competing with the title or the artwork (FR-122, §6.4.1). Cards get a new reading order: title, series, location, date and time, site, description, button.
- The same reach as hub pages: server-rendered head and snapshot, JSON-LD (`EventSeries`), RSS feed per series, sitemap, `llms.txt`, MCP.
- Translations of the series name and description (manual and AI), same as content.

### Non-goals (this spec)
- **Audiences / super-groups** (women, youth, families) above series. That is stage 3, planned after spec 01 (PWA, first phase of notifications) ships. This spec only leaves room for it (§6.1, §11 open question 1).
- **Filtering the hub by series** and **push subscriptions per series**: also stage 3.
- **A series index page** (`/serie` listing every series) or a series entry in the hub navigation. See §2.1.
- **Past events** on the series page. Items follow the hub's expiry rules, so ended events are gone (decided).
- A per-series accent colour. Site accents keep their meaning (§11, decided 2026-11-12).
- Short links that point at a series page (§11 open question 2).
- **Recurring events** (an event repeating daily, weekly, monthly or every *n* periods, with cancellations and pauses). Deferred to its own future spec; the direction and the questions to settle are in `docs/product/roadmap.md` → Phase 3 → "Recurring events".
- Series analytics in the admin dashboard. Visits are recorded (FR-128), and the MCP tools show them through `byEventType`.

### 2.1 Relationship to the deferred profile-based views

On 2026-10-15 the standalone Audiences plan (`/v/{slug}` pages) was deferred indefinitely, because it adds "a new destination users have to discover" (`docs/product/roadmap.md`, Phase 2). Series pages are a different shape and respect that constraint:

- The hub stays the single entry point. There is no "Serii" menu, tab or index page.
- Visitors reach a series page only from content they already see: the series name on an item (under a card's title, in a poster's or video's collar), the item page, or a link someone shared (WhatsApp, Instagram bio, QR code at the event).
- A series page is the ministry's shareable "home", not a second feed to browse.

Stage 3 (audiences, hub filtering) must also meet this constraint: either integrated into the hub, or reachable only from content. ADR-029 records it.

## 3. Current state

- Items carry site scope (`sites[]`, `exclusive_site`) and an optional single `group_id` (`packages/api/src/db/schema.ts`). Groups are a layout container on the hub (heading, order, phone deck), so they cannot express "these items belong to the same ministry across sites and months".
- The public visibility rule lives in one place, `listPublicContent` / `findPublicItem` in `packages/api/src/services/public-content.ts` (BR-025). `siteFilter()` hides `exclusive_site` items from the all-sites view (BR-006).
- Upcoming-event selection and ordering: `selectUpcomingEvents` (`services/upcoming-events.ts`) and `compareEventSchedules` (`packages/shared/src/event-time.ts`).
- Server-rendered pages: `routes/pages.ts` (`RESERVED_SEGMENTS`, `/`, `/:siteSlug`, `/i/:itemId`) → `services/seo/page-data.ts` → `page-model.ts` → `render-head.ts`, `render-snapshot.ts`, `structured-data.ts`. `seoCache` is cleared after any admin or MCP write (`packages/api/src/index.ts`).
- Feeds: `routes/feed.ts`, `services/rss.ts` (`buildEventFeed`), keys in `services/feed-strings.ts`.
- Sitemap: `services/seo/sitemap.ts` (`sitemapEntries`). `llms.txt`: `services/llms-txt.ts`.
- SPA routes: `packages/app/src/App.tsx` (`/`, `/:siteSlug`, `/i/:itemId`). Site name label: `public/components/content/SiteLabel.tsx`.
- Group translations: `group_translations` table, `scheduleGroupTranslation` (`services/ai-translation.ts`).
- Media usage detection reads `content_items.data` / `content_translations.data` (`routes/admin/media.ts`).
- Analytics ingest accepts only `site_visit` and `link_click` (`routes/events.ts`).
- MCP tool contract: `packages/shared/src/mcp-tools.ts` (ADR-024).
- Admin menu: `packages/app/src/admin/navigation.ts`. Dialogs: `Dialog.tsx` (ADR-027), BR-060.

## 4. User flows

### Visitor
1. On the hub (any site view), a card of a series reads "O seară de închinare" with "Girls Gathering" right under the title. A poster or video of a series has a narrow band attached to its bottom edge with "Girls Gathering" on the left and, in the all-sites view, the site name on the right (site views show no site label, as today).
2. Tapping it opens `/serie/girls-gathering`: cover image, name, the description, an optional button (e.g. "Intră în grupul de WhatsApp"), then "Urmează" with the upcoming events of the series in chronological order, then "Mai multe din serie" with its other items (posters, texts, videos) in hub order. Each item shows its site name in the site's accent colour when exactly one site can be resolved for it (§6.4); otherwise it has no site label.
3. With no items at all, the page still shows the description and a short "Nu este nimic publicat momentan în această serie." message. A section with no items is omitted.
4. "← Înapoi la pagina principală" returns to the hub, in the visitor's remembered site view.
5. Someone who receives the link on WhatsApp sees a preview built from the series' cover, name and description.

### Admin
1. Sidebar → Conținut → **Serii**. The list shows each series with its name, slug, state, and number of visible items (of which upcoming events).
2. "Serie nouă" opens a dialog: Nume, Slug (prefilled from the name), Descriere (Markdown), Imagine copertă (media library), optional Link + Text buton. Saving creates a draft.
3. "Publică" makes the page public. From then on the slug is locked (BR-068).
4. In the content item dialog, a **Serii** field (multi-select chips) assigns the item to up to two series. It is available for every content type.
5. Translations: the series dialog has the same language switcher as the content form. AI translation runs in the background when configured.
6. "Șterge" asks for confirmation ("Seria va fi ștearsă. Cele N elemente asociate rămân neschimbate.", N = every assigned item, drafts and archived included) and removes the series and its assignments.

### Crawler / AI agent
- `/serie/:slug` is server-rendered with head metadata, `EventSeries` JSON-LD, a snapshot and inline data. It is listed in `sitemap.xml` and `llms.txt`.
- `/serie/:slug/feed.xml` is the RSS feed of the series. Feed items carry one `betel:series` element per published series they belong to.
- MCP: `list_series`, and `series` on `create_card` / `update_card`.

## 5. Requirements

- **FR-116** — Series entity and admin page. A `series` table (§6.1) is managed on `/admin/series` ("Serii", Conținut group, visible to every admin). From that page an admin can list, create, edit, publish/unpublish, delete, and manage translations. Create and edit happen in a `Dialog` (ADR-027) with the BR-060 unsaved-changes rule. Every write is audited (`series.create`, `series.update`, `series.publish`, `series.unpublish`, `series.delete`, `series.translation.upsert`, `series.translation.delete`).
- **FR-117** — Slugs. A slug matches `^[a-z0-9]+(?:-[a-z0-9]+)*$`, is 2–60 characters long, and is unique. It is prefilled in the admin from the name (diacritics stripped, `slugifySeries()` in `packages/shared/src/series.ts`). It can be edited while the series has never been published, and is locked afterwards (BR-068). Errors, in this order: `slug must use lowercase letters, digits and single hyphens`; `slug must be 2–60 characters`; `slug already in use`; `slug cannot change after the series was published`.
- **FR-118** — Assignment. Any content item (all four types) can belong to up to two distinct series through `content_series`. `POST /api/admin/content` and `PATCH /api/admin/content/:id` accept `seriesIds: string[]`, which replaces the whole set; on PATCH an omitted `seriesIds` keeps the current set and `[]` clears it. An unknown id returns 400 `unknown series`. `GET /api/admin/content` and `/:id` return `seriesIds`. Duplicating an item copies its series. Archiving, soft-deleting and restoring keep them. A permanent delete removes them (cascade). An item belongs to **at most 2 series**; a third returns 400 `an item can belong to at most 2 series` (two names still read as a joint event, more read as a list). The admin content form shows a "Serii" multi-select (draft series marked "ciornă") that stops offering series once two are chosen.
- **FR-119** — Translations. `series_translations (series_id, locale, name, description, cta_text)`, editable through `PUT`/`DELETE /api/admin/series/:id/translations/:locale`, with field-wise Romanian fallback. AI translation (`scheduleSeriesTranslation`, fire-and-forget, ADR-010) translates `name`, `description` and `ctaText` after create and after a change to any of them, when `OPEN_ROUTER_API_KEY` is set. It follows ADR-010 exactly as for content and groups: there is no manual/AI marker, so the job upserts each locale and overwrites a hand-edited translation when the Romanian source changes. The `link` URL is shared by all languages.
- **FR-120** — Public API.
  - `GET /api/series?locale=` returns `{ series: PublicSeries[] }` for published series, sorted by translated name (Romanian collation).
  - `GET /api/series/:slug?locale=` returns `{ series: PublicSeries, events: PublicContentItem[], items: PublicContentItem[] }` (BR-066): `events` are the series' upcoming events in chronological order, `items` its other visible items in hub display order. Both lists are complete (no cap, §6.2). Unknown or draft series return 404.
  - Every item from `GET /api/content` and `GET /api/content/:id` gains `series: string[]`, the slugs of its **published** series sorted by name. Unpublished series are never exposed.
- **FR-121** — Series page. SPA route `/serie/:seriesSlug` (`SeriesPage.tsx`) shows:
  - a header with the cover image (if any), the translated name, the description rendered as Markdown like Richtext, and a CTA button when `link` is set (text: the translated `ctaText`, else the `series.ctaDefault` key);
  - a "Urmează" section (`series.upcoming`) with the `events`, then a "Mai multe din serie" section (`series.more`) with the other `items`, both rendered by the existing content components, each with the site label of its single resolvable site, if any (§6.4); a section with no items is omitted;
  - the `series.empty` message when both are empty;
  - a back link to the hub in the remembered site view (the remembered site is used only for that link and for analytics; it never changes which items are listed or which link an item opens);
  - the not-found state (`series.notFound`) for unknown or draft slugs.

  The language switcher works as on the hub.
- **FR-122** — Series on items. Every item type that has entries in `series` names them, each name a link to `/serie/<slug>`, several joined by " · " (like the date line). Shared rules: the names are set in Franie SLight, upright, in the text colour, smaller than the title; no icon, no eyebrow, no per-series colour. On a series page that series is left out, and the element disappears when nothing is left. The item page `/i/:itemId` shows it the same way. The site label keeps today's rule on the hub (shown only in the all-sites view); on series and item pages it names the single resolvable site, else it is omitted (§6.4).

  **Title prefix.** When an item shows a series name and its displayed title starts with that same translated name followed by `:`, `–`, `—` or `|` (case- and diacritic-insensitive), the title is displayed without that prefix and separator (`stripSeriesPrefix()` in `packages/shared/src/series.ts`). Only a series actually rendered on that item counts, so on a series page, where the current series is not shown, the title stays whole. If nothing would remain, the full title is kept. The stored title is unchanged, and `<title>`, share previews, feeds and JSON-LD use the full title.

  Per type (design in §6.4.1):
  - **Card:** a series line directly under the title, as its subtitle. Cards get a new reading order for every card, with or without series: title → series → location → date · time → site label → description → CTA button or link arrow. The card is no longer wrapped in one `<a>`: the title carries the external link and stretches it over the card (`::after`), and the series links sit above that overlay.
  - **Richtext:** the same series line under its title, or at the top of the block when it has no title. The site label stays where it is.
  - **Poster and Video:** a **collar**, a flush full-width band attached to the bottom edge of the image or player, inside one shared frame, holding the series on the left and the item's site label on the right (stacked when the column is too narrow). The site label moves into the collar. With only a series or only a site the collar holds that one; with neither there is no collar and no frame. The poster's `<a>` wraps the image only; the collar is its sibling. A video's own title stays above the player.
  - **Phone deck tiles (ADR-026):** in the collapsed phone deck only, cards show the series as one ellipsised line under the title, and the title clamp drops to 2 lines when a series is shown. Posters keep the collar at its height and the image crops from its own bottom; the site name is hidden there as on every tile, leaving a short accent hairline. In a collapsed tile the series is plain text, not a link, so tile gestures keep today's meaning (swipe moves the pile, the top tile's own link still opens the item, a tap elsewhere expands the group, ADR-026). On desktop and once the group is expanded, the series names are links.
- **FR-123** — Server rendering. `GET /serie/:slug` is server-rendered like `/i/:itemId` (ADR-022), with:
  - a unique `<title>` (`seriesPageTitle()` in `packages/shared/src/seo.ts`) and a description (the first 160 characters of the plain-text description, else the `series.metaFallback` key);
  - canonical, `og:*`, and `og:image` from the cover's 1200×630 derivative (`ensureOgImage`, spec 06), else the hub brand image;
  - a snapshot of the header and items, and inline initial data;
  - `Cache-Control: no-cache`, a strong ETag, and the `seoCache` entry `page:/serie/<slug>`.

  Unknown or draft slugs return 404 with `noindex`. `serie` is added to `RESERVED_SEGMENTS`.
- **FR-124** — Structured data. A series page embeds an `EventSeries` node (`@id` `<base>/serie/<slug>#series`, `name`, `description`, `url`, `image`, `organizer` → the organisation node) whose `subEvent` lists the BR-030-eligible `Event` nodes among its upcoming `events` (a narrower set than the page's `events` list, which also keeps dated items without a resolvable site). The site is resolved with no page site. Because those nodes carry a site `PostalAddress`, the series page snapshot and SPA footer show the addresses of the distinct sites they reference, through the existing site-address footer renderer (ADR-022: marked-up data must be visible). An item page's `Event` gains `superEvent` → the `@id` of each published series it belongs to (one value, or an array when there are several).
- **FR-125** — Series feed. `GET /serie/:slug/feed.xml` (`?lang=`, ETag/304, the same rate limit and headers as the site feeds) is the RSS feed of the series' upcoming events (the `events` part of BR-066 only: feeds are event feeds, BR-025), titled with `feed.title.series` / `feed.description.series`, capped at 100 items like the site feeds. The channel `<link>` is `/serie/<slug>`, the Atom self link `/serie/<slug>/feed.xml` (with `?lang=` when set), and each entry links to `/i/<id>`. Unknown or draft series return 404 `text/plain`. In every feed, each item gains one `betel:series` element per published series it belongs to, and none when it has none. The series page head carries `<link rel="alternate" type="application/rss+xml">` through `registerHeadTags()`. `/serie/<slug>/feed.xml` (with or without `?lang=`) must reach the server both through the Vite dev proxy and past the service worker's navigation denylist, whichever of spec 01 and this spec merges first (§7); `/serie/<slug>` itself stays shell-served under the worker.
- **FR-126** — Discoverability. `sitemap.xml` lists `/serie/<slug>` for every published series. Its `lastmod` is the newest of the series' `updated_at` and its visible items' `updatedAt`. `llms.txt` gains a "Series" section listing each published series' page and feed.
- **FR-127** — MCP. Both surfaces expose:
  - `list_series` (read-only): published and draft series with `slug`, `name`, `state`, `itemCount`, `upcomingCount`;
  - an optional `series: string[]` (slugs, draft series included) on `create_card` and `update_card`, which replaces the set; omitted keeps it, `[]` clears it. Unknown slugs and more than two slugs are errors (FR-118). Slugs are resolved to ids in `services/series.ts` on the remote surface; the stdio server resolves them through the authenticated `GET /api/admin/series` list before calling the content REST endpoints with `seriesIds`, so both surfaces return the same errors.

  `list_cards` returns `series` (assigned slugs, draft series included) on both surfaces. The contract lives in `packages/shared/src/mcp-tools.ts`. `pnpm --filter @betel/mcp parity` passes, and `parity --calls` gains `list_series` and a card read with series.
- **FR-128** — Analytics. `POST /api/events` accepts `series_visit`, with `url` = `/serie/<slug>` and `site` = the visitor's remembered site or null. The SPA sends it once per series per 30 minutes (`localStorage` key `betel-track-series-<slug>`, wrapped in try/catch).
- **FR-129** — Media usage. A media file used as a series `cover_image` counts as "in use" in the media library: it is listed with the series name, and deleting it is refused like for content.

## 6. Design

### 6.1 Data model (migration `0017_series.sql`, provisional number)

```sql
CREATE TABLE series (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug               text NOT NULL UNIQUE,
  name               text NOT NULL,
  description        text NOT NULL DEFAULT '',
  cover_image        text,
  link               text,
  cta_text           text,
  state              text NOT NULL DEFAULT 'draft' CHECK (state IN ('draft', 'published')),
  first_published_at timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE content_series (
  content_item_id uuid NOT NULL REFERENCES content_items(id) ON DELETE CASCADE,
  series_id       uuid NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  PRIMARY KEY (content_item_id, series_id)
);
CREATE INDEX content_series_series_idx ON content_series (series_id);

CREATE TABLE series_translations (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  series_id   uuid NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  locale      text NOT NULL REFERENCES languages(code) ON DELETE CASCADE,
  name        text,
  description text,
  cta_text    text,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (series_id, locale)
);
```

Mirror these tables in `schema.ts` (`series`, `contentSeries`, `seriesTranslations`). Check that the `languages` FK matches `group_translations`. There is no manual/AI marker to copy (ADR-010, FR-119).

Validation (`packages/shared/src/series.ts`, shared by REST, MCP and the admin form): `SERIES_NAME_MAX = 60`, `SERIES_DESCRIPTION_MAX = 5000`, `SERIES_CTA_MAX = 40`, `link` an absolute `http(s)` URL, `isSeriesSlug`, `slugifySeries`, plus fixed error strings (FR-117 and `name is required`, `name must be at most 60 characters`, `description must be at most 5000 characters`, `link must be an http(s) URL`, `ctaText must be at most 40 characters`, `ctaText requires link`, and `an item can belong to at most 2 series` with `SERIES_PER_ITEM_MAX = 2`).

Why many-to-many: a joint evening (Familii + Young Professionals) is realistic, and moving from a single `series_id` column to a join table later is a data migration. The admin UI still makes "one series" the easy path, and an item is capped at two (FR-118).

Room for stage 3 (audiences): a later `audiences` table plus an `audience_id` (or a join table) on `series`. Nothing in this spec depends on it.

### 6.2 Visibility (`services/public-content.ts`)

- `listSeriesContent({ seriesId, locale })` applies `visibilityFilter()` and `EXISTS (content_series …)` with **no `siteFilter()`**. This is the BR-006 exception (§6.2.1). It returns `{ events, items }`:
  - `events`: `selectUpcomingEvents` over the visible items (items with `startDate` that have not ended, in-progress multi-day included, ordered by `compareEventSchedules`);
  - `items`: every other visible item (no `startDate`: posters, texts, videos, undated cards), in hub display order (the `queryVisible` order).

  Neither list is capped: a series is expected to hold tens of items, and the page must show all of them. Only the series feed keeps the 100-item cap of the site feeds. If a series ever grows past a few hundred items, add pagination in a follow-up. An item is in exactly one of the two lists. Group membership plays no role on a series page: items are listed individually, without group headings or phone decks.
- `queryVisible` adds `series` with a correlated subquery: `array_agg(s.slug ORDER BY s.name)` over `content_series` joined to `series` with `state = 'published'`, defaulting to `'{}'`. That puts it on every public surface (hub JSON, item page, snapshot, feeds) through the existing single query (BR-025). Measure the hub query before and after with `EXPLAIN ANALYZE` on production-sized data. If it regresses noticeably, load the slugs with a second query keyed by item ids instead.
- `findSeriesBySlug(slug, locale)` returns the published series merged with its translation (field-wise Romanian fallback), or null.

#### 6.2.1 BR-006 exception (decided by the product owner)
Site-exclusive items appear on series pages and in series feeds. The exception belongs to the `exclusive_site` rule itself, not to series: BR-006 is amended to list where exclusive items are visible. The boundary, stated once:
- **Keep site filtering:** the hub and site listings (`GET /api/content`, `/`, `/:siteSlug`), their feeds (`/feed.xml`, `/:siteSlug/feed.xml`), `llms.txt` item lists, and push targeting in spec 01 (which follows the subscriber's hub view).
- **No site filter, publication and expiry still apply:** the item's own page and JSON (`/i/:itemId`, `GET /api/content/:id`), and a published series' page, JSON and feed (`/serie/:slug`, `GET /api/series/:slug`, `/serie/:slug/feed.xml`).

BR-025, FR-036, the content model, user flow 12 and ADR-009 / ADR-021 get a dated cross-reference to this boundary (§12).

### 6.3 API

Public (`routes/series.ts`, prefix `/api`):

| Method | Path | Response |
|---|---|---|
| GET | `/series?locale=` | `{ series: PublicSeries[] }` |
| GET | `/series/:slug?locale=` | `{ series: PublicSeries, events: PublicContentItem[], items: PublicContentItem[] }` / 404 |

`PublicSeries = { slug, name, description, coverImage: string \| null, link: string \| null, ctaText: string \| null }` (shared type; `name`, `description` and `ctaText` translated with Romanian fallback).

Admin (`routes/admin/series.ts`, auth: any admin):

| Method | Path | Notes |
|---|---|---|
| GET | `/admin/series` | all series, plus `itemCount` (publicly visible items, BR-066), `upcomingCount` (of which upcoming events) and `assignmentCount` (every assigned item, drafts, expired, archived and soft-deleted included; used by the delete confirmation) |
| POST | `/admin/series` | creates a draft, 201 |
| PATCH | `/admin/series/:id` | partial update; `slug` only while `first_published_at IS NULL` |
| POST | `/admin/series/:id/publish` / `/unpublish` | publish sets `first_published_at` on first publish |
| DELETE | `/admin/series/:id` | hard delete, cascades assignments and translations |
| GET | `/admin/series/:id/translations` | |
| PUT / DELETE | `/admin/series/:id/translations/:locale` | |

Business logic sits in `services/series.ts` (create, update, publish, delete, assign) so REST and remote MCP share it (ADR-024). `setItemSeries(itemId, seriesIds)` runs inside the content write's transaction.

### 6.4 Public UI (`packages/app`)

Use the `frontend-design` skill before building.

- `App.tsx`: `<Route path="/serie/:seriesSlug" element={<SharedPublicRoute page="series" />} />`.
- `public/pages/SeriesPage.tsx`: fetches `/api/series/:slug` (or reads the inline initial data on first load, like `ItemPage`). It renders the header, the "Urmează" and "Mai multe din serie" sections and the empty and not-found states, and sets `document.title` with `seriesPageTitle()`.
- Site label on series and item pages: every item is shown with the resolved site of `resolveItemSite(item, null, sites)`. That covers an exclusive site, or exactly one `sites[]` entry. Items with no single site (church-wide, several sites) get no label. On the hub the existing rule stays: the label appears only in the all-sites view. `SiteLabel` gains a `site` prop (or a sibling component) instead of overloading `showInAllSites`. Item links on a series page resolve with no page site, as on the item page.
- `public/components/content/SeriesNames.tsx`: renders `item.series` (minus the current page's series) against the translated slug → name map in `SeriesContext` (from `GET /api/series?locale=`, keyed by locale and refetched when the language changes, like `SitesContext`), as links joined by " · ", or as plain text inside a collapsed deck tile. Unknown slugs render nothing; an empty result renders nothing. Used by the card and Richtext series line and by the collar.
- First paint: server-rendered pages (hub, site, item and series pages) put the published series names for the rendered items into the inline initial data (`render-page.ts`), and `initial-data.ts` seeds the `SeriesContext` query for that locale, so the snapshot and the first client render name the same series.
- `public/components/content/MediaCollar.tsx`: the poster and video collar (series + site label), rendered by `PosterItem` and `VideoItem` below the media inside a shared frame. It replaces their current standalone `SiteLabel`.
- `CardItem.tsx`: the new reading order and the stretched link (the `<article>` is no longer inside `<a>`; the title's link covers the card through `::after`; the CTA stays a styled `<span>` under the overlay). The deck tile CSS in `index.css` (`data-tile` slots) follows the new order.
- `render-snapshot.ts` prints the same markup, card order and collar, and the series page structure (snapshot parity, ADR-022).

#### 6.4.1 How items show their series

Decided with the product owner on 2026-11-17 after several mockup rounds. Goal: the series is part of the item's identity (event titles today read "Fiicele Sarei: O femeie după inima Lui"), so it sits with the title, but it never competes with the title or covers the artwork.

Shared typography: Franie SLight, upright, normal case, text colour (not muted), about 15 px on items in the grid and 12.5 px in deck tiles; several series joined by a muted " · ". No icon, no letter-spaced eyebrow, no italic, no pill, no per-series colour (site accents keep their meaning). Each name is a link with a tap target of at least 24 px, underlined on hover and focus. A visually hidden `series.lineLabel` prefix ("Serie:") makes screen readers announce "Serie: Girls Gathering". The series is a `<p>` next to the heading, never inside it, so the heading text stays the title alone.

**Card** (top to bottom):
1. media head, when present (16:9 thumbnail; unchanged);
2. **title**, Franie Bold, the dominant element;
3. **series line**, about 3 px under the title, so it reads as the title's second line; about 12 px to the next block binds it to the title;
4. **location** and **date · time**, in today's meta style (`META_ROW_CLASS`, pin and calendar glyphs), location first, rows tightly spaced;
5. **site label** (`SiteLabel`, today's style and colour), closing the practical block, aligned with the meta rows;
6. **description**;
7. **CTA** button (today's outlined button) when `cta` is set, else today's bottom-right link arrow, with enough bottom padding that the arrow never touches the site label.

Missing rows collapse: a card with only a title is valid and shows just the title. This order applies to every card, with or without series, so the deck tile slots, the snapshot and the Cypress selectors that assume the date row comes first need the same change.

**Link structure (card).** Today the whole card is one `<a>`, and a series link inside it would be a nested link (invalid HTML, unreliable on touch). The card becomes an `<article>` whose title holds the external `<a>`, stretched over the card with `::after`; the series links get `position: relative` and a higher `z-index`, so they stay clickable while a tap anywhere else opens the item's link. Hover lift and focus ring move to the article (`:focus-within`). Cards without a link keep no overlay.

**Richtext.** Same series line under the title, or at the top of the block when there is no title. Nothing else changes.

**Poster and Video: the collar.** A flush, full-width band on the bottom edge of the image or player, in the same frame and surface as the media (today a 1 px border; if the borderless theme on `feat/borderless-theme` lands first, the shared surface layer instead), so the item reads as one object whose body is the media. It holds the series names (same typography as on cards) on the left and the site label (today's style) on the right, sharing a line, and stacking when they do not fit (narrow columns, two series). Series only or site only: that element alone, left-aligned. Neither: no collar and no frame, the media stands alone as today. The poster's link arrow stays inside the image, above the seam. Structure: one `<article>` frame with the media and the collar as siblings, the poster's `<a>` wrapping only the image, so no stretched link is needed. A video's optional title stays above the player. Why the bottom: a poster's own artwork usually carries its headline at the top, and a video reads like a player with its caption under it.

**Phone deck tiles (ADR-026).**
- Card tile: the series is one ellipsised line under the title; the title clamp drops from 3 to 2 lines only when a series is shown. Site label and CTA stay hidden as today, and the description stays hidden except in today's text-only fallback (a card with neither image nor date keeps its clamped description).
- Poster tile: the tile is a flex column; the collar keeps its height (one line, ellipsis) and the image takes the rest, anchored top, so only the image's bottom is cropped. The site name is hidden as on every tile and remains as a short accent hairline on the seam. A site-only poster has no collar in the tile.
- In collapsed tiles the series names are plain text, not links, so the ADR-026 gestures are unchanged: a swipe moves the pile, the top tile's link opens the item, a tap elsewhere expands the group. `previewTile` also applies on desktop and after expansion, so the plain-text switch keys on the collapsed phone state, not on `previewTile`. The links work on desktop and once the group is expanded.

**Series page:** the current series is omitted from every item; an item that also belongs to another series still shows that one.

**Item page:** the same rendering as in the hub.

The implementer validates the final look with the `frontend-design` skill, in both themes and at phone width, against a mixed feed (card, Richtext, poster, video), a card/poster group for the deck, and two series plus a site on a narrow poster.

UI keys, appended to `keys.ts` and `UI_DEFAULTS` with the `series.` prefix:

| Key | Romanian default |
|---|---|
| `series.upcoming` | Urmează |
| `series.more` | Mai multe din serie |
| `series.empty` | Nu este nimic publicat momentan în această serie. |
| `series.notFound` | Seria nu a fost găsită. |
| `series.backToHub` | Înapoi la pagina principală |
| `series.ctaDefault` | Află mai multe |
| `series.lineLabel` | Serie: |
| `series.metaFallback` | {name} — Biserica Betel |
| `feed.title.series` | {series} — Biserica Betel |
| `feed.description.series` | Evenimentele care urmează din seria {series} |

Check the placeholder syntax against the existing keys and use whatever they use.

### 6.5 Admin UI

- `navigation.ts`: `{ id: 'series', path: 'series', label: 'Serii', icon: Tags, superAdminOnly: false }` after Conținut in the Conținut group, plus `'series'` in `NavItemId` and in `PAGE_ELEMENTS`.
- `admin/pages/SeriesPage.tsx`: a list (name, slug, state badge "Publicată"/"Ciornă", "N elemente · M evenimente urmează"), a "Serie nouă" button, and per-row actions Editează / Publică or Retrage / Vezi pagina (opens `/serie/<slug>` for published series) / Șterge.
- `admin/components/series/SeriesDialog.tsx` + `SeriesForm.tsx`: the fields from §4, using the Markdown editor that Richtext uses and `ImagePicker`. When the slug is locked, it is read-only with the hint "Adresa nu se mai poate schimba după publicare." The language switcher works like `ContentForm`.
- `ContentForm.tsx`: a "Serii" field below the site scope section, as chips with an add popover listing every series (draft ones suffixed "(ciornă)"). Hint: "Elementul apare pe pagina fiecărei serii publicate, indiferent de locație."
- API client: `api.series.*`; `seriesIds` on the content payloads.

### 6.6 SEO, feeds, sitemap, llms.txt

- `PageRequest` / `PageKind` gain `'series'`. `PageModel` gains `series: PublicSeries | null` and `seriesNames: Record<string, string>` (published slugs → translated names for the rendered items, also written into the inline data), and `items` holds both BR-066 lists (events, then the other items; the snapshot prints them as the two sections). `loadPageModel` loads the series, its content, and the cover derivative into `shareImage`. `subEvent` (FR-124) is built from the events only.
- `structured-data.ts`: an `eventSeriesNode(model)`. `eventNode` adds `superEvent` when `item.series` is non-empty (needs the series list in the model; the item page loads it).
- `routes/feed.ts`: a `/serie/:slug/feed.xml` handler reusing `buildEventFeed` with a series scope. `buildEventFeed` takes the channel link and self URL from its scope instead of deriving them from the site (a null site would otherwise yield `/` and `/feed.xml`); see FR-125 for the values. `rss.ts` emits `betel:series`.
- `sitemap.ts`: `sitemapEntries` takes a `seriesLists` argument.
- `llms-txt.ts`: a "Series" section.

### 6.7 Configuration, security, performance

- No new environment variables.
- Public endpoints expose only published series and visible items. Draft series names never appear in public JSON, the snapshot, feeds or the sitemap.
- Admin endpoints require an authenticated admin (any role, decided by the product owner). Text fields are stored as given and escaped by the renderers. `link` is validated as `http(s)`, and the description goes through the same Markdown renderer as Richtext.
- Caching: series pages go through `seoCache`, which is cleared by any admin write (the hook already covers `/api/admin/series`). `/api/series*` sets no explicit `Cache-Control`, like `/api/content` today; clients rely on the service worker's `NetworkFirst` API cache (5 minutes).

## 7. Contracts

**Provides**
- `series`, `content_series`, `series_translations` tables. `PublicSeries` and the `series` field on public items. `packages/shared/src/series.ts`.
- `listSeriesContent`, `findSeriesBySlug` (`services/public-content.ts`). This is the only place the BR-006 series exception is implemented.
- Route `/serie/:slug` (SPA + server-rendered) and `/serie/:slug/feed.xml`. `serie` becomes a reserved first path segment, so a future site-creation flow (FR-019) must reject it as a slug.

**Consumes**
- Spec 03: `RESERVED_SEGMENTS`, `registerHeadTags()`, `PageModel`, the snapshot renderer, `absoluteUrl()`.
- Spec 02: `buildEventFeed`, `selectUpcomingEvents`, feed rate limit.
- Spec 06: `ensureOgImage` / `ogDerivativePath` for the cover.
- Spec 05: the MCP tool contract.
- Spec 09: `navigation.ts`, `Dialog`, BR-060.
- Spec 08: tile rules and `data-tile` slots (§6.4.1 changes the card tile order and adds the collar to poster tiles).
- Spec 01 (not yet shipped): owns the service-worker denylist and the Vite proxy list. Whichever merges second makes sure both lists carry `/serie/<slug>/feed.xml`: if this spec lands first, it adds the pattern to today's `navigateFallbackDenylist` and `server.proxy` in `vite.config.ts`, and spec 01's replacement `DENYLIST` in `packages/app/src/pwa/denylist.ts` must include `/^\/serie\/[^/]+\/feed\.xml$/`; if spec 01 lands first, this spec adds that pattern to `denylist.ts` and still adds the proxy entry. Test the feed returns XML through Vite and with an installed worker.

## 8. Rollout

- No feature flag. The first deploy changes the hub even before any series exists: every card uses the new reading order (title, location, date · time, site, description, CTA) and the stretched-link structure, and posters and videos in the all-sites view show their site label in a collar instead of a standalone label. Public items gain `series: []`. Before creating the first series, check the hub against existing content in both themes and at phone width (all-sites and one site view, a group deck).
- Deploy: the migration runs at startup. Then create the series in the admin, assign items, and publish.
- Rollback: redeploy the previous image. The new tables are ignored by old code, and dropping them is a separate manual step.

## 9. Testing

Cypress (`cypress/e2e/series.cy.ts`, API stubbed):
- Admin happy flow: create a series → slug prefilled → save draft → publish → slug field locked; assign a series in the content dialog, and the payload contains `seriesIds`.
- Admin delete confirmation shows `assignmentCount`, including a series assigned only to drafts.
- Public: a hub card with `series: ['girls-gathering']` shows the series line directly under the title, and clicking it opens the series page while clicking elsewhere on the card still opens the card's link (no `a a` in the DOM); the card's rows come in the FR-122 order; the page shows "Urmează" with the stubbed events and "Mai multe din serie" with the other items, in the given order, each with its site label; a section with no items is not rendered; the empty state; the unknown slug state.
- Poster and video: the collar renders under the media with the series and the site label, outside the poster's `<a>`; the series links to the series page; clicking the poster image still opens its external link; series-only, site-only and neither (no collar) variants.
- Admin: a third series cannot be chosen in the content form, and the API stub's 400 is shown.
- Regression: in collapsed phone deck tiles the series is plain text (no link) under a card's title and in a poster's collar; it becomes a link once the group is expanded; on a series page the current series is left out; a text-only card tile still shows its description.
- Title prefix: "Fiicele Sarei: O femeie după inima Lui" with series Fiicele Sarei shows "O femeie după inima Lui" on the hub and the full title on the Fiicele Sarei page.
- Existing specs updated for the new card order: `event-location.cy.ts` (the location row is no longer the date row's next sibling) and `snapshot-parity.cy.ts` (it reads the item link via `article.closest('a')`, which is empty after the change; read the title link instead).

Unit (`pnpm test:unit`):
- `series.ts` slug, slugify and validation, including error order.
- `sitemapEntries` with series.
- `eventSeriesNode` / `superEvent` in `seo.test.ts`.
- `buildEventFeed` emitting `betel:series`, and the series channel and self links.
- `stripSeriesPrefix` (separators, case/diacritics, blank remainder keeps the title).

Manual, against a real database (routes and SQL are untested by the suite):
1. The migration applies on a copy of production.
2. An exclusive item assigned to a series appears in `/api/series/:slug` but not in `/api/content` (all-sites view); a series with more than 100 items returns all of them, while its feed stops at 100.
3. A draft series exposes nothing publicly (`/api/content` slugs, `/serie/x` → 404, sitemap, feeds).
4. Permanently deleting an item removes its `content_series` rows; deleting a series leaves items intact.
5. MCP parity: `pnpm --filter @betel/mcp parity --calls`.
6. `EXPLAIN ANALYZE` of the hub query before and after.
7. The Rich Results Test / Schema validator on a series page.

## 10. Work breakdown

| # | Task | Files | Depends on |
|---|---|---|---|
| T1 | Migration, schema, shared types and `series.ts` helpers + unit tests | `db/migrations/0017_series.sql`, `db/schema.ts`, `packages/shared/src/{index,series}.ts` | — |
| T2 | `services/series.ts` + admin REST + audit + AI translation hook | `services/series.ts`, `routes/admin/series.ts`, `services/ai-translation.ts`, `index.ts` | T1 |
| T3 | Content assignment (`seriesIds` on create/patch/get, duplicate copies) + media usage | `routes/admin/content.ts`, `routes/admin/media.ts` | T1 |
| T4 | Public visibility: `series` on items, `listSeriesContent`, `findSeriesBySlug`, public routes | `services/public-content.ts`, `routes/series.ts`, `routes/content.ts` | T1 |
| T5 | Admin UI: nav item, Series page, dialog, content form field, client | `admin/navigation.ts`, `AdminApp.tsx`, `admin/pages/SeriesPage.tsx`, `admin/components/series/*`, `ContentForm.tsx`, `admin/api/client.ts` | T2, T3 (stub-able) |
| T6 | Public UI: route, `SeriesPage`, `SeriesContext` (seeded from inline data), `SeriesNames`, title prefix, card reorder + stretched link, `MediaCollar` for poster/video, tile CSS, site label prop, UI keys, `series_visit` | `App.tsx`, `public/pages/SeriesPage.tsx`, `public/context/SeriesContext.tsx`, `public/initial-data.ts`, `public/components/content/*`, `i18n/keys.ts`, `shared/i18n-defaults.ts`, `shared/series.ts`, `routes/events.ts` | T4 (stub-able) |
| T7 | Server rendering + JSON-LD + snapshot | `routes/pages.ts`, `services/seo/{page-data,page-model,render-head,render-page,render-snapshot,structured-data}.ts`, `shared/seo.ts` | T4, T6 markup |
| T8 | Feeds, sitemap, llms.txt, proxy/denylist | `routes/feed.ts`, `services/rss.ts`, `services/feed-strings.ts`, `services/seo/sitemap.ts`, `routes/sitemap.ts`, `services/llms-txt.ts`, `vite.config.ts` | T4 |
| T9 | MCP: `list_series`, `series` on card tools, parity cases | `shared/mcp-tools.ts`, `routes/mcp.ts`, `packages/mcp/src/{index,parity-check}.ts` | T2, T3 |
| T10 | Cypress specs + doc integration (§12) | `cypress/e2e/series.cy.ts`, docs | all |

## 11. Open questions

Decided by the product owner on 2026-11-10:
- ~~Do `exclusive_site` items appear on series pages?~~ **Yes**, with the site label. The exception is documented as part of the `exclusive_site` rule (BR-006), not as a series rule.
- ~~Past events on the series page?~~ **No**: ended events are omitted, as on the hub (BR-066).
- ~~Who manages series?~~ **Every admin.**
- ~~Phasing?~~ Stages 1 (entity, admin, page, series on items) and 2 (SEO, RSS, sitemap, MCP) ship together in this spec. Stage 3 (audiences, hub filtering, push per series) comes after spec 01 and its first notification phase.

Decided by the product owner on 2026-11-12:
- ~~Non-dated items on the series page?~~ **Yes.** Every visible item marked as part of the series appears, whatever its type or content (BR-066): upcoming events first, then the rest.
- ~~Series on Posters and Videos in the hub?~~ **Yes, without being intrusive.** Never over the artwork (superseded in form on 2026-11-17, below).
- ~~A per-series colour?~~ **No.** Series names stay neutral, and site accents keep their meaning.
- ~~Slug locked after the first publish?~~ **Yes** (BR-068).
- ~~Many-to-many?~~ **Yes**, with a single series as the easy path in the admin.
- The word is **"Serie"**; code uses `series`.

Decided by the product owner on 2026-11-16:
- ~~Series line on the item page `/i/:itemId`?~~ **Yes, kept.** It is the item page's only way to the ministry's page (FR-122).

Decided by the product owner on 2026-11-17 (design rounds):
- ~~A quiet line below every item?~~ **Replaced.** The series is part of the item's identity: under the title on cards and texts, in a bottom collar on posters and videos together with the site, which fixes the same "detached label" problem for the site (FR-122, §6.4.1).
- ~~Card reading order?~~ **Title, series, location, date · time, site, description, button**, for every card.
- ~~Typography?~~ Upright Franie SLight, smaller than the title, the same on cards and in the collar. No icon, eyebrow or italic.
- ~~Separator between series?~~ **" · "**, like the date line.
- ~~How many series per item?~~ **At most 2** (FR-118). More than two reads as a list, not a joint event.

Still open, each with the default this spec uses:
1. **Audience model shape for stage 3** (one audience per series vs. many). *Default: decide in the stage 3 spec. Nothing here blocks either.*
2. **Short links to a series page** (for WhatsApp groups and QR codes). *Default: out of scope. The canonical `/serie/<slug>` URL is already short and shares a proper preview.*
3. **Series name repeated in the title** ("Fiicele Sarei: O femeie după inima Lui" right above "Fiicele Sarei"). *Default: strip the prefix at display time, specified in FR-122 ("Title prefix"). Open only in case the product owner prefers editors to shorten titles by hand.*

## 12. Doc integration

**Applied now** (specs branch, per [README.md](README.md) → Integration of shared docs): the spec row, BR block and ownership rows in the specs README; the planned FRs in `requirements.md`; the roadmap entry; ADR-029 (Proposed) and its index row.

**Applied with the code:**

`docs/domain/business-rules.md`
- BR-006 (amended): "…visible only when that specific site is selected (`GET /api/content?site=<slug>`). **Exceptions:** the item's own page and JSON (`/i/:itemId`, `GET /api/content/:id`) and the page, JSON and feed of each published series it belongs to (`/serie/:slug`, `GET /api/series/:slug`, `/serie/:slug/feed.xml`) show it regardless of the site view, with its site named; publication and expiry still apply. Hub and site listings, their feeds, `llms.txt` and push targeting keep the site filter. This is a hard visibility rule for church-wide and other-site listings regardless of its `sites[]` array."
- BR-065: Series are independent of sites. A series has no site scope, and its page lists items from every site. The site of each item is still resolved from the item (`exclusive_site`, else a single `sites[]` entry) and shown next to it; an item with no single site has no label there. An item belongs to at most two series.
- BR-066: A series page lists every item of the series that the hub would consider visible (published, not expired), from every site, whatever its type, through `listSeriesContent` (`services/public-content.ts`): first the upcoming events (items with a `data.startDate` that has not ended, in-progress multi-day included) ordered by `compareEventSchedules`, then every other item in hub display order; neither list is capped (the series feed keeps the 100-item feed cap). Group membership is ignored on the series page. A series feed lists only the upcoming events (feeds are event feeds, BR-025). Ended events disappear, as on the hub.
- BR-067: Only published series are public. A draft series has no page (404), is not shown on items, has no feed, and no sitemap or `llms.txt` entry, and is absent from every item's `series` list, so no item shows it. Its assignments are kept and appear when it is published.
- BR-068: A series slug can change only until the series is first published (`first_published_at`). Afterwards it is fixed, because shared links and printed QR codes point at it.
- BR-069: Deleting a series removes only its assignments and translations, never its items. Soft-deleting, archiving or restoring an item keeps its series. A permanent delete removes them. Duplicating an item copies them.
- BR-025: add "Series pages and feeds use `listSeriesContent` in the same module; it shares `visibilityFilter()` but not `siteFilter()` (BR-006)."
- BR-052 (amended): the location row sits directly above the date/time row, under the title and series (card order, FR-122), instead of directly below the date/time row.

`docs/domain/entities.md` — new section:
> ### Series
> - Purpose: label content items that belong to the same ministry or recurring gathering (e.g. Mom to Mom, Girls Gathering) and give it a public home page
> - Key attributes: slug (unique, fixed after first publish), name, description (Markdown), cover image, optional link + CTA text, state (`draft` | `published`), `first_published_at`
> - Relationships: many-to-many with Content Item via `content_series`; translations in `series_translations`; no site relationship (BR-065)
> - Lifecycle: created as draft by any admin on `/admin/series`; published/unpublished; hard-deleted (assignments cascade, items untouched — BR-069)
> - Validation rules: FR-117 and `packages/shared/src/series.ts`

Plus, on **Content Item** → Relationships: "may belong to up to two Series (`content_series`)". On **AnalyticsEvent**: add `series_visit` to the event types, and note that `url` carries the series path for it (today the text reserves `url` for link clicks). On **Media**: a media file can be a series cover (`series.cover_image`), which counts as in use (FR-129).

`docs/domain/content-model.md` — new section "Series" after "Groups": what a series is, the difference from a group (identity vs. layout), N:M capped at two, the public page and how items show their series (FR-122: card order, collar, title prefix), BR-065–BR-069 links. Duplication section: "series assignments are copied". Site scoping section: the BR-006 boundary (§6.2.1). Event location section: the row order (BR-052). Image Handling: series covers count as in use.

`docs/domain/glossary.md`
> | Serie (Series) | A named ministry or recurring gathering (e.g. Mom to Mom) that content items are labelled with; it has a public page `/serie/:slug` listing its upcoming events and its other current items. Not a Group (layout on the hub) and not a Site (location) | FR-116 – FR-129 |

`docs/product/user-flows.md` — visitor flow "Open a series page from a card" and admin flow "Create and publish a series, assign items" (§4). Flow 12 (AI agent / feeds): exclusive events also appear in the feed of their series. Visitor card descriptions follow the FR-122 order.

`docs/product/requirements.md` — FR-036: add the series exception (BR-006). FR-048: 15 MCP tools. FR-092: the location row sits above the date/time row. FR-098: deck tiles follow the FR-122 order (title, series, location, date · time).

`docs/decisions/` — dated notes on ADR-009 (site scoping: the BR-006 exceptions) and ADR-021 (feeds: series feeds and `betel:series`); ADR-022 and ADR-026 notes for the card order, the stretched link and collapsed-tile series text.

`docs/architecture/security.md` — public series endpoints expose only published series; series admin endpoints are open to every admin role; the series feed shares the feed rate limit; the audited `series.*` actions. `docs/architecture/overview.md` — the `/serie/:slug` server-rendered route and feed.

`docs/architecture/integrations.md` — MCP: 15 tools, `list_series`, `series` on the card tools. OpenRouter: series name, description and CTA text are sent for translation. RSS: series feeds, `betel:series`, the per-series feed discovery link.

`docs/architecture/configuration.md` — `OPEN_ROUTER_API_KEY` also translates series (today it names only items and groups).

`docs/architecture/deployment.md` — the proxy/cache path lists gain `/serie/:slug` (server-rendered) and `/serie/:slug/feed.xml`.

`README.md` — the admin routes table gains `/admin/series`; the MCP tool count becomes 15.

`docs/product/roadmap.md` (Phase 2 → Profile-based views) and `docs/product/vision.md` ("deferred indefinitely"): note that the deferral applies to standalone profile pages, and that audiences are revisited as stage 3 of Series under the same no-new-destination constraint (ADR-029).

When shipped: move FR-116 – FR-129 from "Planned Features" to a permanent "Series" section, set ADR-029 to Accepted, mark row 10 shipped in the specs README, replace links to this spec (ADR-029, requirements, both roadmap sections) with FR/ADR references, and remove this spec.
