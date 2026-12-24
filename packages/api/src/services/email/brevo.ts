// Brevo's HTTPS API (spec 16 §6.1). The error answers were confirmed with real calls on 2026-12-23.
import type { EmailErrorKind } from '@betel/shared'
import type { EmailProvider, SendFailure } from './provider.js'

const API = 'https://api.brevo.com/v3'
const TIMEOUT_MS = 10_000

function errorKind(status: number, code: string, message: string): EmailErrorKind {
  if (code === 'not_enough_credits') return 'quota'
  if (status === 429) return 'rate_limited'
  if (status >= 500) return 'unavailable'
  // Same status and code as a wrong key; only the text tells them apart.
  if (status === 401) return /\bIP address\b/i.test(message) ? 'ip_blocked' : 'invalid_key'
  if (/sender\b.*\bnot valid/i.test(message)) return 'sender_not_verified'
  return 'rejected'
}

export function brevoProvider(fetchFn: typeof fetch = fetch): EmailProvider {
  async function call(path: string, apiKey: string, body?: unknown): Promise<{ ok: true; data: any } | (SendFailure & { code: string })> {
    try {
      const res = await fetchFn(`${API}${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { 'api-key': apiKey, accept: 'application/json', ...(body !== undefined && { 'content-type': 'application/json' }) },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
      // An unreadable answer to a question is a failure. To a send it is not: the message is on its
      // way, and calling it failed would send it again.
      const data: any = res.ok && body === undefined ? await res.json() : await res.json().catch(() => null)
      if (res.ok) return { ok: true, data }
      const code = String(data?.code ?? '')
      const message = String(data?.message ?? '')
      return { ok: false, code, kind: errorKind(res.status, code, message), detail: `${res.status} ${code} ${message}`.trim() }
    } catch (e) {
      return { ok: false, code: '', kind: 'unavailable', detail: e instanceof Error ? `${e.name}: ${e.message}` : 'request failed' }
    }
  }

  return {
    async send(m, apiKey) {
      const res = await call('/smtp/email', apiKey, {
        sender: m.from, to: [{ email: m.to }], ...(m.replyTo && { replyTo: { email: m.replyTo } }),
        subject: m.subject, htmlContent: m.html, textContent: m.text, tags: [m.kind],
      })
      return res.ok ? { ok: true, providerId: String(res.data?.messageId ?? '') } : { ok: false, kind: res.kind, detail: res.detail }
    },

    // Brevo accepts a message from an unknown domain with 201, so a sent test alone proves nothing.
    async checkSender(email, apiKey) {
      const res = await call('/senders/domains', apiKey)
      if (!res.ok) {
        // A key limited to sending may not read the account.
        if (res.code === 'permission_denied') return { ok: true, checked: false }
        return { ok: false, kind: res.kind, detail: res.detail }
      }
      const domain = email.slice(email.lastIndexOf('@') + 1).toLowerCase()
      const found = (Array.isArray(res.data?.domains) ? res.data.domains : [])
        .some((d: any) => String(d?.domain_name).toLowerCase() === domain && d?.authenticated === true)
      return found ? { ok: true, checked: true } : { ok: false, kind: 'sender_not_verified', detail: `${domain} is not authenticated` }
    },
  }
}
