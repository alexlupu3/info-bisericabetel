-- Every refresh token a rotation replaced, kept until its session ends (ADR-030).
-- Presenting any of them again (outside the grace window for the latest one)
-- is reuse: the session is revoked, however many rotations ago the token was replaced.
CREATE TABLE IF NOT EXISTS "admin_session_used_tokens" (
  "token_hash" TEXT PRIMARY KEY,
  "session_id" UUID NOT NULL REFERENCES "admin_sessions"("id") ON DELETE CASCADE,
  "used_at"    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "admin_session_used_tokens_session_id_idx" ON "admin_session_used_tokens" ("session_id");

-- Keep token hashes out of the SQL console (see 0012_sql_console_role.sql).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'betel_sql_console') THEN
    REVOKE ALL ON "admin_session_used_tokens" FROM betel_sql_console;
  END IF;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE WARNING 'could not revoke admin_session_used_tokens from betel_sql_console (insufficient privilege)';
END $$;
