-- Admin login sessions backing the refresh-token cookie (ADR-030).
-- Only SHA-256 hashes of refresh tokens are stored. `previous_token_hash` lets a
-- refresh that raced a rotation (two tabs) succeed within a short grace window;
-- an older token presented later is treated as reuse and revokes the session.
CREATE TABLE IF NOT EXISTS "admin_sessions" (
  "id"                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id"             UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "token_hash"          TEXT NOT NULL UNIQUE,
  "previous_token_hash" TEXT,
  "rotated_at"          TIMESTAMPTZ,
  "user_agent"          TEXT,
  "created_at"          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "last_used_at"        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "expires_at"          TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS "admin_sessions_user_id_idx" ON "admin_sessions" ("user_id");
CREATE INDEX IF NOT EXISTS "admin_sessions_previous_token_hash_idx" ON "admin_sessions" ("previous_token_hash");

-- Keep refresh-token hashes out of the SQL console (see 0012_sql_console_role.sql).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'betel_sql_console') THEN
    REVOKE ALL ON "admin_sessions" FROM betel_sql_console;
  END IF;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE WARNING 'could not revoke admin_sessions from betel_sql_console (insufficient privilege)';
END $$;
