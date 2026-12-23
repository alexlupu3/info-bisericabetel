# Domain Glossary

Define business and ministry terms exactly once and reuse them consistently.

| Term | Definition | Notes |
| --- | --- | --- |
| Biserica Baptista Betel - Cluj-Napoca | The church organization this application serves | Referred to as the church when context is clear |
| Church information hub | The application being built to centralize useful information for members | Primary product description |
| Multi-site church | A single church organization operating across multiple sites | Requires content filtering and cross-site visibility |
| Site | One local campus or location within the wider church organization | Users may prefer content scoped to their site |
| All-sites view | A view that shows content from all church sites | Must remain available even when filtering exists |
| Bookmarked links | Curated links that the church wants members to access quickly | May point to internal or external resources |
| Poster | A content type composed of an image and an optional admin-only `name` label; rendered as a visual image tile on the public hub | The `name` field is stored in `data.name` (JSONB), admin-only, never displayed publicly |
| Media library | The admin UI and underlying `media` table that tracks all uploaded images, shows which content items use each image, and allows deletion of unused images | Accessible via the `/admin/media` route; see ADR-003 |
| Orphan (media) | An image file present on disk that has no corresponding row in the `media` table | Can occur only if the DB insert fails after a successful file write during upload |
| Locale | A BCP-47 language code (e.g. `ro`, `en`) identifying the language used for public hub display | Romanian (`ro`) is the default; additional locales are managed by super-admins |
| Default locale | The canonical language (Romanian, `ro`) in which all content is originally authored | Always available; used as fallback when a translation is missing for any other locale |
| Translation key | A dot-notation string (e.g. `nav.viewAll`) identifying a UI string that can be translated | Managed in the admin Translations page; source values are defined in code |
| LanguageSwitcher | The UI toggle in the public hub footer that allows users to switch the display language | Preference is persisted in localStorage under the key `betel-lang` |
| Translation status badge | An indicator shown on admin content list items when translations are missing or incomplete for one or more enabled non-default languages | Visible in the admin content list; not shown on the public hub |
| Short link | A short URL in the form `/s/<code>` that redirects to a content item's destination URL and logs the click server-side | Created by admins; each short link has a label identifying the distribution channel (e.g. "WhatsApp Manastur") |
| Link preview | The card (image, title, description) a messaging app or social network renders for a shared URL, built from the page's Open Graph tags | Served for short links by FR-085 |
| Preview mode | Per-short-link setting: `content` (preview built from the content item) or `destination` (crawler is redirected and previews the destination) | Default `content`; FR-088 |
| Distribution channel | An admin-assigned label on a short link identifying how or where the link was shared (e.g. "QR cod intrare", "WhatsApp Manastur") | Used to distinguish traffic sources for the same content item in analytics |
| Serie (Series) | A named ministry or recurring gathering (e.g. Mom to Mom) that content items are labelled with; it has a public page `/serie/:slug` listing its upcoming events and its other current items. Not a Group (layout on the hub) and not a Site (location) | FR-116 – FR-129 |
| Featured item ("Recomandat") | A content item shown on a series page without belonging to the series, listed under "Recomandate". Not a member: see BR-072 | BR-071, FR-143 – FR-144 |
