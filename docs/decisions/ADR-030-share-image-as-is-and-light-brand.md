# ADR-030: Share images show the item's picture as is; the hub brand image is light

- **Status:** Accepted
- **Date:** 2026-12-13
- **Related:** [ADR-025](ADR-025-short-link-preview-by-user-agent.md) (partially superseded: the letter-box and the `#111111` neutral colour)
- **Implements:** FR-087 (amended)

## Context

ADR-025 letter-boxed every item picture into a 1200×630 frame over a blurred, darkened copy of itself, and used `#111111` behind the logo when a shared link has no site. In WhatsApp and Telegram the result reads as "our picture plus something on the sides", and the black brand card looks gloomy. Editors design posters and thumbnails to be seen as they are.

## Options Considered

1. **Keep the letter-box** — consistent 1.91:1 frame everywhere, but alters the picture the editor chose.
2. **Crop to 1.91:1** — cuts the text on portrait posters (already rejected in ADR-025).
3. **Serve the picture itself at its own aspect**, only re-encoded and scaled to fit the crawler limits.

## Decision

Option 3. A media derivative is the upload unchanged apart from scale: fitted inside 1200×1200 (never enlarged), progressive JPEG, transparency flattened on white, still guaranteed ≤ 300 000 bytes by the same quality/size steps (smaller steps fit inside 900×900, then 600×600). `og:image:width/height` declare the real size. The derivative is named `<media-uuid>.v2.jpg`: names are cached immutably by crawlers, so a rendering change needs a new name; the old `<media-uuid>.jpg` is no longer served and is deleted with its media row.

The neutral brand colour (link without a site, or a site accent that is not a hex colour) becomes `#e6e6ea`, the light-theme page background (`--bg`). Site-scoped links keep using the site accent.

## Consequences

- Platforms that crop to a fixed frame (Twitter/X `summary_large_image` at 2:1, some WhatsApp layouts) crop portrait posters themselves; that is the platform's view, not a changed file.
- Existing letter-boxed files under `<UPLOADS_DIR>/og/` and `brand-111111.jpg` become unused and may be deleted at any time.
- WebP is still converted to JPEG, because WhatsApp and others do not reliably accept WebP or uploads over ~300 KB.
