-- Admin login sessions backing the refresh-token cookie (ADR-031).
-- Only SHA-256 hashes of refresh tokens are stored. `previous_token_hash` lets a
-- refresh that raced a rotation (two tabs) succeed within a short grace window.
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

-- Every refresh token a rotation replaced, kept until its session ends. Presenting
-- any of them again (outside the grace window for the latest one) is reuse: the
-- session is revoked, however many rotations ago the token was replaced.
CREATE TABLE IF NOT EXISTS "admin_session_used_tokens" (
  "token_hash" TEXT PRIMARY KEY,
  "session_id" UUID NOT NULL REFERENCES "admin_sessions"("id") ON DELETE CASCADE,
  "used_at"    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "admin_session_used_tokens_session_id_idx" ON "admin_session_used_tokens" ("session_id");

-- Keep refresh-token hashes out of the SQL console (see 0012_sql_console_role.sql).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'betel_sql_console') THEN
    REVOKE ALL ON "admin_sessions", "admin_session_used_tokens" FROM betel_sql_console;
  END IF;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE WARNING 'could not revoke admin session tables from betel_sql_console (insufficient privilege)';
END $$;
