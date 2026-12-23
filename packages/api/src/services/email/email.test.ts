import { test } from 'node:test'
import assert from 'node:assert/strict'
import { brevoProvider } from './brevo.js'
import { deliver, redact } from './deliver.js'
import type { EmailMessage, SendResult } from './provider.js'
import { inviteEmail, resetEmail } from './templates.js'

const message: EmailMessage = {
  kind: 'test', from: { name: 'Betel Admin', email: 'noreply@example.com' }, to: 'a@example.com', subject: 'S', html: '<p>H</p>', text: 'T',
}
const answering = (status: number, body: unknown) => {
  const calls: { url: string; init: RequestInit }[] = []
  const provider = brevoProvider((async (url: any, init: any) => { calls.push({ url, init }); return new Response(JSON.stringify(body), { status }) }) as typeof fetch)
  return { provider, calls }
}

test('brevo: the request, and success', async () => {
  const { provider, calls } = answering(201, { messageId: '<1@x>' })
  assert.deepEqual(await provider.send({ ...message, replyTo: 'r@example.com' }, 'k'), { ok: true, providerId: '<1@x>' })
  assert.equal(calls[0].url, 'https://api.brevo.com/v3/smtp/email')
  assert.equal((calls[0].init.headers as Record<string, string>)['api-key'], 'k')
  assert.deepEqual(JSON.parse(calls[0].init.body as string), {
    sender: { name: 'Betel Admin', email: 'noreply@example.com' }, to: [{ email: 'a@example.com' }], replyTo: { email: 'r@example.com' },
    subject: 'S', htmlContent: '<p>H</p>', textContent: 'T', tags: ['test'],
  })
})

test('brevo: each failure has a reason', async () => {
  const cases: [number, unknown, string][] = [
    [401, { code: 'unauthorized', message: 'Key not found' }, 'invalid_key'],
    [401, { code: 'unauthorized', message: 'We have detected you are using an unrecognised IP address 192.0.2.1.' }, 'ip_blocked'],
    [402, { code: 'not_enough_credits', message: 'x' }, 'quota'],
    [429, { code: 'too_many_requests', message: 'x' }, 'rate_limited'],
    [400, { code: 'invalid_parameter', message: 'the sender you used a@b.c is not valid' }, 'sender_not_verified'],
    [400, { code: 'missing_parameter', message: 'subject is missing' }, 'rejected'],
    [503, 'oops', 'unavailable'],
  ]
  for (const [status, body, kind] of cases) {
    const res = await answering(status, body).provider.send(message, 'k')
    assert.equal(res.ok === false && res.kind, kind)
  }
  const timeout = brevoProvider(async () => { throw new DOMException('timed out', 'TimeoutError') })
  const res = await timeout.send(message, 'k')
  assert.equal(res.ok === false && res.kind, 'unavailable')
})

test('brevo: the sender\'s domain must be authenticated; a limited key cannot tell', async () => {
  const domains = { domains: [{ domain_name: 'example.com', authenticated: true }, { domain_name: 'other.com', authenticated: false }] }
  const check = (email: string) => answering(200, domains).provider.checkSender(email, 'k')
  assert.deepEqual(await check('a@Example.com'), { ok: true, checked: true })
  for (const email of ['a@other.com', 'a@sub.example.com']) {
    const res = await check(email)
    assert.equal(res.ok === false && res.kind, 'sender_not_verified')
  }
  assert.deepEqual(await answering(403, { code: 'permission_denied', message: 'x' }).provider.checkSender('a@example.com', 'k'), { ok: true, checked: false })
  const res = await answering(401, { code: 'unauthorized', message: 'Key not found' }).provider.checkSender('a@example.com', 'k')
  assert.equal(res.ok === false && res.kind, 'invalid_key')
})

test('Brevo: an unreadable answer fails the sender check, but not a message already accepted', async () => {
  const provider = brevoProvider((async () => new Response('{"domains": [', { status: 200 })) as typeof fetch)
  const check = await provider.checkSender('a@example.com', 'k')
  assert.equal(check.ok ? 'ok' : check.kind, 'unavailable')
  assert.deepEqual(await provider.send(message, 'k'), { ok: true, providerId: '' })
})

test('one retry, only when the service was busy or unreachable', async () => {
  const run = async (...results: SendResult[]) => {
    let sent = 0
    const provider = { send: async () => results[sent++], checkSender: async () => ({ ok: true as const, checked: true }) }
    return { result: await deliver(provider, message, 'k', async () => {}), sent }
  }
  const fail = (kind: 'unavailable' | 'rate_limited' | 'rejected'): SendResult => ({ ok: false, kind, detail: '' })
  const ok: SendResult = { ok: true, providerId: '1' }
  assert.deepEqual(await run(fail('unavailable'), ok), { result: ok, sent: 2 })
  assert.deepEqual(await run(fail('rate_limited'), fail('unavailable'), ok), { result: fail('unavailable'), sent: 2 })
  assert.deepEqual(await run(fail('rejected'), ok), { result: fail('rejected'), sent: 1 })
})

test('no key or token in what is stored', () => {
  assert.equal(redact('key xkeysib-1 at https://x/#token=ab-C_9 and ?token=zz.', 'xkeysib-1'), 'key [key] at https://x/#token=[token] and ?token=[token].')
  assert.equal(redact('a'.repeat(400), 'k').length, 300)
})

test('templates escape values and hold the address in both versions', () => {
  const url = 'https://example.com/admin/set-password#token=abc'
  for (const build of [resetEmail, inviteEmail]) {
    const mail = build({ email: '"><script>@example.com', url })
    assert.ok(!mail.html.includes('<script>'))
    assert.ok(mail.html.includes(`href="${url}"`))
    assert.ok(mail.text.includes(url))
    // Without its empty spans the visible copy is the exact address.
    assert.ok(mail.html.replaceAll('<span></span>', '').includes(`>${url}</p>`))
  }
})
