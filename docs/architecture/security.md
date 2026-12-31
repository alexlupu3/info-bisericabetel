# Security

All REST paths below include the `/api` prefix under which every API route is registered (`packages/api/src/index.ts`). The remote MCP endpoint (`/mcp`), the short-link redirect (`/s/:code`), the event feeds (`/feed.xml`, `/:siteSlug/feed.xml`, `/serie/:slug/feed.xml`), the server-rendered series page (`/serie/:slug`), `/llms.txt`, `/uploads/*` (including the generated `/uploads/og/*`) and `/health` are outside that prefix. Environment variables are documented in [configuration.md](configuration.md).

## Security Baseline

### Authentication
- **Admin login:** `POST /api/auth/login` with email + password. Passwords are checked with `bcryptjs`. The response is an access JWT signed with `@fastify/jwt` (HS256, secret `JWT_SECRET`; the API refuses to start without it). It carries `sub`, `email`, `role` and `mustChangePassword` and expires after **15 minutes**. Login also sets a refresh-token cookie, so editors stay signed in (see "Admin sessions" below and [ADR-031](../decisions/ADR-031-admin-refresh-token-sessions.md)).
- **Access token storage:** the admin SPA stores the access token in `localStorage` (`betel-admin-token`) and sends it as `Authorization: Bearer <token>`. Admin routes read only the bearer header, so CSRF does not apply to them. Any XSS in the app origin could read the access token (valid for at most 15 minutes) but not the refresh cookie, which is httpOnly.
- **Admin sessions:** the refresh token is 32 random bytes (base64url, not a JWT) in the cookie `betel_refresh` (httpOnly, `SameSite=Strict`, `Path=/api/auth`, `Secure` when `PUBLIC_BASE_URL` is https). Only its SHA-256 hash is stored, in `admin_sessions` (migration `0018_admin_sessions.sql`). Idle expiry is 30 days (sliding), absolute maximum 90 days from login. `POST /api/auth/refresh` (60 requests per minute per IP) rotates the token and returns `{ token, user }` with the user re-read from the database, so role and `mustChangePassword` changes apply within 15 minutes; it answers 401 and clears the cookie when the session is invalid. The token just replaced stays acceptable for 60 s (concurrent tabs; access token only, no new cookie); every replaced token is kept hashed in `admin_session_used_tokens` (same migration) until the session ends, and presenting any of them again counts as reuse and deletes the session. `POST /api/auth/logout` revokes the cookie's session; the app signs out only once it succeeds. A wrong current password on `POST /api/auth/change-password` answers 400, so a 401 there always means an expired access token. Changing a password, and a super-admin password reset, revoke all of the user's sessions; deleting a user cascades. **Access tokens already issued stay valid until they expire (at most 15 minutes); there is no access-token denylist.** Expired sessions are purged on login. `POST /api/auth/login` accepts `session: false` to get an access token without a session (stdio MCP server, which logs in again on 401). Policy code: `packages/api/src/services/admin-session-policy.ts`, `admin-sessions.ts`.
- **Password storage:** bcrypt hashes with salt rounds 12, for all write paths (setup, user creation, reset, change password).
- **Password rule:** at least 8 characters and at most 72 bytes, because bcrypt ignores the rest. One check, `passwordProblem()` in `packages/shared/src/password.ts`, for setup, change password and `seed-admin`, in the app and the API.
- **Forced password change:** new users and reset users get `must_change_password = true`. The admin SPA then routes the user only to the change-password screen. This is enforced **client-side only**: the API does not reject other requests from a user whose token has `mustChangePassword: true`. `POST /api/auth/change-password` requires the current password and a new password that passes the password rule, and clears the flag.
- **First-admin bootstrap:** `POST /api/setup` creates a `super-admin` (same password rule) **only when the `users` table is empty**. Once any user exists it returns 409. It is unauthenticated by design. On a fresh deployment, whoever calls it first becomes super-admin, so run it immediately after the first deploy (or use the `seed-admin` script).
- **Remote MCP:** `/mcp` requires `Authorization: Bearer <MCP_SECRET>`. It is registered only when `MCP_SECRET` is set. Sessions live in memory and are bounded: closed after 30 minutes idle or 24 hours of age, at most 50 at a time (the least recently used is evicted). See [ADR-015](../decisions/ADR-015-remote-mcp-endpoint.md).
- **Stdio MCP:** uses a normal admin account (`BETEL_EMAIL` / `BETEL_PASSWORD`) through the login endpoint (with `session: false`, so no refresh session; it logs in again on 401). See [ADR-012](../decisions/ADR-012-mcp-server.md).

### Authorization
- **Roles:** `admin` and `super-admin` (stored in `users.role`; note the hyphen). Checks are per-route `preHandler`s after `app.authenticate` verifies the JWT.
- **admin or super-admin:** content (`/api/admin/content/*`), groups, media, short links (including `PATCH …/short-links/:shortLinkId` and `GET …/short-links/:shortLinkId/preview`), series (`/api/admin/series/*`, open to every admin role, FR-116) and the `seriesIds` field of content writes, analytics, and read-only listings of languages (`GET /api/admin/languages`) and UI translations (`GET /api/admin/translations`).
- **super-admin only:**
  - users: `/api/admin/users` list, create, delete, `POST /api/admin/users/:id/invite` and `POST /api/admin/users/:id/reset-password`
  - site edits: `PATCH /api/admin/sites/:slug` and the header photo, `PUT` / `DELETE /api/admin/sites/:slug/header-image`
  - language management: `POST/PATCH/DELETE /api/admin/languages[/:code]`
  - UI translation writes: `PUT /api/admin/translations`, `POST /api/admin/translations/generate`
  - audit log: `/api/admin/logs`
  - error logs: `/api/admin/error-logs`
  - SQL console: `POST /api/admin/sql` (see "SQL console" below)
- **Admin menu:** the admin sidebar shows a menu page only to roles whose route guard renders it (`packages/app/src/admin/navigation.ts` drives both); routes outside the menu, such as the legacy unlinked `/admin/groups` (ADR-002), are not linked and keep their own guard. It is presentation only and never replaces the API's role checks; the API may allow more than a page exposes (e.g. `admin` may read languages and UI translations, while the Traduceri page is super-admin only).
- **Public (no auth):** `GET /api/sites`, `GET /api/content`, `GET /api/series`, `GET /api/series/:slug`, `GET /api/languages`, `GET /api/translations`, `POST /api/events`, `POST /api/errors`, `POST /api/auth/login`, `POST /api/auth/refresh` and `POST /api/auth/logout` (the refresh cookie is the credential), `GET /api/auth/options`, `POST /api/auth/forgot-password`, `POST /api/auth/reset-password` and `/check` (the emailed token is the credential), `POST /api/setup`, `GET /s/:code`, `/uploads/*`, `/health`, `GET /robots.txt`, `GET /sitemap.xml`, `GET /feed.xml`, `GET /:siteSlug/feed.xml`, `GET /llms.txt` (published, non-expired items only, through the same `listPublicContent` gate as the hub; XML-escaped, no HTML), the server-rendered pages `GET /`, `GET /:siteSlug`, `GET /i/:itemId`, `GET /serie/:slug`, `GET /serie/:slug/feed.xml`, and `GET /api/content/:id` (visible items only — published and not expired, the same rule as `GET /api/content`; drafts and archived items return 404, deleted ones 410).
- **Series exposure:** the public series endpoints, the series page, its feed, the sitemap and `llms.txt` expose only published series and visible items (BR-067); draft series names never appear in public JSON, snapshots or feeds, and every item's public `series` list holds published slugs only. Site-exclusive items appear on a published series' page and feed with their site named, and on the page of a published series that features them (BR-006 exceptions); featured drafts and hidden items never appear publicly. Theme colours reach inline styles only after passing the `#rrggbb` check, with a database check as a second barrier, and the cover size reader opens only a plain file name directly under `/uploads/`. `POST /api/events` accepts `series_visit` only with `url` = `/serie/<valid-slug>`.

### Rate limiting
`@fastify/rate-limit` is registered with `global: false`, so only routes that opt in are limited:
- `POST /api/events`: 60 requests per minute per IP.
- `POST /api/errors`: 20 requests per minute per IP.
- `POST /api/auth/refresh`: 60 requests per minute per IP.
- `POST /api/auth/login`: 30 requests per 15 minutes per IP, plus the failed-login limit below.
- `POST /api/auth/change-password`: 10 requests per 15 minutes per IP.
- `POST /api/auth/forgot-password`: 5 requests per 15 minutes per IP.
- `POST /api/auth/reset-password` and `/check`: 10 requests per 15 minutes per IP each.
- `POST /api/setup`: 5 requests per 15 minutes per IP.
- `POST /api/admin/email/test`: 10 requests per hour per IP.
- `POST /api/admin/sql`: 30 requests per minute (plugin default key, per IP).
- `GET /feed.xml`, `GET /:siteSlug/feed.xml`, `GET /serie/:slug/feed.xml`, `GET /llms.txt`: 120 requests per minute per IP.
- `POST /mcp`: 120 requests per minute per IP (checked before the secret, so guessing is throttled too).

`POST /api/auth/logout` is **not** rate-limited.

- **Failed logins:** 5 per 15 minutes for the same IP and email (compared without case). Attempts are counted before the password is checked, so parallel guesses cannot slip through, and a correct password clears the count. While blocked, even a correct password gets 429 and bcrypt does not run. The key includes the IP, so a stranger elsewhere cannot lock an admin out; guessing one account from many addresses is slowed, not stopped. Code: `packages/api/src/services/attempt-limiter.ts`.
- **Visitor address:** behind a proxy, `req.ip` comes from `X-Forwarded-For`, counted from the right by `TRUST_PROXY_HOPS` ([configuration.md](configuration.md)), so an address the client sends itself is ignored. The request log's `remoteAddress` holds visitor addresses for the same reason.
- **Answer:** every 429 has the body `{ error, retryAfterSeconds }` and a `Retry-After` header; the admin sign-in pages show the wait in Romanian. Code: `packages/api/src/services/request-limits.ts`.
- **Equal timing:** login for an unknown email compares against a fixed dummy hash, so it takes as long as a wrong password.
- Counters live in memory and reset on restart, which is acceptable for a single container.

### CORS
`@fastify/cors` is registered with `{ origin: true }`, which reflects **any** request `Origin` back in `Access-Control-Allow-Origin` (credentials are not enabled). In production the SPA and API share one origin, so CORS is not needed at all. This configuration exists for local development convenience and is broader than necessary. Because admin requests authenticate with a bearer header rather than cookies, another site cannot ride an admin's session, but it can freely call the public endpoints from a browser. See [ADR-006](../decisions/ADR-006-single-container-deployment.md).

### Uploads
- `POST /api/admin/media` (admin or super-admin): at most 5 MB (`bodyLimit` and multipart `fileSize`), MIME type must start with `image/`, and the file is decoded by `sharp`, auto-rotated, resized to at most 1980 px wide and **re-encoded to WebP**. The original bytes are never stored or served, which strips metadata and neutralises polyglot or non-image payloads. Files are named `<uuid>.webp` and served statically from `/uploads/`.
- The remote MCP `upload_media` tool applies the same pipeline and the same 5 MB check (on the decoded bytes). Because the image arrives base64-encoded in JSON, `POST /mcp` sets a route-level `bodyLimit` of 8 MiB (bearer auth runs in a `preHandler`, after the body is parsed, so unauthenticated callers can also send bodies up to this size).
- `PUT /api/admin/sites/:slug/header-image` (super-admin only): the same 5 MB limit and `image/*` check; decoded and re-encoded by `sharp` into several sizes, so neither the original bytes nor EXIF data (including GPS position) are stored (FR-152).
- Any reverse proxy in front of the container must allow request bodies of at least 5 MB, or 8 MB for remote MCP uploads to `/mcp`.

### Sensitive data handling
- Stored personal data is limited to admin email addresses, password hashes and audit entries. Visitor analytics (`analytics_events`) record event type, site, item, URL and time, with no IP addresses or user identifiers. Frontend error logs (`error_logs`) store message, stack, URL, site and a `device` JSON blob supplied by the client.
- Temporary passwords (user creation and reset) are 16 hex characters (`randomBytes(8)`). They are returned once in the API response for out-of-band delivery and are never stored in plaintext or logged.
- Visitors' browsers contact Google Fonts directly (IP address exposure). See `integrations.md`.
- Server-rendered pages ([ADR-022](../decisions/ADR-022-server-side-head-injection-and-content-snapshot.md)) embed database text in HTML and JSON-LD. All text is HTML-escaped and JSON is serialised with `<`, `>`, `&`, U+2028/2029 escaped, so content can never break out of the `<script>` element. Markdown is rendered server-side as plain text only, and only `http(s)`, root-relative, `mailto:` and `tel:` URLs are emitted as links. The page cache is keyed by path only and holds no visitor data; only 200 responses are cached. `/i/:itemId` applies the same visibility rules as `GET /api/content`. `/admin` and `/admin/*` carry `X-Robots-Tag: noindex, nofollow`.

### Secret management
- The email service's API key is entered on `/admin/email` and stored encrypted (AES-256-GCM, `EMAIL_SETTINGS_KEY`). No endpoint returns it, only its last 4 characters; it is removed from error texts before they are logged or shown. The SQL console role has no access to `email_settings` and `account_tokens` and can only read `email_log`.
- Secrets (`JWT_SECRET`, `EMAIL_SETTINGS_KEY`, `DATABASE_URL` / database password, `MCP_SECRET`, `OPEN_ROUTER_API_KEY`, stdio MCP credentials) come from environment variables: CapRover app settings in production, `.env` locally. They must never be committed. See [configuration.md](configuration.md).
- Rotating `JWT_SECRET` invalidates every issued access token, but does **not** sign editors out: refresh tokens are random values checked against `admin_sessions`, not JWTs, so the app obtains new access tokens from the cookie. To end all admin sessions, delete the rows in `admin_sessions`. The stdio MCP server simply logs in again. Rotating `MCP_SECRET` disconnects all remote MCP clients. Both require a redeploy or restart.

## Super-Admin Password Reset (Implemented, 2026-03-21)

`POST /api/admin/users/:id/reset-password` lets a super-admin reset the password of any `admin`-role account.

**Authorization:** super-admin only. Super-admin accounts cannot be targeted: the endpoint returns HTTP 400 if the target's `role !== 'admin'`, which prevents one super-admin from taking over another. The exception is an account whose invitation is still pending: nobody uses it yet, and it needs a way in when email fails (BR-074).

**Password generation:** a 16-character hex temporary password (`randomBytes(8).toString('hex')`, the same method as user creation), hashed with bcryptjs (salt rounds 12). The plaintext is returned once (`{ tempPassword }`) for the super-admin to pass on out-of-band.

**Forced change:** `must_change_password` is set to `true` (enforced client-side, see above). All of the target's admin sessions are revoked, so the old password's devices are signed out once their access token expires (at most 15 minutes).

**Audit logging:** recorded with `action: 'reset_password'`, `entityType: 'user'`, `detail.targetEmail`.

**By email instead:** with `delivery: 'email'` the target gets a reset link (see "Account Links"); their password and sessions stay as they are until it is used. Temporary passwords are never emailed.

## SQL Console (Implemented, 2026-10-26, FR-049)

`POST /api/admin/sql` lets a super-admin run one SQL statement against the production database. Decision and alternatives: [ADR-018](../decisions/ADR-018-sql-console.md). Code: `packages/api/src/services/sql-console.ts` (validator and runner) and `packages/api/src/routes/admin/sql.ts`.

**Layers, in order:**
1. Super-admin `preHandler` and a rate limit of 30 requests per minute.
2. Structural validation: non-empty, at most 20,000 characters, no unterminated string, quoted identifier, dollar-quote or block comment, balanced parentheses, exactly one statement.
3. Dangerous-command filter, always on (the full list is in FR-049): schema, privilege, session and transaction-control statements, `COPY`, `DO`, file/process/config functions, UPDATE/DELETE without a WHERE at their own nesting level, and any data-changing statement that references `users`, `audit_log` or `_migrations`. It is a token-level denylist over SQL with comments and strings stripped (`pg_settings` is on the protected list, and all `lo_*` functions are blocked). It is defence in depth, **not a sandbox**: it cannot stop `WHERE true` or a clever read.
4. Execution in its own transaction after `SET LOCAL ROLE betel_sql_console`: a dedicated `NOLOGIN` role, created by migration `0012_sql_console_role.sql` and granted to the app's DB user. It has SELECT/INSERT/UPDATE/DELETE on all `public` tables and USAGE/SELECT on sequences (also by `ALTER DEFAULT PRIVILEGES` for future objects), no CREATE on schema `public`, read-only access to `users`, `audit_log` and `_migrations`, no access at all to `admin_sessions` and `admin_session_used_tokens` (refresh-token hashes; also in the validator's protected list), and no read access to `users.password_hash` (the column grant excludes it). PostgreSQL itself therefore denies writes to the protected tables, `pg_read_file`, `CREATE TABLE` and `setval`, even if the filter is bypassed. The transaction is `READ ONLY` unless the request sets `readOnly: false`, with `SET LOCAL statement_timeout` of 10 s. If the role is missing the endpoint returns 503 `kind: 'unavailable'` (see [deployment.md](deployment.md)).
5. Row cap enforced while fetching: SELECT/WITH/VALUES/TABLE run through `DECLARE ... NO SCROLL CURSOR` and `FETCH 501`; data-changing statements use a protocol-level cursor that stops at 501 rows; EXPLAIN/SHOW run directly. A truncated result reports `rowCount` 500 and the UI shows "500+".
6. Audit: `sql_query` (`entityType: 'sql'`, `entityId` null, `detail` = `{ query, readOnly }` with the complete query text, at most 20,000 characters) is written **before** execution and **fails closed**: if the insert fails the API returns 500 and the query is not run. Filter rejections log `sql_query_blocked` best effort with `detail` = `{ query, readOnly, reason }`. Execution failures are not logged separately.
7. UI: a warning modal (`role="alertdialog"`) before every run; the confirm button must be pressed twice within 5 seconds.

**The role is the primary boundary** for table and function privileges; the filter remains defence in depth and is not a sandbox. **Remaining escape path:** `session_user` is still the app's DB user, so `set_config('role', ...)`, `SET ROLE`, `RESET` or `UPDATE pg_settings` could switch back to the app role. Only the filter blocks these (and read-only transactions block the `pg_settings` update). Closing this needs a separate `LOGIN` role with its own connection pool (ADR-018 follow-up).

**Residual risks:** see the SQL console rows in "Known risks and incident concerns".

## Account Links (Implemented, 2026-12-23, FR-147, FR-148)

Reset and invitation links share one mechanism, `packages/api/src/services/account-links.ts` and the table `account_tokens` (BR-073).

- **Token:** 32 random bytes; only the SHA-256 is stored. Valid 1 hour (reset) or 7 days (invitation).
- **In the URL fragment** (`/admin/set-password#token=…`), which browsers do not send, so it stays out of the request log and the proxy's log. The page removes it from the address bar at once. It survives Brevo's link rewriting (checked 2026-12-23).
- **Opening a link uses nothing up**, so mail scanners do not consume it; only submitting the form does.
- **Use** is one transaction: delete the token, set the password, delete the user's other tokens and sessions. The delete decides between simultaneous uses, so only one succeeds. The browser's own session, whoever's it is, ends in the same transaction.
- **One at a time per user:** sign-ins, password changes and new links lock the user's row first (`lockUser` in `admin-sessions.ts`). A sign-in checked against the old password therefore gets no session after a change, a link cannot slip past one, and simultaneous resends leave one working link.
- **No account discovery:** `forgot-password` answers 202 before looking anything up. More than 3 reset emails an hour or 6 a day per account are silently not sent.
- **Invited accounts** hold a random password nobody knows until the link is used.
- **Audit:** `user.create`, `user.invite`, `user.password-reset-email` (sent by a super-admin) and `user.password-set` (link used).
- **What remains:** whoever controls the Brevo account or an admin's mailbox can reset that admin's password. Protect both with two-factor login. Brevo stores the messages, links included; short expiry and single use limit what an old one is worth.

## Compliance and Risk

### Regulatory considerations
The system processes very little personal data (admin accounts, anonymous analytics). The main GDPR-relevant points are the Google Fonts request from visitors' browsers and the free-form `device` and `url` fields in error logs. Self-hosting fonts would remove the former.

### Audit requirements
FR-023 requires every content and configuration change to be logged (who, what, when). `logAudit` (`packages/api/src/db/audit.ts`) writes to `audit_log` and never throws, so an audit failure is silently dropped rather than failing the request. The log is viewable by super-admins at `/api/admin/logs`.

Currently audited: `email.settings.update` and `email.test`; content create, update, publish, archive, delete, restore, permanent-delete and duplicate; content and group translation upsert and delete; `group.delete`; language create, update and delete; `translation.bulk-upsert`; `translation.ai-generate`; `reset_password`, `user.create`, `user.invite`, `user.password-reset-email` and `user.password-set`; `sql_query` and `sql_query_blocked` (SQL console); `short-link.create` and `short-link.delete` (all paths: admin UI, REST, MCP; `detail.via` is `admin` or `mcp`); `series.create`, `series.update`, `series.publish`, `series.unpublish`, `series.delete`, `series.translation.upsert` and `series.translation.delete`; and `media.upload` (remote MCP only). Writes through the remote MCP endpoint are attributed to `mcp@betel` with no user ID.

Permanent delete purges an item's history by design: `DELETE /api/admin/content/:id/permanent` deletes every audit entry with that `entity_id` (and the item's analytics events) before writing a single `content.permanent-delete` entry, which records who removed the item and when. `audit_log` is therefore not append-only for permanently deleted items; this is intended (repository owner decision, 2026-10-17). See [content-model.md](../domain/content-model.md).

The SQL console is the exception to the best-effort rule: `sql_query` is written before the query runs and fails closed (see "SQL console").

**Not audited (gaps against FR-023):** group create, update and reorder; content reordering; admin user delete; site edits, including the header photo; media upload and delete through the admin UI.

### Known risks and incident concerns
| Risk | Impact | Mitigation / follow-up |
|---|---|---|
| CORS reflects any origin | Broader than needed; no direct admin exposure because auth is header-based | Restrict to the app's own origin, or disable CORS in production |
| Access JWT in `localStorage` (15 min), no access-token denylist | A stolen access token, or a deleted user's, works for up to 15 minutes; XSS can read it | Short lifetime; sessions are revocable (refresh cookie is httpOnly, rotated, reuse-detected); keep XSS surface minimal |
| `mustChangePassword` enforced only in the SPA | A user with a temporary password can call the API directly | Reject non-change-password requests in `authenticate` when the flag is set |
| `DELETE /api/admin/users/:id` has no self-delete or last-super-admin guard | Accidental lock-out | Add guards |
| `MCP_SECRET` is one shared, full-access, non-expiring token (compared in constant time; `POST /mcp` rate-limited to 120/min/IP) | Leaked secret grants card, series and media write access | Use a long random value, rotate on suspicion, and move to the planned API key layer |
| `POST /api/setup` is unauthenticated until the first user exists | Takeover of a fresh deployment | Create the first super-admin immediately after the first deploy |
| SQL console shares the app's connection pool and `session_user`; it drops to `betel_sql_console` with `SET LOCAL ROLE` | A filter bypass that switches role back (`set_config('role', ...)`, `SET ROLE`, `RESET`, `UPDATE pg_settings`) regains the app's rights | Filter blocks these; use a separate `LOGIN` role and pool (ADR-018 follow-up) |
| SQL console bypasses API business rules (soft-delete, group-delete cascade, translation jobs, FR-035) | Data written through it can violate domain rules | Prefer admin pages; use writes sparingly |
| SQL console and `users.password_hash` | Mitigated: the console role has no column grant on `password_hash`; the residual role-switch path above could still reach it | Role grant; every run is audited |
| Crawler UA spoofing on `/s/:code` | Reveals the content item's title/description/image (already public once published; drafts exposed only to someone holding the code) | Accepted; no privileged data; `?preview=1` makes the same page reachable by design |
| On-demand JPEG generation at `/uploads/og/:name` | CPU per distinct image, once | Strict name pattern; media derivatives only for existing uploads; brand derivatives only for colours in use (a site accent or the neutral `#e6e6ea`), other colours 404; one in-flight job per name, persisted result; 120 requests/min per IP |
| Audit gaps (see above) and silent audit failures | Incomplete forensic trail | Extend `logAudit` coverage |
