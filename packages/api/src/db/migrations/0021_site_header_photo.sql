-- Spec 17: one header photo per site. An image's generated sizes stay on its one media row
-- (ascending list of { filename, width, height, size }; NULL for ordinary uploads).

ALTER TABLE "media" ADD COLUMN "variants" jsonb;

-- The API refuses to delete a used image; SET NULL only covers direct SQL.
ALTER TABLE "sites" ADD COLUMN "header_image_id" uuid REFERENCES "media"("id") ON DELETE SET NULL;
