# ADR-029: Series as a site-independent, many-to-many label with a public page reached from content

- **Status:** Accepted
- **Date:** 2026-11-10 (accepted 2026-12-03, with the implementation)
- **Related:** ADR-009 (site-exclusive content), ADR-021 (RSS feed), ADR-022 (server-rendered pages), ADR-024 (MCP shared contract)
- **Implements:** FR-116 – FR-129 ([requirements](../product/requirements.md#series-serii)), BR-065 – BR-069, migration `0017_series.sql`

## Context
Many recurring gatherings belong to a ministry of the church (Mom to Mom, Girls Gathering, Young Professionals, Familii, Fiicele Sarei, El-Betel). Editors want to tie those items together and give each ministry a shareable "home" that describes it and lists what is coming up. Some ministries are tied to one site, others are church-wide, and the product owner wants this kept apart from site scoping. A later layer of audiences (women, youth, families) over the ministries is expected.

Two existing concepts sit nearby, and neither fits:
- **Groups** are a layout container on the hub (heading, order, phone deck), with one group per item.
- **Profile-based views** (`/v/{slug}` audience pages) were deferred indefinitely on 2026-10-15, because a separate destination is something users have to discover.

## Options Considered
- **Reuse groups** (a group per ministry). No new concept, but a group decides where items sit on the hub, an item can be in one group only, and groups have no page. Mixing layout and identity breaks both.
- **A free-form tag in `data` JSONB.** No migration, but no stable slug, no description or page, no translations, typos split a ministry in two, and no indexable relation.
- **A `series_id` column on `content_items`.** Simple, but a joint evening of two ministries cannot be expressed, and moving to many-to-many later is a data migration.
- **A `series` table with a `content_series` join table (chosen).** Stable slugs, a page per series, translations, many-to-many from the start, and no coupling to sites.
- **Where visitors find series:** a "Serii" menu/index page (a new destination, the reason audiences were deferred) vs. reaching a series only from content (the series named on each item, the item page, shared links). The second was chosen.

## Decision
1. A Series is its own entity (`series`, `content_series`, `series_translations`). It has **no site scope** (BR-065). The site of each event comes from the item.
2. Items and series are **many-to-many**, capped at two series per item (a joint event of two ministries; more would read as a list). The admin UI keeps one series as the easy path.
3. Each published series has a public page `/serie/:slug`, server-rendered like item pages, listing every visible item of the series (BR-066): upcoming events first, then its other items. It has `EventSeries` JSON-LD and its own RSS feed (events only).
4. Site-exclusive items **do** appear on series pages and feeds, with their site named. This is documented as an exception of the `exclusive_site` rule (BR-006), next to the item page, not as a series rule.
5. The hub stays the single entry point. There is no series menu or index page, and series are reached from content and shared links: the series name under a card's title, or in the collar at the bottom of a poster or video (FR-122). Stage 3 (audiences, hub filtering, push per series) must meet the same constraint.
6. Slugs are fixed once a series is first published (BR-068). Only published series are visible anywhere public (BR-067).

## Consequences
- Showing the series with the title changes every card: a new reading order (title, series, location, date, site, description, button) and a stretched link instead of one `<a>` around the card, so the series link is not nested. Posters and videos gain a collar that also carries the site label.
- One new public route family (`/serie/…`). The `serie` path segment is reserved, so a future site-creation flow must reject it.
- The public item query gains a `series` slug list, a small cost on the hub's hottest query. Not yet measured on production-sized data (local data was too small, 2026-12-03); if `EXPLAIN ANALYZE` shows a regression, the fallback is a second query keyed by item ids.
- BR-006 becomes "hidden from church-wide and other-site listings" instead of an absolute rule. Reviewers must keep the exception limited to `listSeriesContent`.
- A natural base for later features: audiences as a layer over series, per-series push subscriptions, hub filtering.
- Follow-ups not scheduled: short links to a series page, series analytics in the dashboard, past events on a series page.

## Update History / Amendments
- 2026-12-23: a series page can also show featured items that do not belong to the series (FR-143 – FR-144, BR-071, BR-072). They live in their own table, `series_featured_items`, not as a flag on `content_series`, which would have put them into every query that means "belongs to this series" (item labels, feeds, counts, the two-series limit). Featured site-exclusive items widen the BR-006 exception: choosing the item is the editor's explicit decision, and its site is named. Membership is unchanged. Page colours: [ADR-036](ADR-036-series-page-theme.md).
