-- Spec 10: series (serii) — site-independent labels for ministries, many-to-many with content items.
CREATE TABLE IF NOT EXISTS "series" (
  "id"                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "slug"               text NOT NULL UNIQUE,
  "name"               text NOT NULL,
  "description"        text NOT NULL DEFAULT '',
  "cover_image"        text,
  "link"               text,
  "cta_text"           text,
  "state"              text NOT NULL DEFAULT 'draft' CHECK ("state" IN ('draft', 'published')),
  "first_published_at" timestamptz,
  "created_at"         timestamptz NOT NULL DEFAULT now(),
  "updated_at"         timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "content_series" (
  "content_item_id" uuid NOT NULL REFERENCES "content_items"("id") ON DELETE CASCADE,
  "series_id"       uuid NOT NULL REFERENCES "series"("id") ON DELETE CASCADE,
  PRIMARY KEY ("content_item_id", "series_id")
);
CREATE INDEX IF NOT EXISTS "content_series_series_idx" ON "content_series" ("series_id");

CREATE TABLE IF NOT EXISTS "series_translations" (
  "id"          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "series_id"   uuid NOT NULL REFERENCES "series"("id") ON DELETE CASCADE,
  "locale"      text NOT NULL REFERENCES "languages"("code") ON DELETE CASCADE,
  "name"        text,
  "description" text,
  "cta_text"    text,
  "updated_at"  timestamptz NOT NULL DEFAULT now(),
  UNIQUE ("series_id", "locale")
);
