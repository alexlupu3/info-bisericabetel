# ADR-037: Account email goes through one provider interface, set up in the admin

- **Status:** Accepted
- **Date:** 2026-12-23
- **Related:** ADR-018 (SQL console), ADR-031 (admin sessions)
- **Implements:** FR-145, FR-146 ([requirements](../product/requirements.md)), migration `0020_account_emails.sql`

## Context
The app could not send email, so temporary passwords were passed on by hand and a super-admin who forgot theirs was locked out. The church already has a paid Brevo account with an authenticated sending domain. The server's host restricts the SMTP ports.

## Options Considered
- **Key in an environment variable.** Simple, but every change needs access to CapRover and a restart, and a database copied from live would come with a working key next to it.
- **Settings in the database, key encrypted (chosen).** A super-admin sets up, tests, replaces and turns off email without a deploy.
- **Resend instead of Brevo.** Link tracking is off by default, but it means another account and new DNS records. Brevo rewrites links for tracking.
- **The service's SDK.** Two HTTPS calls do not justify a dependency.

## Decision
1. `EmailProvider` (`services/email/provider.ts`) has two methods, `send` and `checkSender`. Brevo is the only adapter, called with `fetch`.
2. Settings live in the single row of `email_settings`. The API key is encrypted with AES-256-GCM under `EMAIL_SETTINGS_KEY`, which is separate from `JWT_SECRET` and different in each environment, so a copied database cannot send email.
3. Email can be turned on only after a successful test with the current key and sender; changing either turns it off.
4. `sendEmail()` never throws and account management never depends on it.
5. The log keeps recipient, type and outcome for 90 days, never the message, a link or the key.

## Consequences
- Losing `EMAIL_SETTINGS_KEY` means entering the API key again; nothing else is lost.
- Brevo answers a wrong key and a blocked server IP with the same status and code, so they are told apart by the message text. If Brevo rewords it, a blocked IP shows as an invalid key.
- Brevo accepts messages from an unauthenticated domain. The test therefore asks for the account's domains first; a key without that permission skips the check, and the page says so.
- Brevo processes admin email addresses and stores message contents.
