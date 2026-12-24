import type { EmailErrorKind, EmailKind } from '@betel/shared'

export interface EmailMessage {
  kind: EmailKind
  from: { name: string; email: string }
  replyTo?: string
  to: string
  subject: string
  html: string
  text: string
}

export type SendFailure = { ok: false; kind: EmailErrorKind; detail: string }
export type SendResult = { ok: true; providerId: string } | SendFailure

/** One email service. Replacing the service means writing another of these (ADR-037). */
export interface EmailProvider {
  /** One attempt; never throws. */
  send(message: EmailMessage, apiKey: string): Promise<SendResult>
  /** Whether the service may send for this address. `checked` is false when the key may not ask. */
  checkSender(email: string, apiKey: string): Promise<{ ok: true; checked: boolean } | SendFailure>
}
