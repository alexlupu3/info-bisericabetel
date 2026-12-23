# Spec 16 — Account emails and login protection

**Status: login protection (part A, FR-149) and the email connector (part B, FR-145, FR-146) shipped 2026-12-23. Reset links and invitations (part C) are next; every product question is decided (section 11).** FR-145 – FR-149, BR-073 – BR-075, ADR-037. Replaces the planned FR-030 and FR-031.

## 1. Summary

The app cannot send email. A super-admin passes temporary passwords on by hand, and a super-admin who forgets their password has no way back in through the app. This spec adds:

- **Email connector:** a super-admin sets up the email service on a new admin page, tests it and turns it on.
- **Password reset:** "Ai uitat parola?" on the login page sends a link to choose a new password.
- **Invitations:** a new admin gets a link and chooses their own password. Nobody else ever sees it.
- **Login protection:** limits on password guessing, and a fix for the existing limits, which treat all visitors as one.

Login protection does not need email and ships first.

## 2. Goals / Non-goals

**Goals**
- Email is set up, tested, replaced and turned off without a deploy.
- With email off or failing, account management still works as it does today.
- The email service can be replaced by writing one adapter.
- Nobody can use the reset form to find out who has an account, or to flood someone's inbox.

**Non-goals**
- Statistics emails, "someone edited your content", newsletters, or any email to the public.
- Public sign-up. Accounts are created by a super-admin only.
- Editing email texts in the admin, languages other than Romanian, attachments.
- Bounce webhooks, a job queue or a scheduler.
- Two-factor login, "your password was changed" notices, changing an account's email address.
- Enforcing `mustChangePassword` in the API, CORS, and guards on deleting users. They stay in `security.md` → "Known risks".

## 3. Current state

Written before login protection shipped: the rows on login limits, setup limits, visitor IP and password length are fixed. The case-sensitive email match remains (task C1).

| Area | Today | Where |
|---|---|---|
| Create account | Returns a 16-character temporary password, shown once. Any `role` string is accepted; a duplicate email ends in a 500 | `packages/api/src/routes/admin/users.ts` |
| Reset by super-admin | Same, for `admin` accounts only; ends the user's sessions | same |
| Forgotten password | No flow | `packages/app/src/admin/pages/LoginPage.tsx` |
| Login | No limit. Email match is case-sensitive. An unknown email answers faster than a wrong password, because bcrypt is skipped | `packages/api/src/routes/auth.ts` |
| Setup | No limit | `packages/api/src/routes/setup.ts` |
| Visitor IP | Fastify runs without `trustProxy`, so behind CapRover `req.ip` is the proxy's address. Every "per IP" limit is shared by all visitors, and short-link clicks from different people within 10 minutes count once | `packages/api/src/index.ts`, `routes/short-links.ts` (`clickDedup`) |
| Password length | Minimum 8. bcrypt ignores everything after 72 bytes, without a warning | `auth.ts`, `setup.ts` |
| Settings storage | None. Spec 01 plans a generic `app_settings` table | `packages/api/src/db/schema.ts` |
| SQL console | Its role can read and write **every new table by default** | migration `0012_sql_console_role.sql` |
| Existing plan | Resend, key in an environment variable. HTTPS API, because the VPS restricts ports 25 and 587 | `docs/architecture/integrations.md` |

## 4. User flows

**Super-admin, setup.** Opens "Email" in the menu, pastes the API key, fills in the sender and saves. "Trimite email de test" sends a message to their own address. Once that succeeds they turn on "Trimite emailuri".

**Super-admin, invitation.** On "Utilizatori", enters an email and a role and presses "Trimite invitația". The new row shows "invitație trimisă" until the person sets a password. "Retrimite invitația" sends a fresh link.

**New admin.** Opens the link, sees their email address, chooses a password and is taken to the login page.

**Forgotten password.** Presses "Ai uitat parola?" and enters an email. The page always answers: "Dacă există un cont cu această adresă, vei primi un email în câteva minute."

**Expired or used link.** The page says so before anything is typed, and offers "Cere un link nou" (reset) or "Cere o invitație nouă de la un administrator" (invitation).

**Email off or failing.** Creating or resetting an account offers a temporary password, as today. The login page hides "Ai uitat parola?" while email is off.

**Too many attempts.** The login page says: "Prea multe încercări. Încearcă din nou peste N minute."

## 5. Requirements

**FR-145 — Email connector**
1. A super-admin page `/admin/email` holds: API key, sender name, sender address, optional reply-to address, and an on/off switch.
2. The key is stored encrypted. After saving, no endpoint returns it; the page shows only its last 4 characters.
3. A test email goes only to the signed-in super-admin's own address.
4. Email can be turned on only after a successful test with the current key and sender. Changing either one turns it off until the next successful test.
5. Without the encryption key in the environment, the page explains what is missing and nothing can be saved.
6. Changes are audited (`email.settings.update`, `email.test`) without the key.

**FR-146 — Sending**
1. Every message has an HTML and a plain-text version, with no remote images of ours. Brevo adds its own open and click tracking (section 6.2).
2. A failure is recorded with a reason a super-admin can act on, shown in Romanian.
3. The page lists the last 50 messages: time, type, recipient, status, reason. Message bodies and links are never stored or logged.
4. Log rows are deleted after 90 days.

**FR-147 — Self-service password reset** (replaces FR-031)
1. Works for every role, including `super-admin`.
2. The response is the same, in content and timing, whether or not the account exists.
3. The link works once and expires after 1 hour.
4. Setting the password ends all of the user's sessions and cancels their other links. The user then logs in normally.
5. The old password keeps working until a new one is set, so a stranger's request changes nothing.

**FR-148 — Invitations** (replaces FR-030)
1. With email on, creating an account sends an invitation link, valid for 7 days. No temporary password is created or shown.
2. If sending fails, the account stays and the page offers "Retrimite invitația" and "Generează parolă temporară".
3. A super-admin resetting an `admin` account chooses between "Trimite link de resetare" and "Generează parolă temporară". Only the second one blocks the old password and ends sessions at once; the dialog says so.
4. The role must be `admin` or `super-admin`. An existing email gives a clear error.

**FR-149 — Request limits**
1. Limits count each visitor separately behind the production proxy, and a client cannot escape them by sending its own `X-Forwarded-For`.
2. Sign-in and account endpoints are limited as in section 6.6.
3. Failed logins are also limited per visitor and account together. A stranger elsewhere cannot lock an admin out.
4. Login takes about the same time for an unknown email as for a wrong password.
5. The app shows a Romanian message with the waiting time.

**Business rules**
- **BR-073:** Account links are single-use, expire, and are stored only as a hash. Any password change cancels all of that user's outstanding links.
- **BR-074:** Account management never depends on email. Whenever an email cannot be sent, a super-admin can still issue a temporary password.
- **BR-075:** Emails are compared without regard to upper or lower case and stored in lower case.

## 6. Design

### 6.1 Provider

`services/email/provider.ts`:

```ts
export type EmailErrorKind =
  | 'invalid_key' | 'ip_blocked' | 'sender_not_verified' | 'quota' | 'rate_limited' | 'rejected' | 'unavailable'

export interface EmailMessage {
  from: { name: string; email: string }
  replyTo?: string
  to: string
  subject: string
  html: string
  text: string
}

export type SendResult =
  | { ok: true; providerId: string }
  | { ok: false; kind: EmailErrorKind; detail: string }

export interface EmailProvider {
  send(message: EmailMessage, apiKey: string): Promise<SendResult>
}
```

The only adapter is **Brevo** (decided 2026-12-23), called with `fetch`; no SDK.

- **Request:** `POST https://api.brevo.com/v3/smtp/email`, header `api-key`, body `sender { name, email }`, `to [{ email }]`, `replyTo { email }`, `subject`, `htmlContent`, `textContent`, `tags [kind]`. Success is 201 with `{ messageId }` ([reference](https://developers.brevo.com/reference/sendtransacemail)).
- **Account:** the church's existing Brevo account, which already sends the newsletter from `newsletter@bisericabetel.com`. `bisericabetel.com` has its Brevo code, both DKIM records and a DMARC record in public DNS (checked 2026-12-23).
- **Quota:** the account is on a paid plan, so the free plan's 300 emails a day does not apply. Account emails may still share the plan's allowance with the newsletter. If it runs out, `quota` failures appear in the log and temporary passwords still work (BR-074).
- **Errors** have the shape `{ code, message }`. Map 429 → `rate_limited`; the credit codes (`not_enough_credits`) → `quota`; authentication codes (`unauthorized`, `api-key not found`) → `invalid_key`; other 4xx → `rejected`; 5xx, timeout and network errors → `unavailable`.
- **Server IP:** Brevo can [block unknown IPs](https://developers.brevo.com/docs/ip-security) even when the key is valid → `ip_blocked`.
- **Sender check:** the test first reads the domain list ([`get-domains`](https://developers.brevo.com/reference/get-domains)) and reports `sender_not_verified` unless the sender's domain has `authenticated: true`. An accepted test message alone does not prove the domain is set up.

**Confirm with real calls before writing the adapter (task B0)**, because the documentation we read does not settle it:
1. The status and code for an invalid key, a blocked IP and a used-up quota.
2. Whether `htmlContent` and `textContent` can be sent together. One page says to pick a single body type. If not, send HTML only and drop the plain-text rule in FR-146.
3. What Brevo does to links (section 6.2).

**Task B0 results so far (2026-12-23, real calls):**
- Invalid key: 401 `{ "code": "unauthorized", "message": "Key not found" }`.
- Unknown server IP: also 401 `unauthorized`, on `POST /smtp/email`. Only the message differs ("unrecognised IP address …"), so `ip_blocked` has to be told apart by its text.
- Keys can be restricted. One without account access gets 403 `permission_denied` from `/senders/domains`, so the sender check above needs a key with that permission, or must be skipped with a notice.
- HTML and text can be sent together.
- A message from a domain that is not in the account is also accepted with 201, so the domain check matters.
- A key without account access skips the domain check, with a notice on the page (decided 2026-12-23).
- Still open: the answer when the quota is used up (mapped from the documentation), and whether `#token=` survives the link rewriting.

### 6.2 Sending service

`services/email/index.ts` exposes `isEmailReady()` and `sendEmail({ kind, userId, to, content })`:

- "Ready" means enabled, tested, and the key can be decrypted.
- Timeout 10 s per attempt. One retry for `unavailable` and `rate_limited`, after 1 second. A retry after a timeout may deliver the message twice, which is harmless: both hold the same link.
- Writes one `email_log` row when the send ends. `detail` is cut to 300 characters, with the API key and any `#token=` value removed first.
- Never throws. Callers get a `SendResult`.
- Settings are read from the database on each send. Volume is tiny, so there is no cache.
- Each send also deletes log rows older than 90 days and expired tokens, as login already does for sessions.

`services/email/templates.ts` holds pure functions returning `{ subject, html, text }`. Every inserted value is HTML-escaped.

**Link rewriting.** Brevo replaces links with its own tracking address. Its community forum says only [Enterprise customers](https://community.brevo.com/t/no-way-to-disable-by-option-tracking-in-transactional-e-mail/201?page=2) can turn this off (post from 2024). So:

- Ask Brevo support to turn click tracking off for the account. Nothing below depends on their answer.
- Turn on anonymous tracking in the Brevo settings if it can be limited to transactional email, so opens and clicks are not tied to a person without losing newsletter statistics.
- The email also shows the real address as plain text, not as a link, so people can check it or copy it.
- **The token must survive the redirect.** Task B0 sends a link with `#token=…` and clicks it in Gmail, Outlook and Apple Mail. If the fragment is lost, use `?token=…` instead, strip the query string of `/admin/set-password` from Fastify's request log, and send `Referrer-Policy: no-referrer` on that page. The token then appears in CapRover's nginx log, which single use and short expiry make acceptable.

### 6.3 Data model

One migration, next free number at merge (provisional `0020`, after spec 15's `0019`; spec 01 also takes the next free one).

```sql
-- Email connector: at most one row.
CREATE TABLE IF NOT EXISTS email_settings (
  id             SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  provider       TEXT NOT NULL DEFAULT 'brevo',
  api_key_cipher TEXT,
  api_key_hint   TEXT,                          -- last 4 characters
  from_name      TEXT NOT NULL DEFAULT '',
  from_email     TEXT NOT NULL DEFAULT '',
  reply_to       TEXT,
  enabled        BOOLEAN NOT NULL DEFAULT false,
  tested_at      TIMESTAMPTZ,                   -- cleared when key or sender changes
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Reset and invitation links. Only the SHA-256 of the token is stored.
CREATE TABLE IF NOT EXISTS account_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose    TEXT NOT NULL CHECK (purpose IN ('reset', 'invite')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS account_tokens_user_id_idx ON account_tokens (user_id);

CREATE TABLE IF NOT EXISTS email_log (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind        TEXT NOT NULL,                    -- 'test' | 'reset' | 'invite'
  user_id     UUID REFERENCES users(id) ON DELETE SET NULL,
  recipient   TEXT NOT NULL,
  status      TEXT NOT NULL CHECK (status IN ('sent', 'failed')),
  error_kind  TEXT,
  detail      TEXT,
  provider_id TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS email_log_created_idx ON email_log (created_at);

ALTER TABLE users ADD COLUMN IF NOT EXISTS invite_pending BOOLEAN NOT NULL DEFAULT false;
```

The same migration must take the console's default rights away, as `0018_admin_sessions.sql` does: `REVOKE ALL` on `email_settings` and `account_tokens` from `betel_sql_console`; for `email_log`, revoke all and grant `SELECT`; grant `SELECT (invite_pending)` on `users`. Add the three tables to `PROTECTED_TABLES` in `services/sql-console.ts`.

`email_settings` is its own table rather than a key in spec 01's `app_settings`, because that table stays readable in the SQL console.

### 6.4 Key encryption

- `EMAIL_SETTINGS_KEY`: 32 random bytes, base64 (`openssl rand -base64 32`). Optional; if set but malformed, startup fails.
- AES-256-GCM with a random 12-byte IV per save, stored as `v1.<iv>.<tag>.<ciphertext>` (`services/secret-box.ts`, pure).
- **Separate from `JWT_SECRET`**, so rotating that one does not break email.
- **A different value per environment.** `pnpm seed:dev` and `pnpm seed:staging` copy the live database, settings row included. With a different key the copy cannot be decrypted, so a local environment cannot email real admins. The page then says "Cheia salvată nu poate fi citită. Introdu-o din nou."
- `docker-compose.staging.yml` passes only `STAGING_EMAIL_SETTINGS_KEY`, like the other production keys.

### 6.5 Account links

- Token: 32 random bytes, base64url. Reuse the generator and hash from `admin-session-policy.ts`, moved to a shared helper.
- Link: `absoluteUrl('/admin/set-password') + '#token=…'`. **The token is in the fragment**, which browsers do not send, so it stays out of server and proxy logs. The page reads it once and removes it from the address bar immediately. Section 6.2 has the fallback if Brevo's redirect drops the fragment.
- **Opening a link changes nothing.** Only submitting the form uses the token, so mail scanners that open links do not consume it.
- Using a token, in one transaction: `DELETE … WHERE token_hash = $1 AND expires_at > now() RETURNING user_id`; set the password; clear `must_change_password` and `invite_pending`; delete the user's other tokens and sessions. The delete makes a second, simultaneous use fail.
- A self-service request does **not** cancel earlier links, otherwise a stranger could keep breaking them. A resend by a super-admin does.
- "Change password" and temporary passwords also delete the user's tokens (BR-073) and clear `invite_pending`.
- An invited user has a random, unknown password hash, so login fails until the link is used.
- `/admin/set-password` renders above the signed-in check in `AdminApp.tsx`, so the link also works in a browser where someone else is logged in. Success signs that browser out locally.

### 6.6 Request limits

**Visitor address.** New `TRUST_PROXY_HOPS`, passed to Fastify's `trustProxy` as a number. Default 1 when `NODE_ENV=production`, otherwise 0; the staging compose file sets 0, because nothing sits in front of it. With one hop Fastify takes the address CapRover's nginx appended, so a value sent by the client is ignored. If a CDN is ever added in front, this must become 2.

**Per visitor**, with `@fastify/rate-limit`:

| Endpoint | Limit |
|---|---|
| `POST /api/auth/login` | 30 / 15 min |
| `POST /api/auth/forgot-password` | 5 / 15 min |
| `POST /api/auth/reset-password` and `/check` | 10 / 15 min each |
| `POST /api/auth/change-password` | 10 / 15 min |
| `POST /api/setup` | 5 / 15 min |
| `POST /api/admin/email/test` | 10 / hour |

**Failed logins:** 5 per 15 minutes for the same visitor and email. A correct password clears the count. While blocked, even a correct password gets 429 and bcrypt does not run. Implemented as `services/attempt-limiter.ts`: in memory, injected clock, at most 10,000 entries with the oldest dropped first.

**Reset emails:** at most 3 per hour and 6 per day per account, counted from `email_log`. Beyond that the response stays the same and nothing is sent.

Counters live in memory and reset on restart, which is acceptable for a single container. Guessing one account from many addresses is slowed but not stopped; blocking the account itself would let anyone lock an admin out.

All 429 responses have the body `{ error, retryAfterSeconds }` and a `Retry-After` header. The stdio MCP server logs in about four times an hour and stays far below the limit.

**Equal timing.** Login for an unknown email compares against a fixed dummy hash. `forgot-password` answers before it looks anything up.

### 6.7 API

| Method and path | Who | Body → result |
|---|---|---|
| `GET /api/auth/options` | public | → `{ passwordReset: boolean }`, `no-store` |
| `POST /api/auth/forgot-password` | public | `{ email }` → always 202 `{ ok: true }` |
| `POST /api/auth/reset-password/check` | public | `{ token }` → `{ email, purpose }` or 400 `invalid_token` |
| `POST /api/auth/reset-password` | public | `{ token, password }` → 204, or 400 `invalid_token` / `invalid_password` |
| `GET /api/admin/email/settings` | super-admin | → settings without the key, plus `encryptionReady`, `keyReadable`, `apiKeyHint` |
| `PUT /api/admin/email/settings` | super-admin | fields; `apiKey` left out = keep, `null` = delete. 409 when `enabled` is asked for without a valid test |
| `POST /api/admin/email/test` | super-admin | → `{ ok }` or `{ ok: false, kind, detail }` |
| `GET /api/admin/email/log` | super-admin | → last 50 rows |
| `POST /api/admin/users` | super-admin | adds `delivery: 'email' \| 'temp_password'` → user plus `emailSent` or `tempPassword` |
| `POST /api/admin/users/:id/invite` | super-admin | → `{ emailSent, kind? }`; 409 unless the invitation is pending |
| `POST /api/admin/users/:id/reset-password` | super-admin | adds `delivery`, same results as create |

- `delivery` defaults to `temp_password`, so existing callers behave as before. `email` while email is not ready → 409, nothing created.
- One shared password check for the four places where someone chooses one (setup, change password, account link, `seed-admin` script): 8 characters minimum, 72 **bytes** maximum.
- Email is trimmed and lower-cased when written. Lookups try the exact value first, then ignore case, and only if exactly one account matches. No unique index on `lower(email)`: existing duplicates would stop the app from starting.
- New audit actions: `user.create`, `user.invite`, `user.password-reset-email`, `user.password-set`.
- Request and response types go in `packages/shared`.

### 6.8 Admin UI

Load the `frontend-design` skill first. Use `Switch` from `src/ui/`.

- **`EmailPage`:** menu item `email`, label "Email", in "Administrare", super-admin only. Sections: service, sender, test and switch, recent messages. The key field is `type="password"` with `autocomplete="off"` and shows "•••• 1a2b" as a placeholder. Uses the unsaved-changes guard.
- **`UsersPage`:** button label follows the delivery mode; badge "invitație trimisă" when `invitePending`, otherwise "parolă temp" as today.
- **`ForgotPasswordPage`, `SetPasswordPage`:** same layout as the login page. Set `autocomplete="new-password"`, and include the email as a read-only `autocomplete="username"` field so password managers save the right account.
- **`LoginPage`:** add the link; translate the remaining English texts ("Password", "Invalid credentials"); choose messages by status, not by server text.

| Reason | Text |
|---|---|
| `invalid_key` | Cheia API nu este validă sau a fost dezactivată. |
| `ip_blocked` | Furnizorul blochează adresa IP a serverului. Autorizeaz-o în contul Brevo. |
| `sender_not_verified` | Domeniul expeditorului nu este verificat la furnizor. |
| `quota` | Limita de emailuri a contului Brevo a fost atinsă. |
| `rate_limited`, `unavailable` | Furnizorul nu răspunde momentan. Încearcă din nou. |
| `rejected` | Furnizorul a refuzat mesajul. |

### 6.9 Email texts

**Reset.** Subject: "Resetează parola pentru Betel Admin"
> Am primit o cerere de resetare a parolei pentru contul {email}. Alege o parolă nouă: [Resetează parola]. Linkul este valabil o oră și poate fi folosit o singură dată. Dacă nu ai cerut tu resetarea, ignoră acest email; parola ta rămâne neschimbată.

**Invitation.** Subject: "Invitație în Betel Admin"
> Ți-a fost creat un cont de administrator cu adresa {email}. Alege-ți parola: [Activează contul]. Linkul este valabil 7 zile și poate fi folosit o singură dată. Dacă nu te așteptai la această invitație, ignoră acest email.

**Test.** Subject: "Test: emailurile funcționează"
> Acesta este un email de test trimis din Betel Admin.

The full address also appears under each button as plain text (section 6.2).

### 6.10 Security and privacy

- A leaked database dump exposes neither the API key nor working links.
- Anyone who controls the email service account or an admin's mailbox can reset that admin's password. This is inherent to reset by email. Protect both with two-factor login, and use a Brevo key made only for this app, so it can be revoked on its own.
- Brevo becomes a processor of admin email addresses, sees clicks on links, and stores message contents, links included (we found no stated retention period). Short expiry and single use limit what an old message is worth.
- An access token issued before a reset works for up to 15 more minutes (existing risk, ADR-031).

## 7. Contracts

- **Provides:** `sendEmail()` and the provider interface, for later statistics and edit notices; `TRUST_PROXY_HOPS`; `attempt-limiter.ts`.
- **Spec 01:** its per-IP limits on push subscriptions rely on the proxy fix here. No shared tables.
- **Spec 14** (admin look): no shared pages.
- **`navigation.ts`:** one more item; spec 01 also adds one.

## 8. Rollout

1. **PR 1, login protection.** Before deploying, confirm that CapRover's nginx is still the only proxy in front of the app. On 2026-12-23 it was: the DNS is on Cloudflare, but `info.bisericabetel.com` points straight at the server. Turning on Cloudflare's proxy for it later requires `TRUST_PROXY_HOPS=2`. Afterwards, check that the request log's `remoteAddress` shows visitor addresses rather than one internal one.
   - **Expected side effect:** short-link click counts may rise, because different people are no longer merged. Note the deploy date for anyone comparing statistics.
2. **PR 2, connector.** Set `EMAIL_SETTINGS_KEY` in CapRover. In the existing Brevo account: check that the domain shows as authenticated and that transactional email is active, add the sender, authorize the server's IP under Settings → Security → Authorized IPs, and create a key for this app only. Before turning on anonymous tracking, check whether it also removes the newsletter's statistics; if it does, leave it off. Paste the key on the page and send a test.
3. **PR 3, reset and invitations.** Invisible until email is turned on.

No DNS change is expected. The domain's own mail runs on Google, so leave its existing records alone.

**Rollback:** turning email off restores today's behaviour. People with a pending invitation then need a temporary password. The migration only adds, so older code runs on it.

## 9. Testing

**Unit (`pnpm test:unit`)**
- `secret-box`: round trip, wrong key, altered ciphertext, malformed key.
- `attempt-limiter`: window end, clearing on success, separate visitors, size limit.
- Brevo adapter with a fake `fetch`: each error kind, timeout, one retry, domain not authenticated.
- Templates: escaping, link present in both versions. Log redaction of key and token.
- Password check: 72-byte limit with diacritics. `TRUST_PROXY_HOPS` parsing.
- Proxy, with a Fastify instance and `inject`: two forwarded addresses are counted separately; a forged first `X-Forwarded-For` entry changes nothing.

**Cypress (API stubbed)**
- `admin-email.cy.ts`: save, key never shown, failed and successful test, switch blocked before a test, hidden from `admin`.
- `admin-password-reset.cy.ts`: link hidden when off, same answer for any email, token removed from the address bar, expired link, success, works while signed in.
- `admin-users.cy.ts`: invitation, resend, failed send, both reset choices, today's flow with email off.
- `admin.cy.ts`: 429 message on login.

**By hand against a real database** (routes and SQL have no automated tests)
1. The same token submitted twice at once: exactly one succeeds.
2. After a reset, another browser's session ends within 15 minutes.
3. As the SQL console, `SELECT` from `email_settings` and `account_tokens` is refused.
4. Live data restored locally with a different key: email is off and the page says why.
5. Request log and `email_log` contain no token after a full reset.
6. Real messages arrive in Gmail and Outlook, not in spam, and both the button and the copied address open the form with a working token.

## 10. Work breakdown

| # | Task | Depends on |
|---|---|---|
| A1 (done) | `TRUST_PROXY_HOPS`, compose and config docs, proxy test | — |
| A2 (done) | `attempt-limiter`, endpoint limits, equal timing, shared password check, login page messages | A1 |
| B0 | Try Brevo with a real account: error responses, body types, link rewriting. Write the results into this spec | Key from the existing Brevo account |
| B1 (done) | Migration, schema, console rights, `secret-box` | — |
| B2 (done) | Brevo adapter, sending service, templates, log | B0, B1 |
| B3 (done) | Settings, test and log endpoints; `EmailPage` | B2 |
| C1 | Token service; forgot, check and reset endpoints; email case rule | A2, B2 |
| C2 | Forgot and set-password pages | C1 |
| C3 | Invitations and the two reset choices, API and `UsersPage` | C1 |

A, B and C are the three PRs.

## 11. Open questions

None. Task B0 still has to confirm the technical points in section 6.1.

Decided 2026-12-23: Brevo, on the church's existing paid account, despite its link rewriting (the alternative was Resend, where tracking is off by default). Sender `noreply@bisericabetel.com`, named "Betel Admin": same domain as the newsletter, so no new DNS records. The reply-to address is optional and set on the admin page. Account emails only; later uses get their own spec. Login protection is part of this one.

## 12. Doc integration

Applied in the PR that ships each part:

- `requirements.md`: add FR-145 – FR-149; mark FR-030 and FR-031 as replaced; update FR-020 – FR-022.
- `business-rules.md`: BR-073 – BR-075. `user-flows.md`: invitation and reset.
- **ADR-037**: email through a provider interface, settings encrypted in the database rather than in environment variables, and the choice of service.
- `security.md`: replace "Password Reset Tokens (Planned)"; update rate limits, public endpoints, secrets and audit lists; remove the login limit from "Known risks".
- `integrations.md`: replace the Resend entry with Brevo. `configuration.md` and `example.env`: add `EMAIL_SETTINGS_KEY`, `STAGING_EMAIL_SETTINGS_KEY`, `TRUST_PROXY_HOPS`; remove the reserved `RESEND_API_KEY` and `EMAIL_FROM`.
- `deployment.md`: email setup steps and the proxy setting. `README.md`: `/admin/email` route.
- `roadmap.md`, `memory/open-questions.md`: update the email and login-limit entries.
