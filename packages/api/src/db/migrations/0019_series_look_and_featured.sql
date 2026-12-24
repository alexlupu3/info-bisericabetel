-- Spec 15: series covers at their own proportions, an optional colour theme per series, and
-- featured content from outside the series.

ALTER TABLE "series"
  ADD COLUMN "cover_width"      integer,
  ADD COLUMN "cover_height"     integer,
  ADD COLUMN "cover_transparent" boolean NOT NULL DEFAULT false,
  ADD COLUMN "theme_light_background" text CHECK ("theme_light_background" ~ '^#[0-9a-f]{6}$'),
  ADD COLUMN "theme_light_text"       text CHECK ("theme_light_text" ~ '^#[0-9a-f]{6}$'),
  ADD COLUMN "theme_dark_background"  text CHECK ("theme_dark_background" ~ '^#[0-9a-f]{6}$'),
  ADD COLUMN "theme_dark_text"        text CHECK ("theme_dark_text" ~ '^#[0-9a-f]{6}$'),
  ADD CONSTRAINT "series_theme_complete" CHECK (
    num_nonnulls("theme_light_background", "theme_light_text", "theme_dark_background", "theme_dark_text") IN (0, 4)
  );

-- Not a flag on content_series: featuring an item is not membership (BR-072).
CREATE TABLE "series_featured_items" (
  "series_id"       uuid NOT NULL REFERENCES "series"("id") ON DELETE CASCADE,
  "content_item_id" uuid NOT NULL REFERENCES "content_items"("id") ON DELETE CASCADE,
  PRIMARY KEY ("series_id", "content_item_id")
);
CREATE INDEX "series_featured_items_item_idx" ON "series_featured_items" ("content_item_id");
