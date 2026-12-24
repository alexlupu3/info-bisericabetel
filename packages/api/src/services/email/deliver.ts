import type { EmailMessage, EmailProvider, SendResult } from './provider.js'

const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))

/** Sends once, and once more when the service was unreachable or busy. */
export async function deliver(
  provider: EmailProvider, message: EmailMessage, apiKey: string, pause: (ms: number) => Promise<void> = wait,
): Promise<SendResult> {
  const first = await provider.send(message, apiKey)
  if (first.ok || (first.kind !== 'unavailable' && first.kind !== 'rate_limited')) return first
  await pause(1000)
  return provider.send(message, apiKey)
}

/** A service's error text without the API key or any account link token, cut to 300 characters. */
export function redact(detail: string, apiKey: string): string {
  return (apiKey ? detail.replaceAll(apiKey, '[key]') : detail).replace(/([#?&]token=)[\w-]+/g, '$1[token]').slice(0, 300)
}
