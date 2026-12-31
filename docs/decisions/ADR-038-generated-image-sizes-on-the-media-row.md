# ADR-038: Generated image sizes live on the media row

- **Status:** Accepted
- **Date:** 2026-12-31
- **Related:** ADR-003 (media library), ADR-022 (server snapshot), ADR-027 (admin dialogs)
- **Implements:** FR-150, FR-151, FR-152 ([requirements](../product/requirements.md)), BR-016, migration `0021_site_header_photo.sql`

## Context
A site can have a photo behind the top of its page. One upload has to serve phones, tablets and wide screens, so several sizes are needed, which the project did not have. The sizes are an internal detail: the media library should show one entry, and they are created and deleted together.

## Options Considered
- **One `media` row per size, with a parent column.** Every query on `media`, including the MCP `list_media` tool, would have to filter out the children.
- **A list of sizes on the photo's own row (chosen).**
- **Cropping on the server from the original.** It keeps the original, so a crop could be changed later, but needs large uploads (higher server and proxy limits), which are slow from a phone.
- **Cropping in the browser (chosen).**
- **Our own cropper.** It would mean owning pinch and edge handling for a rarely used screen.
- **Upload, then a separate site update.** A failed second request would leave an unlinked photo.

## Decision
1. `media.variants` (JSONB, null for ordinary uploads) is an ascending list of `{ filename, width, height, size }`, including the largest file, which is also the row's own `url` and `filename`. Files are `<uuid>.webp` and `<uuid>-w<width>.webp`; names never change.
2. `sites.header_image_id` is a real foreign key with `ON DELETE SET NULL`. ADR-003 avoided one because item data is JSONB, which does not apply here. The API refuses to delete a used image; `SET NULL` only covers direct SQL.
3. The browser crops to 2:1 (`react-easy-crop`, in the lazy admin chunk) and uploads a JPEG under the usual 5 MB limit. The server does not trust the crop: it turns the image by EXIF, crops to 2:1 from the centre if needed and writes WebP without metadata.
4. One route, `PUT /api/admin/sites/:slug/header-image`, generates the sizes, inserts the row and links it. The replaced or removed photo is deleted afterwards, unless something else uses it, so a failure never leaves a site without its photo.
5. The database never stores the public `headerImage` object. `listSites()` builds it, and `headerImageId` is not exposed.

Product owner decisions, 2026-12-23:
- The photo is shown nearly black and white (a CSS filter; the files keep their colours), matching the Betel style and leaving the site accent as the only strong colour.
- A replaced or removed photo is deleted with all its sizes unless used elsewhere, so the library does not fill with old crops.
- Only super-admins change it, like the rest of the Locations page.
- Item pages have no photo: someone opening a shared event should see the event first, not a taller hero.
- Out of scope: a photo on `/` or series pages, separate phone and desktop photos, slideshows, video, a different share image, and responsive sizes for card, poster and series images.

## Implementation
- Files: `services/media-files.ts` (sizes, usage, deletion; also used by the media delete route) and `services/sites.ts` (`listSites()`, shared by `GET /api/sites`, the page renderer, the admin site routes and the remote MCP `list_sites`).
- `packages/shared/src/header-image.ts` holds the types and the `<img>` attributes that the app (`HeroPhoto.tsx`) and the snapshot both print.
- The photo gets as much room as possible (product owner, 2026-12-31): its full 2:1 crop up to 70% of the screen height, and 18rem on phones, with the title at its lower edge. Only a short strip above the title fades (CSS mask of `.betel-hero-image` in `index.css`), to 15% just above the title and zero before the feed. That limit is for the worst case (a black photo in light theme, a white one in dark): a title in the site accent keeps 3:1 up to 18% (light) or 29% (dark) of the photo. No `--muted` text lies on the photo.
- The logo and switcher are white in both themes, over a light dark shade at the top and their own soft shadow. On an almost white photo the shade alone gives the switcher text about 3:1, below 4.5:1; the shade is kept light because the photo should stay as clear as possible. Solid `--bg` blocks and a fade into the page colour were tried and rejected.
- The app keeps the last site list in `localStorage` (`betel-sites`) as placeholder data, so a returning visitor's page does not shift when `/api/sites` answers.

## Consequences
- The original file is not kept: changing a crop means choosing the file again.
- The storage can serve other images that need sizes later.
- The service worker does not precache photos, so they are not available offline.
- `seed-from-public.mjs` does not copy header photos; `seed-from-live.sh` does, with the database and uploads.
- Rolling back the code is safe: the added columns are nullable and are simply unused.
