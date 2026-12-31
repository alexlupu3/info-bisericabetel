# Spec 18 — One-time announcements, and the New Year 2027 greeting

FR-153 – FR-154. No BR, ADR or migration. Status: **implemented 2026-12-31**; §11 lists the defaults chosen for the product owner.

## 1. Summary

A small frontend mechanism shows a full-screen announcement once per device, optionally only between two moments in time. Its first use is a New Year greeting: fireworks and a pop-up wishing visitors a blessed 2027 from the Betel Info team, from 1 to 10 January 2027.

The mechanism stays. The greeting is one folder plus a few listed lines, so it can be removed later without touching the mechanism.

## 2. Goals / Non-goals

**Goals**

- Each announcement shows at most once per device.
- An optional start and end, the same moment for everyone, whatever the device's time zone.
- A query parameter replays an announcement at any time, for testing and demos.
- A failure in an announcement never affects the hub.

**Non-goals**

- Managing announcements in the admin, or any API or database change.
- Showing once per *person*: nothing links a visitor's devices.
- Targeting by site or language, analytics, sound.

## 3. Current state

| Topic | Today | Where |
|---|---|---|
| Public routes | `SharedPublicRoute` wraps each page in the sites, language and series providers | `packages/app/src/App.tsx` |
| Local storage | `safeGet`, `safeSet`, `safeRemove` ignore storage errors | `packages/app/src/public/utils/storage.ts` |
| Dialogs | Only the admin has one (native `<dialog>`, ADR-027), with admin styling and Romanian labels | `packages/app/src/admin/components/ui/Dialog.tsx` |
| Public strings | Romanian defaults in code, other languages in `ui_translations` | `packages/shared/src/i18n-defaults.ts`, `packages/app/src/public/i18n/keys.ts` |
| App updates | The service worker installs a new build in the background; an open page is not reloaded | `VitePWA` in `packages/app/vite.config.ts` |

## 4. User flows

**Visitor, first launch between 1 and 10 January**

1. They open the hub or a site page. The content appears as usual.
2. Just under a second later the screen darkens, fireworks start and the greeting appears.
3. The fireworks stop after about 12 seconds. The greeting stays until they press "Mergi la site" or Esc.
4. The hub is as they left it. The greeting does not come back on this device.

**Visitor with the app already open at midnight:** the greeting appears the next time they return to the app.

**Team member, testing:** opens `/?announce=new-year-2027` and sees the greeting on any date, as often as they reload.

## 5. Requirements

**FR-153 — One-time announcements**

1. An announcement has a unique `id`, an optional start (inclusive) and an optional end (exclusive).
2. It shows only if the current time is inside its window and this device has not shown it before.
3. It counts as shown when it appears, not when it is closed. Reloading while it is open does not bring it back.
4. If the device cannot store that fact (storage blocked), the announcement does not show.
5. Eligibility is checked when a hub or site page opens, and again when the visitor returns to the tab or app.
6. At most one announcement shows per page load. If several are eligible, the first in the list wins.
7. `?announce=<id>` shows that announcement once per page load, ignoring the window and the stored fact, and stores nothing. An unknown id has no effect.
8. If its code fails to load or crashes, the hub keeps working and no error is shown. A failed load does not count as shown.
9. It never appears in the admin, on item pages (`/i/:itemId`), on series pages, or in the server snapshot.

**FR-154 — New Year 2027 greeting**

1. Shows from 1 January 2027 00:00 through 10 January 2027 23:59, Romanian time.
2. Full screen, with fireworks for about 12 seconds and a greeting signed by the Betel Info team.
3. Under `prefers-reduced-motion`, the greeting shows without fireworks.
4. Never more than two bursts per second and no full-screen flash (WCAG 2.3.1).
5. Closes with its button or Esc. A tap on the background does nothing: a stray tap would lose the greeting for good.
6. Keyboard focus stays inside while it is open and returns to the page afterwards. Screen readers announce the title and message.
7. Readable without horizontal scrolling at 320 px, and in phone landscape.

## 6. Design

### 6.1 Files

```
packages/app/src/public/announcements/
  types.ts               kept     Announcement type
  gate.ts                kept     which announcement to show; "shown" storage
  AnnouncementHost.tsx   kept     checks, loads, renders, contains errors
  AnnouncementDialog.tsx kept     accessible full-screen dialog
  registry.ts            kept     the list of announcements
  new-year-2027/
    NewYear2027.tsx      removed later   greeting
    fireworks.ts         removed later   burst timing and colours
```

Nothing outside `new-year-2027/` imports from it, except its entry in `registry.ts`.

### 6.2 The mechanism

```ts
// types.ts
export interface Announcement {
  /** Part of the storage key. Never reuse one. */
  id: string
  /** ISO date-times with an explicit offset. */
  from?: string   // inclusive
  until?: string  // exclusive
  load: () => Promise<{ default: ComponentType<{ onClose: () => void }> }>
}

// registry.ts
export const ANNOUNCEMENTS: Announcement[] = [
  {
    id: 'new-year-2027',
    from: '2027-01-01T00:00:00+02:00',
    until: '2027-01-11T00:00:00+02:00', // through 10 January, 23:59
    load: () => import('./new-year-2027/NewYear2027'),
  },
]

// gate.ts
export function pickAnnouncement(
  list: Announcement[],
  ctx: { now: number; forcedId: string | null; wasShown: (id: string) => boolean },
): { announcement: Announcement; forced: boolean } | null

export function wasShown(id: string): boolean
/** Stores the fact and reads it back. False when storage is unavailable. */
export function markShown(id: string): boolean
```

- **Storage key:** `betel-announcement:<id>`, holding the ISO time it was shown. Only its presence matters.
- **Time:** the explicit offset makes the window the same moment everywhere, following ADR-017. The device clock is trusted; a wrong clock shifts the window, which is acceptable here.
- **Mounting:** one line in `SharedPublicRoute`, only when `page === 'home'`, inside `LanguageProvider`. That covers `/` and `/:siteSlug`.
- **Order of events:** pick → wait 800 ms → load the code → `markShown()` → render. Marking after the load keeps a failed download from using up the one showing.
- **Once per page load:** a module-level flag, because the host may remount when the visitor switches site. It is set just before rendering. The effect cancels pending work on cleanup, so StrictMode's double run in development shows it once.
- **Returning to the app:** a `visibilitychange` listener repeats the check. This matters for installed apps, which can stay open for days.
- **Errors:** a rejected `load()` is ignored. A small error boundary inside the host renders nothing if the announcement crashes; without it, the page's `ErrorBoundary` would replace the hub.

### 6.3 The dialog

`AnnouncementDialog` is a native `<dialog>` opened with `showModal()`. The browser then provides the focus trap, Esc, the inert page behind it and, where supported, closing with Android's back gesture. On top of that it takes a title id, focuses the main button, restores focus and locks page scrolling.

It does not reuse the admin `Dialog`, which would pull admin code and styling into the public bundle.

### 6.4 The greeting

Follow the `frontend-design` skill. Fireworks go beyond its "restrained motion" rule; this is a deliberate exception for one occasion.

- **Stage:** near-black over the whole screen in both themes, with the hub faintly visible behind. Text is white. Set `data-theme="dark"` on the dialog so the existing tokens resolve to their dark values.
- **Title:** the Betel signature, bold plus condensed italic, very large and centred: **Un 2027** *binecuvântat!*
- **Below it:** the message, the signature and one sharp-cornered white button.
- **Fireworks:** white sparks plus the accent colours of all sites, read from `useSites()`, so every location is part of it and no colour is hard-coded. While the sites load, white only.
- **Library:** `canvas-confetti` (ISC licence, no dependencies), imported only in `fireworks.ts`, so visitors do not download it with the main bundle. Writing our own particle code would save a dependency but cost more to build and test for ten days of use.
- **Canvas:** create it inside the dialog and pass it to `confetti.create(canvas, { resize: true })`. The library's default canvas is attached to `<body>` and would be hidden behind a modal dialog. The canvas is `aria-hidden` and ignores pointer events.
- **Timing:** one burst at the start, then a random pause of 0.5 to 2.5 seconds before each next one.
- **Stopping:** bursts end after 12 seconds, on close, and when the page is hidden. Call `reset()` on unmount.

### 6.5 Copy

New keys in `UI_KEYS` and `UI_DEFAULTS`. The Romanian text ships in code. The others are entered on the admin Translations page after the deploy; until then those visitors see Romanian.

| Key | ro (default) | en | de | hu |
|---|---|---|---|---|
| `announce.newYear2027.titleLead` | Un 2027 | A blessed | Ein gesegnetes | Áldott |
| `announce.newYear2027.titleAccent` | binecuvântat! | 2027! | 2027! | 2027-et! |
| `announce.newYear2027.body` | Îți dorim un an plin de har, pace și bucurie, alături de cei dragi. | We wish you a year full of grace, peace and joy with those you love. | Wir wünschen dir ein Jahr voller Gnade, Frieden und Freude mit deinen Lieben. | Kegyelemben, békében és örömben gazdag évet kívánunk szeretteid körében. |
| `announce.newYear2027.signature` | Echipa Betel Info | The Betel Info team | Dein Betel Info Team | A Betel Info csapata |
| `announce.newYear2027.close` | Mergi la site | Go to the site | Zur Website | Tovább az oldalra |

A native speaker should check the German and Hungarian.

### 6.6 Privacy and performance

- Nothing leaves the device. The only new data is one local storage entry.
- The main bundle gains the gate, host and dialog. The greeting and `canvas-confetti` form a separate chunk, which the service worker precaches with the other public files, so it also works offline.

## 7. Contracts

- **Provides:** `ANNOUNCEMENTS`, the `Announcement` type, `AnnouncementDialog` and the `?announce=` parameter.
- **Consumes:** `useLanguage()`, `useSites()`, `safeGet` / `safeSet`.
- **Spec 1 (PWA):** its install invite must not open while an announcement is showing.

## 8. Rollout

- **Deploy before midnight on 31 December 2026** to be ready at 00:00. Nothing shows until then.
- Returning visitors get a new build in the background and run it on their *next* launch. Those who do not open the app between the deploy and midnight will see the greeting on their second launch in January. The ten-day window covers this.
- Ships together with the site header photo (spec 17), on `feat/site-page-photo` (product owner, 2026-12-31).
- **To stop it early:** remove the entry from `registry.ts` and deploy. The same update delay applies.

**Known limits.** The greeting can show again if the visitor clears site data, uses a private window or another browser, or opens both Safari and the home-screen app on an iPhone, which keep separate storage.

**Removing the greeting after 10 January**

1. Delete `new-year-2027/` and its entry in `registry.ts`. An empty list is valid.
2. Delete the `announce.newYear2027.*` lines from `keys.ts` and `i18n-defaults.ts`.
3. Run `pnpm --filter @betel/app remove canvas-confetti @types/canvas-confetti`.
4. Delete the greeting's Cypress scenarios. Keep the mechanism's, pointed at the next announcement.
5. Optionally delete its rows from `ui_translations`.

## 9. Testing

**Protect the existing suite first.** From 1 to 10 January the greeting would cover the hub in every public spec and break them. In `cypress/support/e2e.ts`, mark `new-year-2027` as shown before each page loads, except in the announcements spec.

New `cypress/e2e/announcements.cy.ts`, with the date set by `cy.clock(..., ['Date'])`:

| Scenario | Expected |
|---|---|
| 31 Dec 23:59:59 and 1 Jan 00:00:00, Romanian time | Hidden, then shown |
| 10 Jan 23:59:59 and 11 Jan 00:00:00, Romanian time | Shown, then hidden |
| Close, then reload | Hidden |
| Reload without closing | Hidden |
| Page open before midnight, `visibilitychange` after | Shown |
| `?announce=new-year-2027` in March, already shown | Shown; storage unchanged |
| `?announce=unknown` | Hidden; hub works |
| Storage throws on write | Hidden; hub works |
| Item page, series page, admin | Hidden |
| Esc, button, background tap | Closes, closes, stays open |

**By hand, with the replay link:** an iPhone and an Android phone (smooth fireworks, back gesture), both themes, reduced motion, 320 px, phone landscape, VoiceOver, and the installed app offline.

## 10. Work breakdown

| # | Task | Files | Needs |
|---|---|---|---|
| 1 | Suite protection | `cypress/support/e2e.ts` | — |
| 2 | Mechanism and mount | `announcements/{types,gate,registry}.ts`, `AnnouncementHost.tsx`, `AnnouncementDialog.tsx`, `App.tsx` | — |
| 3 | Greeting, fireworks, copy | `announcements/new-year-2027/`, `keys.ts`, `i18n-defaults.ts`, `packages/app/package.json` | 2 |
| 4 | Cypress spec | `cypress/e2e/announcements.cy.ts` | 1 – 3 |
| 5 | Docs (§12) | see §12 | 3 |

One developer, one branch.

## 11. Open questions

| Question | Default in this spec |
|---|---|
| Show it to someone who opens a shared event or series link? | No. They came for that page; they see the greeting when they next open the hub |
| Is the Romanian wording right? | As in §6.5 |
| Whose midnight, for visitors abroad? | Romania's |

## 12. Doc integration

**`docs/product/requirements.md` → Public Hub**

> - FR-153: The public hub can show a full-screen announcement once per device, optionally within a time window. `?announce=<id>` replays it without recording it. Announcements are defined in code (`packages/app/src/public/announcements/`).
> - FR-154: From 1 to 10 January 2027 (Romanian time) the hub shows a New Year greeting with fireworks, through FR-153. Temporary: remove after 10 January 2027.

**`docs/product/user-flows.md`** — a short flow, "Visitor sees a one-time announcement", from §4.

**`AGENTS.md` → Code map**

> | One-time announcements (once per device, optional time window) | `packages/app/src/public/announcements/` |

When the feature ships, move the removal steps in §8 to `memory/open-questions.md` before deleting this spec, so the clean-up is not lost.
