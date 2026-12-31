# Open Questions

Purpose: track unresolved questions that block product or technical decisions, plus known leftovers awaiting cleanup. Resolved questions are removed once their answer is recorded in `docs/` (the resolution notes below point to where).

## Questions
- Question: If a future content type stores images under a JSONB field name other than `imageUrl` or `thumbnail`, the media usage detection query in `GET /api/admin/media` and `DELETE /api/admin/media/:id` must be updated. Is there a plan to centralize this or enforce a naming convention?
  Owner: repository owner
  Status: OPEN
  Context: Current usage detection scans `data->>'imageUrl'` (Poster) and `data->>'thumbnail'` (Card). Any new image-bearing content type that deviates from these names will appear as "not in use" even when actively referenced, making it deletable and causing broken images. See ADR-003.

- Question: Group site scoping (BR-005) is documented but not enforced by `GET /api/content` (FR-008). Build the server-side filter, or drop group `sites` from the admin and the domain model?
  Owner: repository owner
  Status: OPEN
  Context: group `sites` are stored and editable in the admin (FR-026) and shown as a hint on the group header, so admins may believe the scope is applied. See `docs/domain/content-model.md` → "Compound Site Scope".

- Question: Which of the known security gaps should be fixed before more admins are onboarded?
  Owner: repository owner
  Status: OPEN
  Context: `mustChangePassword` enforced only in the SPA (FR-021); audit coverage gaps against FR-023 (group create/update/reorder, content reordering, admin user delete, site edits, admin-UI media upload/delete). Details and mitigations: `docs/architecture/security.md` → "Known risks".

## Known Issues
- None currently.

## Known Leftovers
- Site switcher, Content page menus (FR-133, ADR-035), series list and paragraph-style menu (FR-135) are not yet checked with VoiceOver, on a real phone, or in Safari and Firefox. Status: TO DO.
- The switch and tooltips, the public design and the admin list and forms (FR-136 – FR-138) are not yet checked on a real phone, in Safari or with VoiceOver; drag and drop on the new rows is not yet checked by hand. Status: TO DO.
- Mobile LCP is 3.4–3.6 s against the 2.5 s budget (FR-073) after compression. Not yet tried: loading less JavaScript before the first paint, and `registerSW.js` no longer blocking rendering. Status: TO DO.
- The collapsed sidebar rail still uses the hand-made `RailTooltip`, not `src/ui/Tooltip` (ADR-035). Status: TO DO.
- Series look and featured content (FR-139 – FR-144) is not yet checked on a real iPhone in Safari (scrolling past the edge, a tall cover), with VoiceOver or in Windows forced colours. Status: TO DO.
- Before releasing FR-139: look at every current series cover on staging, since images chosen for the old 16:9 crop now show in full. Status: TO DO.
- Account emails (FR-145 – FR-148): not yet checked in Outlook and Apple Mail, for landing in spam, or on a real iPhone; Brevo's answer for a used-up quota is taken from its documentation. After the first deploy, check that the request log's `remoteAddress` shows visitor addresses (FR-149). Status: TO DO.
- Site header photo (FR-150 – FR-152): not yet checked on a real iPhone in Safari, not measured with Lighthouse (FR-073, before and after) and not tried with real church photos (try at least a bright, a dark and a busy one on staging before adding any on live; check the greyscale strength and that the 1440 px file stays around 200 kB or less). Status: TO DO.
- New Year 2027 greeting (FR-154): enter its en, de and hu texts (`announce.newYear2027.*`) on the Translations page after the deploy, with the German and Hungarian checked by a native speaker; not yet tried on a real iPhone or Android phone, with VoiceOver, or in the installed app offline. Status: TO DO.
- **Remove the New Year 2027 greeting after 10 January 2027** (keep the FR-153 mechanism): delete `packages/app/src/public/announcements/new-year-2027/` and its entry in `registry.ts` (an empty list is valid); its keys in `keys.ts` and `i18n-defaults.ts`; `canvas-confetti` and `@types/canvas-confetti` (`pnpm --filter @betel/app remove …`); its id in `cypress/support/e2e.ts`; `cypress/e2e/announcements.cy.ts`, or point it at the next announcement; FR-154; optionally its `ui_translations` rows. Status: TO DO.
- Orphaned `/admin/groups` route: `packages/app/src/admin/AdminApp.tsx` still registers `groups` → `GroupsPage` (`packages/app/src/admin/pages/GroupsPage.tsx`), although group management moved to the Content page (ADR-002) and the route is not linked from the navigation. Decision: remove the route and `GroupsPage`. Status: TO DO (not an open question any more).
- Short-link previews (FR-085–FR-089) are implemented but not yet checked on the real platforms (Meta Sharing Debugger, WhatsApp, Telegram). Status: TO DO.
- Archived-item filter (FR-016) and site creation (FR-019) are specified but not implemented; see `docs/product/requirements.md`.

## Resolved (answers recorded in docs)
- Remote `/mcp` parity with the REST path — shared contract + service layer, ADR-024 (spec 05, 2026-10-29): one tool contract in `packages/shared/src/mcp-tools.ts`, analytics and short-link logic in services shared with REST, `/mcp` secret compared in constant time and rate-limited. Card/media rules remain re-implemented until migrated to services.
- Permanent delete erasing an item's analytics events and audit history — intended behaviour, confirmed by the repository owner 2026-10-17 (see `docs/architecture/security.md` → Audit requirements, `docs/domain/content-model.md`).
- MCP thumbnail URLs, `/mcp` upload body limit, BR-013 tie order on create and the remote `create_card` group re-sort — fixed 2026-10-17 (see ADR-015 → Update History, BR-013).
- Exact church sites — dynamic, admin-managed, seeded by migration (see `docs/domain/entities.md` → Site).
- QR codes / direct links — per-site deep links `/<siteSlug>` with an all-sites switch (FR-003, FR-004).
- Content ownership — multiple admins plus a super-admin; content changes audit-logged, with known gaps listed in FR-023 (Roles in `docs/product/requirements.md`, FR-023).
- Group site scope at creation and post-creation (C-1), sites fetched from `GET /api/sites` (C-2), group scope precedence (C-3 → BR-005), group header site hint (C-4) — see FR-026 and `docs/domain/content-model.md`.
