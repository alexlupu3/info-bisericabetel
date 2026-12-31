---
name: frontend-design
description: Betel design language for any UI or visual work in packages/app (public hub and admin) - new pages, components, styling, layout, theming, motion. Use before writing or restyling frontend code so the result matches the Biserica Betel editorial, typography-led look instead of generic UI.
---

# Frontend Design Skill — Betel Edition

> **Local fork.** This skill started from `anthropics/skills` (frontend-design, Apache-2.0, see `LICENSE.txt`) but has been rewritten for this project. It is intentionally not tracked in a skills lock file; do not re-sync it from upstream or local changes will be lost.

This skill produces **production-grade, visually distinctive** frontends that **match the Biserica Betel design language** (editorial, high-contrast, typography-led) instead of generic “AI UI”.

---

# 1 Design Thinking

Before coding, commit to a BOLD direction, but **inside the Betel brand box**:

* **Purpose**: Church-facing experiences (info, media, giving, events, locations). Clarity + reverence + modern confidence.
* **Tone (default for Betel projects)**: **Editorial / magazine minimalism**
  High contrast, big type, measured spacing, monochrome photography, tiny color accents.
* **Constraints**:

  * Must work great on mobile first.
  * Accessibility: readable contrast, focus states, overlay for text on photos.
  * Performance: avoid heavy JS effects; prefer CSS + small enhancements.
* **Differentiation (Betel-specific “unforgettable”)**:

  1. The **signature mixed-type titles** (Bold + Condensed Italic)
  2. **Site-coded accent** (one accent per view, taken from site data)

**CRITICAL Betel rule:** Creativity is allowed in layout and atmosphere, but **do not change the core identity** (type system, black/white base, minimal accent).

---

# 2 Non-Negotiables (Brand Lock)

### Typography (must use)

* Base: `Franie-SLight, Arial, sans-serif`
* Bold: `Franie-SBold`
* Accent italic: `Franie-CondensedXLight-Italic`
* Markdown and content heavy: `Lato, sans-serif`

**No replacing these with Inter/Roboto/etc.** If the font files aren’t available, implement fallbacks but keep the same structure and weight contrast.

### Signature title compositions (must replicate)

Use these patterns across hero, section headers, and key modules:

* **BETEL CENTRU**

  * `BETEL` = **Bold**
  * `CENTRU` = **Condensed Italic**
  * Add a **small accent “sprinkle”** to the italic word (partial color, underline, hairline, or subtle gradient edge)

* **BISERICA BETEL**

  * `BISERICA` = **Bold**
  * `BETEL` = **Condensed Italic**
  * Same sprinkle rule

**Sprinkle rule:** Accent is a highlight, never a big colored block.

---

# 3 Color System

### Base palette (default)

* Mostly **black / white / grayscale**
* Dark UI is common and preferred for hero and giving sections.

### Site accents come from data (choose ONE per view)

Each site (location) has its accent colour stored in the database — column `sites.accent`, seeded in `packages/api/src/db/migrations/0000_initial.sql` and editable by the super-admin on the Locations page (`packages/app/src/admin/pages/LocationsPage.tsx`, `PATCH /api/admin/sites/:slug`). Existing sites can be renamed or recoloured at runtime; adding a new site currently needs a migration or a direct DB change (FR-019 is partially implemented). Either way, components must treat the site list as data.

* **Never hard-code site hex values or site slugs** in components or CSS. Read `site.accent` from the sites data (`useSite()` in `packages/app/src/public/hooks/useSite.ts`, `SitesContext` in `packages/app/src/public/context/`), as `packages/app/src/public/components/content/SiteLabel.tsx` does.
* Theme-level colours are CSS custom properties in `packages/app/src/index.css` (`--accent`, `--accent-ink`, `--accent-ring`, `--bg`, `--surface`, `--surface-2`, `--surface-3`, `--field`, `--text`, `--muted`, `--scrim`, `--sheen`, `--shadow-1`, `--shadow-2`, `--shadow-3`, with light/dark variants and an `.admin-theme` override). Use those tokens with Tailwind 4's variable shorthand (e.g. `text-(--accent)`, `bg-(--surface)`) rather than literal colours.
* **One site colour per view:** every site-coloured element — text, hairlines, collar bar, dots — uses `--accent-ink`; focus, selection and state cues use `--accent-ring`, which is the same value. It is derived from `sites.accent` for contrast (`packages/shared/src/accent.ts`, [ADR-034](../../../docs/decisions/ADR-034-one-accent-shade-per-theme.md)); put it in scope with `useRootAccent()` or `.accent-scope` plus `accentShadeVars()` / `accentShadeStyle()`. Never paint page UI with the raw `site.accent` (only share images keep the brand colour). Admin sets both to `--accent`.
* In the all-sites view there is no single site accent — stay monochrome or use each item's own site accent only on its small label.

**Accent usage rule (strict):**

* Accents should be ~**5–10%** of the screen.
* Use for: italic “sprinkle”, badges, thin rules, icons, hover states, selected tabs.
* Avoid: multi-accent rainbow, full accent backgrounds, loud gradients.

---

# 4 Spatial Composition (the Betel layout DNA)

* **Typography-led hierarchy**: big hero title, short supportive text, clear CTAs.
* **Generous whitespace**: don’t cram; sections breathe.
* **Clean grid**: consistent alignment, repeatable section patterns.
* **Cards and modules**: minimal, high contrast, one small accent detail.

Default spacing feel:

* Desktop sections: **large vertical padding** (don’t compress)
* Mobile: same structure, tighter but still airy.

---

# 5 Imagery & Atmosphere (how Betel looks)

* Prefer **black & white / desaturated** photos.
* If text sits on an image: **add a dark overlay** for legibility.
* Thumbnails: consistent aspect ratios and consistent contrast treatment.
* Avoid “stocky” visuals; use documentary/community moments when possible.

---

# 6 Motion & Interaction (restrained, intentional)

Betel motion is **subtle and editorial**, not playful-app UI.

* Popups get their motion from `.ui-popup` (opacity and scale from .97, 150ms in, 100ms out, none under reduced motion). Do not add another.

* Use **one strong moment**: hero load reveal (fade + slight translate + stagger).
* Hover states: tiny lift, underline, surface step, or image zoom (very subtle).
* Avoid excessive parallax, bouncy easings, glowing neon, or “startup gradients”.

---

# 7 Components (implementation rules)

### Menus, lists and other popups

* Use the wrappers in `packages/app/src/ui/` (`Menu`, `Select`, `Switch`, `Tooltip`). Never hand-write popup or switch roles, outside-click or Escape handling; `pnpm lint` rejects the roles and direct ui-sdk imports
* Every icon-only button has a `Tooltip` with its name; a tooltip never holds the only copy of information
* `.ui-popup` overrides padding utilities: pad an inner element
* If a component is missing, add a wrapper there over ui-sdk ([ADR-035](../../../docs/decisions/ADR-035-ui-sdk-behaviour-layer.md)), styled with the tokens and state attributes (`data-highlighted`, `data-selected`)
* Name every trigger; in a list, name it for its row
* Keep native `<select>` in admin forms

### Buttons

* High-contrast (white on black / black on white)
* Sharp corners; preserve existing circles such as avatars and the phone FAB. Switches are pill-shaped (`rounded-full` track and knob)
* Hover: small accent hint (underline, surface step, icon)

### Cards

* Borderless blocks: `--surface` + `--sheen`, `--shadow-1`; hover uses `--surface-2` + `--shadow-2`
* One accent element max (badge/line/icon)
* Public card titles: 20px with an image, 24px without. No border or coloured edge on cards: the only one allowed is the thick accent bar at the left of the label under a video or image (`.betel-collar-accented`)
* Strong typography hierarchy inside

### Links

* Underline on hover
* Accent link color only when site-relevant

### Forms (donate / signup)

* Sunken `--field` fill without borders, visible labels/placeholders; admin fields add a resting 1px `--field-edge` bottom line (`.field-frame` for prefixed fields). A 2px `--accent-ring` inset bottom line on text-input focus
* Every interactive element keeps a 2px `--accent-ring` `:focus-visible` outline with 2px offset (never raw `--accent`)
* Dialogs, menus, popovers, toasts and drawers use `--surface-3` + `--sheen`, `--shadow-3`; backdrops use `--scrim`
* Replace dividers with spacing or alternating `--surface-2` bands; secondary buttons use `--surface-2` (hover `--surface-3`), selected states use a surface step or 3px inset `--accent-ring` bar
* Forced colors restores 1px `CanvasText` borders; this is the only visible-border exception. See [ADR-028](../../../docs/decisions/ADR-028-borderless-surfaces-and-shadows.md) for the input contrast trade-off
* Admin dialog forms use the pieces in `packages/app/src/admin/components/ui/form.tsx`
* Don’t use harsh error red as the primary aesthetic—keep it readable and calm

---

### Themed series pages ([ADR-036](../../../docs/decisions/ADR-036-series-page-theme.md))

A series can set the page's background and text per mode, so anything on `/serie/:slug` must work on colours you cannot predict.

* On the page, in the series' colours: back link, cover, title, description, button, section headings, video titles, empty message, brand block and logo, footer. Use `--bg`, `--text`, `--muted` and `--accent-ink`, which `[data-series-theme]` redefines
* On cards, in the normal theme: `.theme-card`, `.theme-raised`, `.theme-overlay`, `.betel-collar`, code blocks. A new surface class must be added to that list in `index.css`
* Outlines drawn outside a card sit on the page: colour them with `var(--page-ring, var(--accent-ring))`
* Never put a site's shade or a fixed colour straight on a themed page; the shades are made for the normal surfaces
* The server snapshot prints the same attributes (`seriesThemeVars()`)

### Public hub layout (chosen 2026-12-23)

The product owner picked: "A. Masthead, but the switcher from B; the title needs to stay on a single line, because it is the brand". The server snapshot prints the same classes. On 2026-12-24 they replaced the switcher block with a discreet control, enlarged the subtitle and moved the website link to the footer.

* Top bar: 44px logo left, the page's navigation right. `.betel-switcher` is plain text in the voice of the back link: pin, site name, chevron, Lato 12px uppercase in `--muted`, no surface or accent (the title carries the colour), 44px tap area
* Subtitle `.betel-hero-lead` on the hub and site pages: Franie Light, 22 to 32px, `--text`; small and muted on item pages
* Site header photo (`.betel-hero-with-photo`, site pages only, ADR-038): nearly black and white and as large as the screen allows, with the masthead at its lower edge. Keep the fades minimal: a short one above the title and a light dark shade behind the bar, where the logo and switcher are white in both themes. No solid blocks, and never `--muted` text on the photo
* Hero title `.betel-hero-title`: one line, `min(7rem, 16cqi, 100cqi / var(--title-ems))`; `--title-ems` comes from `heroTitle()` in `packages/shared/src/hero-title.ts`
* Website link: in the footer, 14px, full `--muted`, underlined at rest
* Sizes (phone/wider): group and series-page section headings 30/36px in normal case, without an item count; series name 36/60px
* Footer: 11px text, 44px buttons
* Never fade public text with opacity

### Admin list (chosen 2026-12-23)

* `.admin-row` has two lines: name, then a 13px muted meta line in normal case. Only the state and "Expirat" are coloured; a site is a dot plus its name (the dot is decorative and keeps the brand colour, the one exception to the raw-accent rule)
* Phones: 40px targets, name up to two lines
* Not published: muted name and a 3px dashed `::before` edge (`--warning` draft, `--muted` archived)
* Group header: bold 16px title in normal case and a summary built with `countLabel()`
* Row actions sit in a three-dots menu
* State and type names come from `packages/app/src/admin/labels.ts`
* Charts use `--chart-1` to `--chart-7`, in stacking order

---

# 8 “Avoid AI Slop” — Betel version

Never introduce:

* Generic font swaps (Inter/Roboto/system UI as primary look)
* Purple-on-white gradients, glassmorphism, random neon glows
* Over-componentized “dashboard UI” patterns
* Busy shadows and cluttered spacing

**The Betel aesthetic is won by restraint + typography precision.**

## The one-sentence “north star”

**Build like a magazine cover: black/white, bold type + condensed italic signature, monochrome imagery, and one site accent used like punctuation.**
