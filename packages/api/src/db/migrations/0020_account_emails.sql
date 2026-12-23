-- Account emails (spec 16, ADR-037): connector settings, reset and invitation links, send log.

-- At most one row. The API key is encrypted with EMAIL_SETTINGS_KEY (services/secret-box.ts).
CREATE TABLE IF NOT EXISTS "email_settings" (
  "id"             SMALLINT PRIMARY KEY DEFAULT 1 CHECK ("id" = 1),
  "provider"       TEXT NOT NULL DEFAULT 'brevo',
  "api_key_cipher" TEXT,
  "api_key_hint"   TEXT,
  "from_name"      TEXT NOT NULL DEFAULT '',
  "from_email"     TEXT NOT NULL DEFAULT '',
  "reply_to"       TEXT,
  "enabled"        BOOLEAN NOT NULL DEFAULT false,
  "tested_at"      TIMESTAMPTZ,
  "updated_at"     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Reset and invitation links. Only the SHA-256 of the token is stored.
CREATE TABLE IF NOT EXISTS "account_tokens" (
  "token_hash" TEXT PRIMARY KEY,
  "user_id"    UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "purpose"    TEXT NOT NULL CHECK ("purpose" IN ('reset', 'invite')),
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "expires_at" TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS "account_tokens_user_id_idx" ON "account_tokens" ("user_id");

CREATE TABLE IF NOT EXISTS "email_log" (
  "id"          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "kind"        TEXT NOT NULL,
  "user_id"     UUID REFERENCES "users"("id") ON DELETE SET NULL,
  "recipient"   TEXT NOT NULL,
  "status"      TEXT NOT NULL CHECK ("status" IN ('sent', 'failed')),
  "error_kind"  TEXT,
  "detail"      TEXT,
  "provider_id" TEXT,
  "created_at"  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS "email_log_created_idx" ON "email_log" ("created_at");

ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "invite_pending" BOOLEAN NOT NULL DEFAULT false;

-- The SQL console may write every new table by default (0012_sql_console_role.sql).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'betel_sql_console') THEN
    REVOKE ALL ON "email_settings", "account_tokens", "email_log" FROM betel_sql_console;
    GRANT SELECT ON "email_log" TO betel_sql_console;
    GRANT SELECT ("invite_pending") ON "users" TO betel_sql_console;
  END IF;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE WARNING 'could not restrict the email tables for betel_sql_console (insufficient privilege)';
END $$;
