# User Flows

## Core Flows
Member-facing flows come first, followed by admin flows.

### Flow 1 — Member accesses content via QR code or direct link
- Trigger: a church member scans a QR code or opens a direct link
- Steps:
  - the app opens on mobile, pre-filtered to the site encoded in the link
  - the member sees a single scrollable page of content in the admin-defined order
  - groups are displayed with their title and their items visible beneath them
  - the member finds the information they need inline — no tab switching or sub-navigation required
- Success state: the member finds relevant information without additional help
- Failure or edge states:
  - the QR code leads to outdated or incomplete information
  - the member cannot tell which site the content belongs to

### Flow 2 — Switching between site-specific and all-sites views
- Trigger: a member wants to switch between site-specific and all-sites views
- Steps:
  - the site switcher in the top bar names the current view (a site, or all sites) (FR-137)
  - the member opens it and chooses another site or all sites
  - the selected view updates the displayed content accordingly
- Success state: the member sees at a glance which site they are looking at and how to change it
- Failure or edge states:
  - the site list is empty or outdated

### Flow 3 (Admin) — Managing groups on the Content page
- Trigger: an admin wants to create, populate, reorder, or delete a group
- Steps:
  - The admin opens the Content page in the admin tool; each row shows the name and, under it, the state, "Expirat" when past, and the sites; group headers summarise their items (FR-138)
  - Groups are displayed as labeled container sections; ungrouped items appear in a "Fără grup" (ungrouped) section at the bottom
  - To create a group: admin clicks "+ Grup nou"; the "Grup nou" dialog opens, the admin enters a title and optionally ticks site-scope checkboxes (none = all sites) and may untick "Pachet de carduri pe telefon" so the group stays a plain list on phones (FR-115); after "Creează" the dialog closes and the new, empty group is highlighted
  - To assign an item to a group while editing: admin opens the item in the content dialog and selects the target group from the group dropdown
  - To move an item between groups via drag and drop: admin drags the item from its current container and drops it onto the target container; the order and group assignment are persisted in a single interaction
  - To edit a group: admin clicks the group title directly (shortcut) or uses the "Editează" option in the group context menu; both open the "Editează grupul" dialog
  - To edit a content item: admin clicks the item name directly (shortcut) or uses the "Editează" option in the item context menu; both open the content dialog (Editează element)
  - To delete a group: admin clicks "Șterge grup" on the group header; all child items are soft-deleted (state → `deleted`, groupId cleared) and the group is hard-deleted. Items are recoverable from `/admin/archive`.
  - To collapse a group: admin clicks the chevron button (▶/▼) on the group header; the item list is hidden and the group cannot receive drops until re-expanded; the drag handle remains active so the collapsed group can still be reordered
  - To collapse or expand all groups at once: admin clicks "▲ Restrânge toate" / "▼ Extinde toate" in the page header (only visible when at least one group exists)
  - To sort a group chronologically: admin clicks the "Sortează cronologic" button (ArrowUpDown icon) on the group header; all items in the group are immediately reordered by start date ascending (undated items move to the end); the order is persisted via the reorder API; if all items are undated the action is a silent no-op
  - When adding a new content item inside a group (via "Adaugă conținut în grup", which opens the content dialog with the group preselected): after the item is saved, the group is automatically re-sorted chronologically — the new item is inserted in start-date order among existing items; if the new item has no start date it is appended last
- Success state: groups are created, populated, reordered, and collapsed without leaving the Content page; no separate Groups page navigation required
- Failure or edge states:
  - A group is deleted while it still has items (handled: items are soft-deleted and moved to `/admin/archive`; recoverable via restore)
  - A drag operation is cancelled mid-way (handled: item returns to its original position)
  - Moving a pinned item to another group or out of its group clears the pin (BR-057)

### Flow 4 (Super-Admin) — Resetting an admin user's password

- Trigger: a super-admin needs to restore access for an admin whose password is unknown or compromised
- Steps:
  - The super-admin opens the Users page in the admin tool
  - Each `admin`-role user row displays a "Resetează parola" button (super-admin accounts have no such button)
  - The super-admin clicks the button. With email on, a dialog offers "Trimite link de resetare" (the admin continues with Flow 25; the old password works until they choose a new one) or "Generează parolă temporară"; with email off, a `window.confirm` prompt asks for confirmation of the second
  - For a temporary password, the API generates a temporary password, sets `must_change_password = true`, and returns the plaintext once
  - The admin UI displays the temporary password in a panel (same pattern as new user creation)
  - The super-admin copies the temporary password and communicates it to the affected admin via an out-of-band channel (e.g. direct message)
  - The reset ends the affected admin's existing sessions (they are asked to sign in again once their 15-minute access token expires)
  - On the affected admin's next login they are immediately prompted to set a new permanent password
- Success state: the affected admin regains access with a new password they chose themselves; the temporary credential is no longer valid after the forced change
- Failure or edge states:
  - Target user not found — API returns 404
  - Target user is a super-admin — API returns 400; button is not shown in the UI for super-admin rows
  - The super-admin closes the panel before copying the password — the temporary password cannot be retrieved again; the flow must be repeated

### Flow 5 (Admin) — Reviewing and acting on soft-deleted content items

- Trigger: an admin wants to review deleted content items, restore one, or permanently remove it
- Steps:
  - The admin navigates to `/admin/archive`
  - The Archive page lists all content items with state `deleted`
  - For each item, the admin can choose:
    - "Restaurează" — restores the item to `draft` state; its `groupId` is cleared (the original group may have been deleted); the item reappears in the admin Content page as an ungrouped draft
    - "Șterge definitiv" — permanently hard-deletes the item from the database with no further recovery possible
  - Items arrive in the archive either from a direct "Șterge" action on an individual content item, or as a cascade when their containing group was deleted
- Success state: the admin has either recovered valuable content or confirmed it should be permanently removed
- Failure or edge states:
  - Admin restores an item whose group no longer exists (handled: groupId is cleared; item appears in ungrouped section)
  - Admin permanently deletes an item that was referenced by analytics events (handled: `item_id` on analytics events is a soft reference with no FK constraint — events are preserved)

### Flow 6 (Admin) — Duplicating a content item

- Trigger: an admin wants to create a new item that is similar to an existing one (e.g. recurring event, same-format announcement)
- Steps:
  - The admin opens the Content page
  - The admin opens the context menu (⋮) on the item they want to duplicate
  - The admin clicks "Duplică"
  - A new `draft` item is created immediately with the same type, fields, site scope, group assignment, and expiry as the original — except media attachments (`thumbnail` for cards, `imageUrl` for posters) are not copied
  - A toast notification confirms "Element duplicat"
  - The duplicate appears in the content list (at the bottom of the global order, within the same group if applicable)
  - The admin opens the duplicate to fill in the missing image (if applicable) and make any other adjustments before publishing
- Success state: the duplicate is created in draft state, is editable, and does not appear on the public hub until the admin publishes it
- Failure or edge states:
  - Original item not found (deleted between page load and click) — API returns 404; the admin sees an error toast, which stays until closed (success toasts disappear after 3 s)
  - The duplicate inherits `expiresAt` from the original — if the original was near expiry, the duplicate may also be near expiry; the admin should review the dates after duplication

### Flow 7 (Admin) — Analyzing a specific historical date range in the analytics dashboard

- Trigger: an admin wants to investigate activity starting from a specific past date (e.g. the day a campaign started or an event was announced) rather than using a rolling preset window
- Steps:
  - The admin opens `/admin/analytics`
  - The admin locates the "De la" date picker in the page header controls area (to the right of the Zi / Săptămână / Lună preset buttons)
  - The admin selects a start date; the picker prevents selecting a future date
  - The preset buttons become inactive (none highlighted); the charts reload showing daily data from the selected date to today as the current period
  - The previous-period comparison line automatically uses the same number of days immediately before the selected start date
  - To clear the custom range: the admin clicks the "×" button next to the date input; the dashboard reverts to the previously active preset (or defaults to week)
  - Alternatively, clicking any preset button (Zi / Săptămână / Lună) also clears the custom date and activates that preset
- Success state: the admin sees daily trend data anchored to their chosen start date, with an automatic same-duration comparison window for context
- Failure or edge states:
  - Admin selects a very distant start date — large windows fetch more data but the chart renders the same dual-line format; no practical limit is enforced beyond what the database holds
  - Admin selects today as the start date — current period is a single day, previous period is the single day before it

### Flow 8 (Super-Admin) — Running a SQL query in the SQL console

- Trigger: a super-admin needs to inspect or correct data that no admin page exposes
- Steps:
  - The super-admin opens `/admin/sql` ("SQL" sidebar link)
  - The super-admin types one statement; the "Doar citire" (read-only) checkbox is ticked by default and is cleared only when the statement must write
  - The super-admin clicks run; a warning modal opens
  - The super-admin presses the confirm button twice within 5 seconds; after 5 seconds the first press expires and must be repeated. Escape or Cancel closes the modal without running anything
  - The result appears as a table of at most 500 rows, with a "500+" notice when it was truncated
- Success state: the query ran in its own transaction and an `sql_query` entry exists in the audit log (`/admin/logs`)
- Failure or edge states:
  - Validation or filter rejection (`invalid`, `blocked`) — HTTP 400 with the reason; nothing reaches the database; a blocked query is logged as `sql_query_blocked`
  - PostgreSQL error (`database`) — message with line, column and hint where available
  - A write in read-only mode (`read_only`) — rejected; clear the checkbox to allow it
  - Query longer than 10 seconds (`timeout`) — cancelled
  - The console role is not installed (`unavailable`, HTTP 503) — a superuser must run migration `0012_sql_console_role.sql`
  - The audit entry cannot be written — HTTP 500 and the query is not run

### Flow 9 (Admin) — Setting the start time of a single-day event

- Trigger: an admin publishes a card for an event that happens at a specific hour on one day
- Steps:
  - The admin opens the content form and sets "Dată"
  - "Până la" and "Ora de început (opțional)" appear
  - The admin enters the hour (24-hour, Romania time) and saves
  - The public card shows the date followed by the time in the visitor's language ("14 noiembrie · 18:00")
- Success state: the time is stored on the item, shared across languages, and used for chronological ordering inside groups
- Failure or edge states:
  - The admin later sets "Până la" to a different day — the time input disappears, the time is cleared on save and a hint explains that times apply to single-day events only
  - The admin clears "Dată" — end date and time are cleared together
  - The event's hour passes — the card stays visible until the end of the day in Romania (BR-015)

### Flow 10 — Crawler or AI agent reads the hub
- Trigger: a search engine, link unfurler or AI crawler fetches a public URL
- Steps:
  - `GET /robots.txt` allows public paths and points to `/sitemap.xml`
  - `GET /sitemap.xml` lists the home page, every site page and every visible item page
  - `GET /`, `/:siteSlug`, `/i/:itemId` return HTML with title, description, canonical, Open Graph and JSON-LD (`WebSite`, `Organization`, `Church`, `Event`, `ItemList`) plus a readable HTML snapshot of the feed — no JavaScript needed
  - admin, API, short-link and MCP paths are excluded (`robots.txt`, `X-Robots-Tag`)
- Success state: the page is indexed with the correct title/description; dated events with a single site are eligible for event rich results
- Failure or edge states: unknown slug/item → 404 with `noindex`; expired or unpublished item page → 404 with `noindex` (deleted → 410); the snapshot and the SPA drift (guarded by the parity test)

### Flow 11 — Visitor opens an item page
- Trigger: a visitor follows a link to `/i/:itemId` (search result, feed reader, shared link)
- Steps:
  - The page shows the item in its site context (the item's exclusive site, or its single site) with the site's name and address in the footer
  - An item of a series names it under its title (or in the collar of a poster or video); the name opens the series page (Flow 22)
  - "Înapoi la toate informațiile" goes to that site's hub (or `/` when the item belongs to all sites)
- Success state: the visitor sees the item and can continue to the full hub
- Failure or edge states: the item has expired, was unpublished or deleted → "Această informație nu mai este disponibilă." with a link back to `/`


### Flow 12 — AI agent builds an event digest
- Trigger: an agent with a web-fetch tool is asked what is happening at Biserica Betel in the coming days
- Steps:
  - The agent fetches `/llms.txt` (or reads `<link rel="alternate" type="application/rss+xml">` on a hub page, or the comment in `robots.txt`) and learns the feed URLs: `/feed.xml` for all sites and `/<siteSlug>/feed.xml` per site
  - It fetches a feed, optionally with `?lang=<code>`
  - It reads the items in document order (chronological), using `ev:startdate` / `betel:startDate` / `betel:startTime` for dates, `ev:location` for the place, `<link>` (the item page `/i/<id>`) to send a person to the item and `betel:actionLink` for the registration or detail page
  - A later fetch with `If-None-Match` gets `304` while nothing changed
- Success state: a correct digest with dates, places and links, without knowing `GET /api/content`
- Failure or edge states: unknown site slug → 404; unknown or disabled language → 400; a missing translation → Romanian text (ADR-014); site-exclusive events appear only in their site's feed (BR-006), which `/llms.txt` lists, and also in the feed of each published series they belong to (`/serie/<slug>/feed.xml`, also listed in `/llms.txt`; each item names its series in `betel:series`)

### Flow 13 — Member subscribes in a feed reader
- Trigger: a member pastes `https://<host>/<siteSlug>` (or `/`) into a feed reader
- Steps:
  - The reader auto-discovers `/<siteSlug>/feed.xml` (or `/feed.xml`) from the page head
  - It lists the current and upcoming events; opening an entry goes to the item page `/i/<id>` (Flow 11)
  - The reader polls at its own cadence; unchanged feeds answer `304`
- Success state: new events show up in the reader within about five minutes of publishing
- Failure or edge states: the event expired between the poll and the click → the item page's not-found state (404, `noindex`); a reader that sorts by `pubDate` shows newest-created first instead of chronological order

### Flow 14 (AI agent) — Reporting on an event's performance through MCP
- Trigger: an editor asks the agent (Claude Desktop, Cursor, Claude iOS) how an announcement performed
- Steps: the agent finds the item id (`list_cards` / `get_top_items`), calls `get_item_stats` for the wanted range, optionally `get_short_link_stats` per channel, and summarises totals, trend vs the previous period and the best channel
- Success state: numbers match the admin dashboard's totals for the same days in the same time zone (`tz`, default Europe/Bucharest)
- Edge states: unknown or deleted item → tool error; no events in the previous period → `previous.*ChangePct = null` for that metric; no events in range → zeros

### Flow 15 (AI agent) — Creating a short link through MCP
- Trigger: an editor asks for a trackable link for a channel (WhatsApp group, flyer QR)
- Steps: `create_short_link(itemId, label, siteSlug?, previewMode?)`; the agent returns the `url`; the link appears in the content editor's "Link-uri scurte" tab and in `/admin/logs` as `short-link.create`
- Edge states: item without a link → `warning`, the link redirects to `/` until a link is set; unknown site → error


### Flow 16 (Admin) — Stating where an event takes place
- Trigger: an admin publishes a card for an event held at a specific place (a hall, a park, another building)
- Steps:
  - The admin opens the content form, sets the title and the start date
  - Below the dates, the admin types the place into "Loc de desfășurare (opțional)"; a counter shows the length out of 70
  - The admin saves; the public card shows a map-pin row with the place directly above the date
  - Optionally, the admin switches the language dropdown and types the translated place name (the AI translation job fills it otherwise)
- Success state: the location is stored on the card, translated per language and used by the RSS feed and structured data as the human-readable place
- Failure or edge states:
  - The text passes 50 characters: the counter turns to the accent colour and a hint warns it will wrap on phones; typing stops at 70
  - The admin types only spaces: the location is removed from the card and no row is shown
  - The card has no date: the row is still shown, on its own

### Flow 17 (Admin) — Controlling what a short link looks like when shared
- Trigger: an admin is about to share a short link in WhatsApp, Telegram, Messenger or similar
- Steps:
  - The admin opens the content item's "Link-uri scurte" tab and presses "Previzualizare" on the link's row
  - The panel shows the share card (image, title, description) in the chosen language; the language dropdown switches between the enabled languages
  - The admin picks "Conținutul (imagine și titlu)" (default) or "Pagina destinație" (the app previews the destination page instead; the link then behaves as before)
  - Optionally, the admin opens the preview page (`/s/<code>?preview=1`) or Meta's Sharing Debugger to refresh a card the platform has cached
- Success state: the choice is stored on the link and audit-logged (`short-link.update`)
- Failure or edge states: the item has no title and no image, or is a Richtext or Video item → the panel states why the destination's preview will be used; platforms cache previews, so an edited title or image needs a refresh in the platform's own tool

### Flow 18 — Sharing a short link in a messaging app
- Trigger: someone pastes `https://<host>/s/<code>` into a chat
- Steps:
  - The app's link-preview crawler fetches `/s/<code>` and receives a small HTML page with the content's title, description and the content's own image (or the logo on the site's colour) (in the language of the request, Romanian by default)
  - The chat renders the card; tapping it opens `/s/<code>` in a browser, which redirects to the destination as usual
- Success state: the card shows the poster and title the admin wrote, not the destination's generic preview; the crawler fetch is not counted as a click
- Failure or edge states: a crawler not on the allowlist, a link set to "Pagina destinație" or an item with nothing to show → the destination's own preview, exactly as before

### Flow 19 (Admin) — Creating a content item in the dialog
- Trigger: an admin wants to add a card, poster, text or video
- Steps:
  - On Conținut the admin clicks "+ Adaugă" (or "Adaugă conținut în grup" on a group header); the "Element nou" dialog opens over the page (full screen on a phone) and the page behind cannot be used
  - The admin fills the form and clicks "Creează"
  - The dialog closes, the toast says "Element creat", and the new item is scrolled into view, highlighted and focused (its group expanded and re-sorted chronologically when created from the group header)
- Success state: the item exists and the admin can see where it landed
- Failure or edge states:
  - Validation or server error: the dialog stays open with the message, nothing typed is lost
  - The admin presses Esc, clicks outside, "Anulează", Back or Forward after typing: "Renunți la modificări?" asks before anything is discarded; "Continuă editarea" returns to the form unchanged, "Renunță" discards and completes the navigation
  - The admin closes or reloads the tab with unsaved input: the browser's own leave-page dialog appears (generic browser wording); staying keeps the form as it was
  - The same rules apply to the "Grup nou" and "Editează grupul" dialogs

### Flow 20 — Browsing a long group on a phone
- Trigger: a visitor on a phone (screen narrower than 640 px) opens a site page whose group holds four or more visible items
- Steps:
  - The group shows a deck of two small preview tiles: the top tile on the left, tilted slightly left, and the next one beside it, tilted right and peeking out; the real following cards peek out under each pile, up to two per side and only as many as remain. Each tile shows the image (or, when the card has none, a large date on a soft gradient in its location's colours), then the title, the series name (when the card has one, as plain text), then the place and the date on one line each (long text cut with an ellipsis). A card with neither image nor date shows its title, then its description cut off with an ellipsis. The heading reads "Evenimente · 9" with a small "1 / 9" at its end, and "Vezi toate · 9" sits below the deck
  - Swiping left moves only the back tile, in an arc onto the left pile where it becomes the top tile; the card already waiting under it on the right is simply revealed. The piles rearrange as soon as the tile is picked up, so dropping it on the left only lands it; dropping it short sends it back with the swipe-right tuck. Quick swipes in a row all count, and a long or fast swipe left moves two cards at once. Swiping right takes the top tile back onto the right pile (one step back): it slides a little past that pile, then tucks in under the top tile's edge like a sheet slid into a folder; at the start it only gives a little and springs back. The counter follows and stays between 1 and the total. The deck does not wrap: after the last card is the top tile on the left the right side is empty and a further left drag gives a little and springs back. A short drag, or a vertical one (which scrolls the page), leaves the deck as it was
  - Tapping the link on the top tile opens it, as in the full list; tapping the top tile elsewhere, or the tile behind it, opens the whole group, scrolling to and focusing that item
  - Tapping "Vezi toate · 9" deals the tiles into the normal one-column list and moves focus to the group's first item. Either way the page shows "Arată mai puțin" floating at the bottom of the screen while the group is on screen
  - After scrolling past the group, tapping "Arată mai puțin" gathers the cards back into the deck tiles; if the heading had scrolled off the top the page scrolls back to it, and focus returns to "Vezi toate · 9"
- Success state: a long group takes about one tile of height until the visitor asks for more
- Failure or edge states: a group with three items or fewer, or one whose admin unticked "Pachet de carduri pe telefon" (FR-115), shows its items directly as a list, with no deck, counter or button; tablets and desktops keep the full grid; crossing 640 px keeps an expanded group expanded; a site switch, navigation or reload returns groups to the deck, first card on top; reduced-motion visitors get swipes and the expand switch without animation; keyboard and screen-reader users expand with the button only (they do not swipe)

### Flow 21 (Admin) — Pinning an item to the front of a group's phone preview
- Trigger: an admin wants a specific item to lead a long group's deck on phones without changing the group's order
- Steps:
  - On the Content page, each item row inside a group has an icon-only pin toggle (outline pin; filled once pinned)
  - The admin pins "Tabăra de iarnă" (ninth in the chronological group order): on phones it leads the deck; in the expanded list it stays ninth
  - Pinning four items: all four lead the deck in group order, then the unpinned items follow
- Success state: the pin is saved on the item (`pinnedInGroup`, audit-logged in `content.update`) and the row updates immediately
- Failure or edge states: moving a pinned item to another group, taking it out of the group or deleting the group clears the pin (BR-057); duplicating a pinned item does not copy the pin (BR-058)

### Flow 22 — Visitor opens a series page from a card
- Trigger: a visitor sees a series name on an item (under a card's title, in the collar of a poster or video) or opens a shared link such as `/serie/girls-gathering`
- Steps:
  - On the hub, a card reads "O seară de închinare" with "Girls Gathering" right under the title; a poster or video has a narrow band attached to the bottom of the media with the series name on the left and, in the all-sites view, the site name on the right
  - Tapping the series name opens `/serie/girls-gathering`; tapping anywhere else on the card still opens the card's own link
  - The page has no hero: a slim back link, then the cover image, the name, the description and an optional button (e.g. "Intră în grupul de WhatsApp"), then "Urmează" with the upcoming events in chronological order, then "Recomandate" with items the editor picked from outside the series (e.g. a church-wide conference), then "Mai multe din serie" with the other items (posters, texts, videos) in hub order, and the church brand as a sign-off above the footer; a series with its own colours shows them on the page in the visitor's light or dark mode, while the cards look as on the hub; each item names its site in the site's accent colour when exactly one site applies, including site-exclusive items
  - "Înapoi la pagina principală" returns to the hub in the visitor's remembered site view
  - A link shared on WhatsApp previews the series' cover, name and description
- Success state: the visitor sees everything current in the ministry without knowing which site hosts each event
- Failure or edge states: a series with nothing published shows the description and "Nu este nimic publicat momentan în această serie."; a section with no items is omitted; an unknown or unpublished slug shows "Seria nu a fost găsită." (404, not indexed); ended events are gone, as on the hub; in a collapsed phone deck the series name is plain text until the group is expanded

### Flow 23 (Admin) — Creating and publishing a series and assigning items
- Trigger: an admin wants to group the events of a ministry under one public page
- Steps:
  - Sidebar → Conținut → "Serii" lists each series with its state, number of visible items and upcoming events
  - "Serie nouă" opens a dialog: Nume, Link (`<host>/serie/<slug>`, prefilled from the name; "Editează" reveals the slug input), Descriere (visual Markdown editor with a "Markdown" toggle, FR-130), Imagine copertă, optional Link and Text buton; saving creates a draft
  - In the content form of a card, text, poster or video, the "Serii" field adds up to two series as chips; the item then appears on each published series' page, whatever its site
  - "Publică" makes the page public; from then on the slug cannot be edited (an info icon replaces "Editează": "Link-ul seriei nu mai poate fi modificat după prima publicare.")
  - The language switcher in the dialog edits the translated name, description and button text; AI translation fills them in the background when configured
  - Optionally, "Culori proprii": pick a background and a text colour under "Mod luminos"; the "Mod întunecat" pair is proposed and can be changed. A failing colour shows the reason and "Folosește cea mai apropiată culoare"; turning the switch off returns the page to the default look
  - Optionally, under "Recomandate": search by title and press "Adaugă" to feature items from outside the series; an event leaves the page by itself once it has ended, an item without a date stays until removed
- Success state: the series page lists the assigned and featured items, and the assigned items name the series
- Failure or edge states: a draft series is marked "ciornă" in the picker and shows nowhere publicly; a third series cannot be chosen; the slug is taken or malformed → the slug input opens with the message; "Șterge" asks "Seria va fi ștearsă. Cele N elemente asociate rămân neschimbate." and removes only the series and its assignments (BR-069)

### Flow 24 (Super-Admin) — Inviting an admin
- Trigger: a new person needs access, and email is on (`/admin/email`)
- Steps:
  - On "Utilizatori", "+ Adaugă": enter the email and role, press "Trimite invitația"; the new row shows "invitație trimisă"
  - The person opens the link from the email, sees their address, chooses a password and signs in
- Success state: the badge is gone, and nobody else has seen the password
- Failure or edge states: sending fails → the account stays and the reason is shown; "Retrimite invitația" sends a fresh link and "Generează parolă temporară" works without email. The link expires after 7 days. The address already has an account → "Există deja un utilizator cu această adresă."

### Flow 25 (Admin) — Forgotten password
- Trigger: an admin or super-admin cannot sign in, and email is on
- Steps:
  - On the login page, "Ai uitat parola?", then enter the email; the answer is the same whether or not the account exists
  - Open the link from the email within an hour, choose a new password and sign in with it
- Success state: the new password works, and every device that was signed in is signed out (within 15 minutes)
- Failure or edge states: the link is used, expired, or the page was reloaded → the page says so before anything is typed and offers a new one. Someone else is signed in in this browser → the link still works, and they are signed out. Email is off → the link is not shown; an admin asks a super-admin for a temporary password (Flow 4)

### Flow 26 (Super-Admin) — Adding a site's header photo
- Trigger: a site's page should show a photo of that location
- Steps:
  - On the Locations page (`/admin/locations`), in the site's "Fotografie antet" row, click "Adaugă fotografie" and choose a file
  - In the dialog, drag and zoom the photo inside the 2:1 frame; the two guides mark what a phone shows
  - Click "Salvează"
- Success state: a toast confirms, the card shows the photo and the site's page has it behind the hero
- Failure or edge states: the file cannot be read → an error and nothing changes; the crop is narrower than 1200 px → a warning, saving is still possible; saving fails → the dialog stays open with an error. Later, "Înlocuiește" repeats the flow and "Elimină" removes the photo after a confirmation (BR-016)

### Flow 27 — Visitor sees a one-time announcement
- Trigger: a visitor opens the hub or a site page, or returns to it, while an announcement is due (FR-153)
- Steps:
  - The page appears as usual; just under a second later the announcement covers the screen
  - They close it with its button or Esc
- Success state: the page is as they left it, and the announcement does not return on this device
- Failure or edge states: opened through a link to an item or a series → nothing shows until they visit the hub. Storage is blocked, or the code fails to load → nothing shows. To test on any date: `/?announce=new-year-2027`
