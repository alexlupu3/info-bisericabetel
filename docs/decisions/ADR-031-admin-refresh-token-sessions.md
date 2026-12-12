# ADR-031: Admin sessions with a short-lived access JWT and a rotating refresh-token cookie

- **Status:** Accepted
- **Date:** 2026-12-13
- **Supersedes:** the "single 8-hour JWT, no refresh, no revocation" admin login described in `docs/architecture/security.md` (no earlier ADR covered it)
- **Related:** [ADR-012](ADR-012-mcp-server.md) (stdio MCP re-logs in on 401), [ADR-018](ADR-018-sql-console.md) (protected tables)
- **Implements:** FR-130

## Context
Admin login returned one HS256 JWT valid for 8 hours, kept in `localStorage`, with no refresh and no server-side revocation. Editors had to sign in roughly every day. A token also stayed valid after a password change, a reset or the deletion of the user. Separately, any error from `GET /api/auth/me` (network failure, deploy, 5xx) deleted the stored token and logged the editor out.

Forces: editors should stay signed in for weeks on their own devices; a stolen credential must be revocable; the app and API share one origin; there is no email service and no API-key layer yet.

## Options Considered
1. **Lengthen the JWT (for example 30 days).** Trivial, but a stolen token stays usable for that long and still cannot be revoked.
2. **Long-lived JWT plus a denylist or token version on `users`.** Revocable, but every request needs a lookup and tokens still live in `localStorage`.
3. **Short access JWT plus a rotating, server-stored refresh token in an httpOnly cookie (chosen).** Revocable per session, the long-lived secret is not readable by scripts, and requests keep the existing stateless bearer check. Costs one table and a refresh endpoint.
4. **Server-side session cookie for everything.** Would replace the bearer scheme used by the app, the stdio MCP server and the rest of the API; larger change and brings CSRF into scope for all admin routes.

## Decision
- **Access token:** the same JWT as before (claims `sub`, `email`, `role`, `mustChangePassword`; `JWT_SECRET`), now valid **15 minutes** (`ACCESS_TOKEN_TTL` in `packages/api/src/services/admin-session-policy.ts`). It is still kept in `localStorage` (`betel-admin-token`) and sent as `Authorization: Bearer`. Every refresh re-reads the user, so a changed role or `mustChangePassword` applies within 15 minutes.
- **Refresh token:** 32 random bytes, base64url, in the cookie `betel_refresh` (httpOnly, `SameSite=Strict`, `Path=/api/auth`, `Secure` when `PUBLIC_BASE_URL` is https). Only its SHA-256 hash is stored, in the new table `admin_sessions`.
- **Lifetime:** sliding idle expiry of **30 days**, absolute maximum **90 days** from login. The token is rotated on every `POST /api/auth/refresh`.
- **Concurrent tabs:** the token just replaced is accepted for 60 seconds and yields an access token without a new cookie. Every replaced token is kept (hashed, in `admin_session_used_tokens`) until its session ends; presenting any of them later, however many rotations ago it was replaced, is treated as reuse (possible theft) and deletes the session. Rotation is conditional on the old hash, so two simultaneous refreshes cannot both rotate.
- **Endpoints:** `POST /api/auth/refresh` (60 requests/minute per IP; returns `{ token, user }`; 401 and cookie cleared when invalid), `POST /api/auth/logout` (revokes the cookie's session, 204). `POST /api/auth/login` now also sets the cookie; the optional body field `session: false` skips creating a session (used by the stdio MCP server, which logs in again on 401, see ADR-012). Expired sessions are purged opportunistically on login.
- **Revocation:** logout revokes that session; `POST /api/auth/change-password` and the super-admin password reset revoke all of the user's sessions; deleting a user cascades. Access tokens already issued stay valid for up to 15 minutes; there is no access-token denylist.
- **Client:** `authFetch` adds the bearer token and, on a 401, runs one de-duplicated refresh and retries (login, refresh and logout excluded; change-password answers 400, not 401, for a wrong current password, so an expired token on that form is refreshed too). If the refresh is refused it clears the token and fires `betel-auth-expired`, which shows the login page. With no stored access token the app tries the cookie at startup. Only a 401 from `/api/auth/me` logs the user out; any other failure shows an "offline" screen (`data-testid="auth-offline"`, "Reîncearcă") and keeps the session. Logout signs out only after the server confirms the revocation; if `POST /api/auth/logout` fails, a toast says the session is still active and the user stays signed in to retry. After a password change the server has already revoked the sessions, so the app signs out locally.
- **SQL console:** `admin_sessions` is in `PROTECTED_TABLES` and the migration revokes all privileges on it from `betel_sql_console`.
- No new environment variables.

## Implementation
- Policy (pure, unit-tested): `packages/api/src/services/admin-session-policy.ts`; database operations: `packages/api/src/services/admin-sessions.ts`; routes: `packages/api/src/routes/auth.ts`; `@fastify/cookie` registered in `packages/api/src/index.ts`.
- Schema: migration `0017_admin_sessions.sql`, table `admin_sessions` (`user_id` FK `ON DELETE CASCADE`, `token_hash` unique, `previous_token_hash`, `rotated_at`, `user_agent`, `created_at`, `last_used_at`, `expires_at`); migration `0018_admin_session_used_tokens.sql`, table `admin_session_used_tokens` (`token_hash` PK, `session_id` FK `ON DELETE CASCADE`, `used_at`). Both are revoked from the SQL console role.
- App: `packages/app/src/admin/api/client.ts`, `context/AuthContext.tsx`, `AdminApp.tsx`.
- Tests: `packages/api/src/services/admin-session-policy.test.ts`, `cypress/e2e/admin-session.cy.ts`. The routes and SQL are not covered by automated tests.

## Consequences
- Editors stay signed in for up to 30 idle days (90 days at most) and survive deploys and flaky networks.
- Stolen sessions can be revoked, and a changed password signs out every device. Reuse of a rotated token is detected.
- A leaked access token still works for up to 15 minutes, and role changes take up to 15 minutes to apply.
- The long-lived secret is out of reach of scripts, but the access token remains in `localStorage` (XSS can read it). The cookie is `SameSite=Strict` and scoped to `/api/auth`, so CSRF against other admin routes does not apply; a cross-site call to `/api/auth/logout` can at most end a session.
- Rotating `JWT_SECRET` no longer signs editors out: access tokens become invalid and are re-issued from the refresh cookie. To force everyone out, delete the rows in `admin_sessions`.
- `POST /api/auth/login` is still not rate limited and `mustChangePassword` is still enforced only in the SPA (see `docs/architecture/security.md`).
- No UI lists or revokes a user's other sessions; follow-up if needed.
