# Spec 17 — Site header photo

FR-150 – FR-152, BR-016, ADR-038. Status: **ready to implement**; the product owner's decisions are in §11.

## 1. Summary

Each site (location) can have one photo. It shows at the top of that site's page, behind the hero, and fades into the page background. A site without a photo looks as it does today.

The super-admin picks a large image and crops it to a fixed 2:1 frame. The backend stores it, generates the smaller sizes and links it to the site. Browsers download the size that fits their screen. The media library shows **one** entry per photo, whatever the number of sizes.

## 2. Goals / Non-goals

**Goals**

- One upload and one crop serve phone, tablet and desktop.
- The hero text stays readable over any photo, in light and dark, for every site accent.
- The sizes are an internal detail: they are created, listed and deleted together with their photo.

**Non-goals**

- A photo on the all-sites page (`/`), item pages (`/i/:itemId`) or series pages.
- Separate phone and desktop photos, slideshows, video.
- Responsive sizes for card, poster and series images. The storage in §6.1 allows it later.
- Changing a site's share image.

## 3. Current state

| Topic | Today | Where |
|---|---|---|
| Hero | A top bar (logo, site switcher) over a left-aligned masthead: one-line title and large subtitle, on the page background; also used by item pages | `packages/app/src/public/components/PublicHero.tsx` |
| Server snapshot | Prints the same hero markup | `renderHero()` in `packages/api/src/services/seo/render-snapshot.ts` |
| Site editing | Name, accent and addresses; super-admin only | `LocationsPage.tsx`, `routes/admin/sites.ts` |
| Uploads | At most 5 MB, one WebP of at most 1980 px, one `media` row | `routes/admin/media.ts` |
| Image sizes, crop, `srcset` | None anywhere in the project | — |
| "In use" check | Compares URLs in items, translations and series covers | `routes/admin/media.ts` (list and delete) |

## 4. User flows

**Super-admin, adding a photo**

1. On **Locații**, the site's card has a "Fotografie antet" row with an "Adaugă fotografie" button.
2. They choose a file. A dialog opens with the photo in a fixed 2:1 frame. They drag to position it and zoom with a slider, pinch or scroll wheel.
3. Two guides mark the part that stays visible on a phone.
4. "Salvează" uploads the crop. The dialog closes, a toast confirms, and the card shows the photo. There is no separate save step.

**Super-admin, later:** "Înlocuiește" repeats the flow. "Elimină" asks for confirmation, then removes the photo from the site. In both cases the old photo also leaves the media library, unless something else uses it.

**Admin, media library:** the photo is one entry, marked as used by "Locație: Centru". It cannot be deleted while a site uses it.

**Visitor:** opens `/:siteSlug` and sees the photo behind the top of the page. Switching to a site without a photo, or to all sites, shows the plain hero.

**Crawler:** no change. The photo is decorative and has an empty `alt`.

## 5. Requirements

**FR-150 — Header photo on the site page**

1. When a site has a photo, `/:siteSlug` shows it across the full page width at the top, behind the hero, fading to the page background.
2. It appears in the server snapshot and in the app with the same markup.
3. It is not shown on `/`, item pages or series pages.
4. Hero text meets WCAG AA over any photo, in both themes: 4.5:1 for normal text, 3:1 for large text (§6.4).
5. No horizontal scrolling at 320, 375, 768, 1280, 1920 and 2560 px.
6. FR-073's limits still hold with a photo: LCP ≤ 2.5 s and CLS ≤ 0.1 on mobile.

**FR-151 — Uploading and cropping**

1. The super-admin can add, replace and remove a site's photo on the Locations page.
2. The crop frame is fixed at 2:1. The result is at most 2400 × 1200 px and is never enlarged.
3. A source file larger than 5 MB works, because only the cropped result is uploaded.
4. A crop narrower than 1200 px can be saved, but shows the warning "Fotografia e mică și poate părea neclară pe ecrane mari."
5. A file the browser cannot read shows an error and changes nothing.
6. The crop works with mouse, touch and keyboard, and its controls have accessible names.

**FR-152 — Generated sizes**

1. The server creates WebP files 640, 960, 1440, 1920 and 2400 px wide, skipping widths above the crop's own.
2. All sizes belong to one `media` row. The library and the image picker list that row once.
3. Deleting the row deletes every file. A row used by a site cannot be deleted (HTTP 409).
4. If any size fails, no new row or files remain and the site keeps the photo it had.
5. A replaced or removed photo is deleted with all its sizes, unless something else uses it.

## 6. Design

### 6.1 Data model

Next free migration at merge (provisional `NNNN_site_header_photo.sql`):

```sql
ALTER TABLE media ADD COLUMN variants JSONB;
ALTER TABLE sites ADD COLUMN header_image_id UUID REFERENCES media(id) ON DELETE SET NULL;
```

- `media.variants` is null for ordinary uploads. Otherwise it is an ascending list of `{ filename, width, height, size }`, including the largest file, which is also the row's own `url` and `filename`.
- Files: `<uuid>.webp` is the largest and `<uuid>-w640.webp` and so on are the others. Names never change, as ADR-003 requires.
- `sites` uses a real foreign key. ADR-003 avoided one because item data is JSONB, which does not apply here. The API returns 409 before a used row can be deleted; `SET NULL` only covers direct SQL such as `seed-from-public.mjs`.

**Rejected:** one `media` row per size with a parent column. Every query on `media`, including the MCP `list_media` tool, would have to filter out the children.

### 6.2 API

| Route | Behaviour |
|---|---|
| `PUT /api/admin/sites/:slug/header-image` | Multipart file. Generates the sizes, inserts the row and links it, then returns the site. Super-admin only, 5 MB limit |
| `DELETE /api/admin/sites/:slug/header-image` | Unlinks the photo, deletes it if unused elsewhere, and returns the site. Super-admin only |
| `GET /api/sites` | Each site gains `headerImage` |

```ts
/** packages/shared/src/index.ts */
interface SiteHeaderImage {
  url: string        // largest size
  width: number
  height: number
  variants: { url: string; width: number }[]
}
// Site gains: headerImage?: SiteHeaderImage | null
```

- One upload route, rather than an upload followed by a site update, so a failed second request cannot leave an unlinked photo behind.
- The server does not trust the browser's crop. It rotates by EXIF, crops to 2:1 from the centre if needed, and re-encodes to WebP at quality 78.
- The database never stores the `headerImage` object. One `listSites()` helper builds it for `GET /api/sites`, the page renderer, the site routes and the remote MCP `list_sites`, so all of them return the same shape. `headerImageId` is not exposed.
- File work moves from the media route to `packages/api/src/services/media-files.ts`: writing sizes, deleting a row's files, and cleaning up after a failure. The media delete route uses it too.
- Replacing or removing a photo deletes the old `media` row and all its files, unless something else uses it. This happens after the site has been updated, so a failure never leaves a site without its photo.

### 6.3 Admin

- Row and buttons in `LocationsPage.tsx`; dialog in `admin/components/sites/HeaderPhotoDialog.tsx`, built on the existing `Dialog` (`kind="form"`, unsaved-changes rule BR-060).
- **Cropper:** `react-easy-crop` (MIT, one small dependency). It covers touch, pinch, wheel and keyboard. It stays in the lazy admin chunk, so visitors never download it. Writing our own would mean owning pinch and edge handling for a rarely used screen.
- **Cropping happens in the browser.** A canvas draws the selected area at up to 2400 × 1200 px and uploads it as JPEG at quality 0.92, usually 1–2 MB. The 5 MB server limit and the CapRover proxy limit stay as they are, and phone uploads are quicker. The cost: the original file is not kept, so changing the crop later means choosing the file again.
- **Phone guides:** two vertical lines around the middle 55% of the frame. The final value comes from the finished hero's proportions at 375 px.
- The media page shows the smallest size as its thumbnail and labels the usage "Locație: {nume}".

### 6.4 Public look

A new `HeroPhoto.tsx` draws the photo as an absolutely positioned layer. `PublicHero` takes it as an optional prop, and only `HomePage` passes it.

- `object-fit: cover`, centred. Phones show the middle of the crop; wide screens show a horizontal band of it.
- The photo is shown nearly black and white (CSS `filter: saturate(0.15)`, exact value tuned on real photos), to match the monochrome photography in the `frontend-design` skill. The stored files keep their colours, so this can change without uploading again.
- A CSS mask fades it to the page background, so one rule covers both themes and there is no visible lower edge.
- With a photo, the hero gets extra space between the top bar and the masthead, about 7rem on phones and up to 13rem on desktop. The photo is clearest there and behind the top bar, and the masthead text sits where it has mostly faded.
- The site switcher (`.betel-switcher`) is plain muted text since 2026-12-24, so while a photo is shown it needs a `--surface` background to stay readable. The logo is decorative and has no background either: check it over a bright and a dark photo in both themes, and give it a `--surface` block too if it gets lost.

**Contrast limits.** The most photo that may show behind each element, calculated for the worst case (black pixels in light theme, white in dark):

| Behind | Needs | Light | Dark |
|---|---|---|---|
| Title in the site accent (large text) | 3:1 | 18% | 29% |
| Small text in `--text` | 4.5:1 | 46% | 42% |
| Small text in `--muted` | 4.5:1 | 3% | 20% |

So the mask is at most **15%** from the top of the title downwards, and the subtitle uses `--text`, as it already does on site pages. The photo has ended before any `--muted` text in the feed. Mask stops use the top bar's height plus the extra space, so the limits hold at every width.

### 6.5 Loading and performance

```html
<img src="…-w1440.webp" srcset="…-w640.webp 640w, … , ….webp 2400w"
     sizes="(max-width: 767px) 110vw, 100vw"
     width="2400" height="1200" alt="" fetchpriority="high" decoding="async">
```

- A phone draws the photo wider than its screen, because `cover` scales it to the hero's height. `sizes` deliberately asks for less than that: behind a fade the difference is hard to see. A 390 px, 3x phone then gets the 1440 px file.
- One shared helper builds `srcset` for the app and the snapshot, so the two cannot drift.
- The photo is probably the page's LCP element. It is in the server HTML, so the browser finds it early. It has no fade-in, which would delay LCP and flash when React replaces the snapshot.
- **Layout shift:** returning visitors get the service worker's shell, which does not know the site until `/api/sites` answers. The extra top space would then push the page down. `SitesContext` therefore keeps the last site list in `localStorage` as placeholder data and still refreshes it.
- Target file size: at most 200 kB for the 1440 px file. Check with real photos and lower the quality if needed.

### 6.6 Security, privacy, configuration

- Same protections as other uploads: role check, size limit, `image/*` only, decoded and re-encoded by `sharp`. The original bytes and EXIF data, including GPS position, are never stored.
- No new environment variables.
- Photos are public. The church should have permission from people who are recognisable, especially children. This is an editorial rule, not enforced in code.

## 7. Contracts

**Provides:** `Site.headerImage`, `listSites()`, the `srcset` helper, `media.variants` and `services/media-files.ts`.

**Consumes:** the server snapshot (ADR-022), derived accents (ADR-034), `Dialog` (ADR-027), the media library (ADR-003).

**Overlaps**

- **Spec 13 (public design, shipped)** rebuilt the hero with a top bar and a larger title. §6.4 is written for that hero; nothing waits for it any more. The spacing values are starting points, to be tuned on real photos.
- **Spec 15 (series look, shipped)** stores `cover_width` and `cover_height` on `series`. It stays independent of this spec.
- **Spec 1 (PWA)** owns the service worker. This spec does not change it, so photos are not available offline.

## 8. Rollout

- No flag: nothing changes until a site gets a photo.
- The migration only adds nullable columns. Rolling back the code is safe and leaves the columns and files unused.
- Check on staging with at least one bright, one dark and one busy photo before adding any on live.
- `seed-from-live.sh` copies photos with the database and uploads. `seed-from-public.mjs` does not; its sites show the plain hero.

## 9. Testing

**Unit** (`pnpm test:unit`): size selection for large, small and exact widths; the `srcset` helper; and, in a temporary folder, `sharp` output sizes, cleanup after a failure and deletion of every file.

**Cypress**

- Admin: add a photo (choose, crop, save, see it on the card), replace, remove, unreadable file, small-photo warning.
- Media library: one entry for a photo with five sizes, "Locație: …" shown, no delete button.
- Public: the photo shows on a site that has one, and is absent on `/`, on a site without one and on item pages. `srcset` lists every size.
- Snapshot parity with a photo; no horizontal scrolling at the widths in FR-150; the mask is at most 15% at the title in both themes.

**By hand** (the suite stubs the API): upload, replace, remove and delete against a real database and check the files on disk; a photo over 10 MB from a phone; a rotated phone photo; screenshots at 375, 768, 1280 and 1920 px in both themes; a real iPhone in Safari; Lighthouse before and after.

## 10. Work breakdown

| # | Task | Files | Needs |
|---|---|---|---|
| 1 | Migration, shared type, `listSites()`, `srcset` helper | `db/`, `packages/shared`, `routes/sites.ts`, `services/seo/page-data.ts`, `routes/mcp.ts` | — |
| 2 | Size generation, upload and remove routes, media usage and deletion | `services/media-files.ts`, `routes/admin/{sites,media}.ts` | 1 |
| 3 | Photo row, crop dialog, media page label | `LocationsPage.tsx`, `HeaderPhotoDialog.tsx`, `MediaPage.tsx` | 1; 2 to test for real |
| 4 | Hero photo in the app and snapshot, stored site list | `HeroPhoto.tsx`, `PublicHero.tsx`, `HomePage.tsx`, `SitesContext.tsx`, `render-snapshot.ts`, `index.css` | 1 |
| 5 | Lighthouse, real-device check, docs | §12 | 2–4 |

## 11. Open questions

None open. Decided by the product owner on 2026-12-23:

1. **Look:** nearly black and white, matching the Betel style and leaving the site accent as the only strong colour.
2. **Replaced or removed photo:** deleted with all its sizes, unless something else uses it, so the library does not fill with old crops.
3. **Who may change it:** super-admins only, like the rest of the Locations page.
4. **Item pages:** no photo. Someone opening a shared event should see the event first, not a taller hero.
5. **Build order:** tasks 1–3 first, then task 4. (It was to wait for spec 13's hero, which has since shipped.)

## 12. Doc integration

Applied with the code, not now.

- **`requirements.md`:** FR-150 – FR-152, linking to `content-model.md` for the details.
- **`business-rules.md`:** "BR-016: A site may have one header photo, shown only on that site's own page. A media image used by a site cannot be deleted. The generated sizes of an image are part of it: they are never listed or deleted on their own."
- **`content-model.md` → Image Handling:** the 2:1 crop, the five widths, `media.variants`, and `sites.header_image_id` in usage detection.
- **`entities.md`:** the header photo on Site.
- **`security.md`:** the two new routes, their role and limit; no EXIF kept.
- **`user-flows.md`:** adding a photo on the Locations page.
- **`README.md`:** the `/admin/locations` description.
- **`ADR-038 — Generated image sizes live on the media row`:** `media.variants` instead of a row per size, a foreign key from `sites`, and cropping in the browser. Add an update note to ADR-003.
