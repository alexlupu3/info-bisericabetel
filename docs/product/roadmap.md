# Roadmap

## Phase 1 — Launch
- **Goal:** a working public hub and admin tool covering all core requirements
- **Deliverables:**
  - Public PWA: single-page content hub with per-site filtering, site switcher, preference persistence
  - Four content types: Card, Richtext, Poster, Embedded YouTube Video
  - Groups (Cards and Posters), drag-and-drop ordering, site scoping
  - Auto-expiry (expired items hidden from the public hub), draft/published/archived publishing states
  - Admin tool: content management, site management (edit only — site creation not built, FR-019), ~~media library~~ **[done — 2026-03-17]**, audit log **[partially implemented — FR-023]**
  - Preview mode (FR-018) — **not implemented**; not currently scheduled
  - Admin accounts: super-admin provisioning flow, forced password change on first login, ~~password reset~~ **[done — 2026-03-21]** (super-admin resets admin passwords via UI; temp password shown once for out-of-band delivery)
  - **Login protection (spec 16, part A) — done 2026-12-23:** limits on password guessing and per-visitor counting behind the proxy. FR-149.
  - **Admin email notifications (planned — no release date):** temporary passwords delivered by email on account creation (FR-030); self-service forgot-password / reset-password flow with time-limited email links (FR-031). Requires Resend integration and one-time DNS setup (SPF/DKIM). See `docs/architecture/integrations.md`.
  - ~~Analytics dashboard: site visits, link clicks, by location, lifetime + daily views~~ **[done — 2026-03-19]**
  - Per-site QR code / deep links
  - ~~Internationalization (i18n) — multi-language public hub~~ **[done — 2026-04-19]** Romanian default + English; language switcher in footer; UI string translations and content/group field translations; super-admin Translations page; localStorage-based preference persistence; Romanian fallback when translations are absent; zero query overhead for default locale
- **Risks:**
  - Sunday morning traffic spike requires scalable architecture from day one
  - Drag-and-drop ordering across groups needs careful UX design on mobile

## Phase 2 — Near Future
- **Goal:** extend reach and reduce friction for content creation

### Profile-based views — deferred indefinitely / current approach rejected
> 2026-11-10: the deferral applies to standalone profile pages. Audiences come back as stage 3 of Series (below), under the same no-new-destination constraint (ADR-029).
> The detailed Audiences plan is kept for reference and must not be deleted. Implementing it as separate public pages (`/v/{slug}`) is deferred indefinitely, because it adds a new destination users have to discover and disproportionate operational complexity. A better solution is needed: one integrated into the existing single hub, without separate pages and without making users search in a second place for information.

- Church-goer profile types (youth, family, elderly, leaders, etc.) as a second filtering dimension alongside site.
- A profile-based view hides content not relevant to that profile group.
- This is distinct from site filtering — profiles are about who the person is, not which campus they attend.
- Content items will need to support audience/profile scoping in addition to site scoping.

### External API & integration layer
- ~~MCP (Model Context Protocol) server~~ **[done — 2026-05-13]**: AI agent can create and manage card content via chat using `packages/mcp/` (`@betel/mcp`). Stdio transport (authenticates with the admin REST API using email+password JWT) plus a remote `/mcp` endpoint in the API (Bearer `MCP_SECRET`). 8 tools: `list_sites`, `list_groups`, `list_media`, `list_cards`, `create_card`, `update_card`, `publish_card`, `upload_media`. See FR-048, ADR-012, ADR-015 and `docs/architecture/integrations.md`.
- ~~**MCP analytics and short links**~~ **[done — 2026-10-29]:** `get_analytics_overview`, `get_item_stats`, `get_top_items`, `get_short_link_stats`, `create_short_link`, `list_short_links` on both surfaces (14 tools); shared tool contract (ADR-024). FR-080–FR-084.
- **API key layer [pending]:** expose admin functionality via API key authentication. Required for Zapier integration and as the proper long-term auth mechanism for machine clients including the stdio MCP server. API key management must be part of the super-admin tooling. The stdio MCP server currently uses JWT auth (and the remote endpoint a shared `MCP_SECRET`) as a temporary measure until this is built.

### Next feature batch [specified — 2026-10-28]
Nine specs (eight shipped) for parallel implementation; ownership, reserved IDs and delivery order in [`specs/README.md`](specs/README.md).
- **Real PWA** — complete manifest/icons/splash, platform-aware install invite, opt-in push for new events, staged rollout (`off` → `beta` → `all`). [01-pwa.md](specs/01-pwa.md), FR-050–FR-059.
- ~~**RSS event feed**~~ **[done — 2026-10-29]** — RSS feed of current and upcoming events at `/feed.xml` and `/:siteSlug/feed.xml` (`?lang=`, ETag/304), `/llms.txt` for AI agents, `<link rel="alternate">` discovery. FR-060–FR-064, ADR-021, BR-025, BR-026. Follow-ups not scheduled: JSON Feed (`/feed.json`), a `published_at` column for `pubDate`, feed-fetch analytics, a W3C Feed Validator run against production.
- ~~**SEO & crawlability**~~ **[done — 2026-10-28]** — server-rendered metadata, content snapshot and inline data, JSON-LD (`WebSite`/`Organization`/`Church`/`Event`/`ItemList`), per-item pages `/i/:itemId`, `robots.txt`, `sitemap.xml`, structured site addresses, `woff2` fonts. FR-065–FR-074, ADR-022, BR-030. Follow-ups not scheduled: Lighthouse median for FR-073, indexing other languages (`?lang=` + `hreflang`, ADR-014 amendment), a settings table instead of `SEO_*` env vars, Search Console / Google Business Profile steps after deploy.
- ~~**Event start time**~~ **[done — 2026-10-28]** — optional `HH:mm` on single-day events, FR-075–FR-079, ADR-023. Follow-ups not scheduled: end time / duration, times on multi-day events, admin list showing dates and times, calendar (`.ics`) export.
- ~~**MCP analytics & short links**~~ **[done — 2026-10-29]** — `get_analytics_overview`, `get_item_stats`, `get_top_items`, `get_short_link_stats`, `create_short_link`, `list_short_links` on both surfaces; shared tool contract (`packages/shared/src/mcp-tools.ts`) and service layer; `/mcp` hardened (constant-time secret, rate limit). FR-080–FR-084, ADR-024, BR-040, BR-041. Follow-ups not scheduled: migrate the card/media tools to services, MCP `structuredContent`, `delete_short_link` and vanity codes (both deferred to the API key layer), per-item view tracking.
- ~~**Short-link previews**~~ **[done — 2026-10-29]** — short links show the content's image and title in WhatsApp/iMessage/Telegram instead of the destination's preview (crawler User-Agent allowlist, 1200×630 JPEG derivatives under `/uploads/og/`, per-link `preview_mode`, admin share-card preview, MCP `previewMode`). FR-085–FR-089, ADR-025, BR-045, BR-046, migration `0014`. Follow-ups: verify on production platforms (Sharing Debugger, WhatsApp); item pages `/i/:itemId` still use the original upload as `og:image`.
- ~~**Event location**~~ **[done — 2026-10-29]** — optional free-text venue on cards (`data.location`, ≤ 70 characters), translatable, shown under the date with a map pin, MCP `location` field, used by the RSS feed and structured data. FR-090–FR-094, BR-050–BR-053.
- ~~**Section preview on phones**~~ **[done — 2026-11-04]** — long groups collapse into a swipeable deck of 2 preview tiles with "see all" and a floating "show less" on phones; item counts in group headings; admin pins choose the cards in front. Reworked 2026-11-05 after user testing (two-tile swipeable deck instead of a fanned hand of 3, per-group opt-out; 2026-11-06 swipe moves one card between two piles). FR-096–FR-104, FR-115, ADR-026, BR-055–BR-059, migrations `0015`, `0016`. Follow-ups not scheduled: MCP pinning, expand/collapse analytics.
- ~~**Admin sidebar and content dialog**~~ **[done — 2026-11-04]** — grouped, role-aware sidebar (icon rail on desktop, FAB drawer on phones) replacing the top bar; item and group create/edit in accessible modal dialogs with leave-page protection. FR-105–FR-114, ADR-027, BR-060. Follow-ups not scheduled: remove the legacy `/admin/groups` route, replace `UnsavedChangesProvider` with `useBlocker` if the app moves to a data router.

### Shared UI components and design pass [done — 2026-12-23]
Follows the ui-sdk foundation (ADR-035). Order and working rules in [`specs/README.md`](specs/README.md#ui-components-phase-specs-1114).
- ~~**Phase 3:** shared switch and tooltip, then the remaining hand-written popups~~ **[done — 2026-12-23]** — FR-136 (with a lint check against hand-written popups), FR-135.
- ~~**Phase 4:** visual redesign of the public hub, then the admin~~ **[done — 2026-12-23]** — FR-137, FR-138.

### Series (Serii) [stages 1 + 2 done — 2026-12-03]
Site-independent labels for ministries and recurring gatherings (Mom to Mom, Girls Gathering, Young Professionals, Familii, Fiicele Sarei, El-Betel), each with a public home page of its upcoming events and its other current items. FR-116–FR-129, BR-065–BR-069, ADR-029, migration `0017_series.sql`.
- **Stages 1 + 2 (spec 10) — done 2026-12-03:** series entity and admin page, assignment on any content item (up to two series), public page `/serie/:slug` (site-exclusive items included, undated items too), the series under card titles and in a bottom collar on posters and videos (with the site), a new card reading order, server rendering, `EventSeries` JSON-LD, per-series RSS, sitemap, `llms.txt`, MCP.
- **Look and featured content (spec 15) — done 2026-12-23:** covers at their own proportions, optional page colours per light and dark mode, and a "Recomandate" group of items from outside the series. FR-139–FR-144, BR-070–BR-072, ADR-036.
- **Stage 3 (after spec 01 and its first notification phase):** audiences above series (women, youth, families), filtering the hub by series, push subscriptions per series. Must respect the constraint behind the deferred profile-based views: integrated into the hub or reached from content, never a new destination users must discover (ADR-029).

## Phase 3 — Future / Out of Scope for Now

### In-app form builder
- Replace external Google Form links with context-aware forms built and hosted within the app.
- Forms should know which site and profile the user is on to simplify data collection.
- Users should be able to complete forms without leaving the app.
- Current workaround: curated links pointing to Google Forms.

### Recurring events — deferred [noted 2026-12-03]
Raised while specifying series (FR-116–FR-129, ADR-029) and deliberately left out of it. Today every event card is one occurrence with one `startDate` (BR-013–BR-015, BR-035), so editors duplicate weekly or monthly gatherings by hand. When picked up, this becomes its own spec on top of series.

**Intent:** an event (typically one that belongs to a series) can be marked recurring: daily, weekly (chosen weekdays), monthly, or every *n* days / weeks / months. Exceptions must be cheap: cancel one occurrence, change one occurrence, pause for a period, and stop the recurrence to restart it from a future date (possibly with a different rhythm).

**Preferred direction (not decided):**
- A template item holds the rule (a subset of iCal RRULE, so a per-series `.ics` export stays possible). A job materialises the occurrences as ordinary content items over a short horizon (e.g. next 4 occurrences or 60 days). Each occurrence is then a normal item that inherits the existing date rules (BR-013 ordering, BR-014/015 expiry, BR-035 single-day start time), so expiry, RSS, `Event` JSON-LD, analytics and short links work per occurrence without new readers, and each one can carry its own topic (e.g. one Fiicele Sarei evening's subject). The alternative, computing occurrences at read time from one item, would touch every reader of `startDate` and makes per-occurrence content awkward.
- Each occurrence is keyed by (rule, originally scheduled date); moving a meeting keeps its key. The generator never recreates a cancelled date and never overwrites an occurrence edited by hand.
- What the existing readers would *not* handle on their own, and the future spec must decide: hiding all but the next occurrence on the hub (BR-025 keeps hub and feeds in step), marking a cancelled occurrence (JSON-LD today always says `EventScheduled`), and notification suppression (under spec 01, FR-055 / BR-020, every published dated card notifies once).
- Times stay Romanian local time (ADR-023), so DST changes don't shift meetings.
- Exception operations, from one admin screen listing upcoming occurrences:
  - **Cancel** one date. Optionally the card stays visible as "does not take place" instead of disappearing.
  - **Edit** one occurrence (different topic or time). It detaches from the template, and later template changes no longer touch it.
  - **Pause** from date to date (e.g. summer break). Generated, unedited occurrences in the range are cancelled.
  - **Resume from** a date. The current rule ends the day before, and a new rule (same or different rhythm) owns that date and everything after it, so the cutover never produces two meetings on one day.

**Questions to settle before a spec:**
1. **What the hub shows:** only the next occurrence of each recurrence, or every occurrence in the horizon? (Leaning: only the next one in the hub, all of them on the series page, so a weekly gathering doesn't fill a group.)
2. **Does recurrence require a series?** (Leaning: no, but series is its natural home and its page benefits most.)
3. **Per-occurrence topics:** do editors fill in each occurrence's title ahead of time, or do occurrences appear with a generic title (the series name) until they get a topic?
4. **Status of generated occurrences:** published directly, or created as drafts for review? (Leaning: published.)
5. **Monthly semantics:** by weekday position ("second Thursday", "first Saturday"), by day of month ("the 15th"), or both? (Leaning: weekday position is the common church case; offer both if cheap.)
6. **Horizon:** how far ahead to generate (count vs. days), and is it configurable per rule?
7. **Cancelled occurrences in feeds and JSON-LD:** dropped, or kept with `eventStatus: EventCancelled`?
8. **Multi-day and untimed events:** can a multi-day event recur, and how does the end date move with it?
9. **Notifications (spec 01):** should a generated occurrence trigger the "new event" push, or only the first one of a rule? The latter needs an explicit exception to FR-055 / BR-020.

### Push notifications (PWA) — reminders and manual alerts
- **Event reminder:** user opts in to be reminded about a specific dated content item.
- **Manual content alert:** admin-triggered notification for new content added to a site, with admin controls to prevent notification spam for minor changes.
- Automatic new-event alerts are no longer in this phase: they moved to Phase 2 → "Next feature batch" ([01-pwa.md](specs/01-pwa.md), FR-055), which also delivers the push infrastructure these two types will reuse.
