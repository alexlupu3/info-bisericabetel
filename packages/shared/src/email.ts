/** Account emails (spec 16): what the admin page and the API exchange. */

export type EmailKind = 'test' | 'reset' | 'invite'

/** Why a message could not be sent, in terms a super-admin can act on. */
export type EmailErrorKind =
  | 'invalid_key' | 'ip_blocked' | 'sender_not_verified' | 'quota' | 'rate_limited' | 'rejected' | 'unavailable'

export interface EmailSettings {
  provider: string
  fromName: string
  fromEmail: string
  replyTo: string | null
  enabled: boolean
  /** Last successful test with the current key and sender. */
  testedAt: string | null
  /** Last 4 characters of the stored key; the key itself is never returned. */
  apiKeyHint: string | null
  /** False when EMAIL_SETTINGS_KEY is missing: nothing can be saved. */
  encryptionReady: boolean
  /** False when a stored key was encrypted with another EMAIL_SETTINGS_KEY. */
  keyReadable: boolean
}

export interface EmailSettingsInput {
  /** Left out: keep the stored key. `null`: delete it. */
  apiKey?: string | null
  fromName?: string
  fromEmail?: string
  replyTo?: string | null
  enabled?: boolean
}

export type EmailTestResult =
  /** `domainChecked` is false when the key may not read the account's domains. */
  | { ok: true; domainChecked: boolean }
  | { ok: false; kind: EmailErrorKind; detail: string }

export interface EmailLogEntry {
  id: string
  kind: EmailKind
  recipient: string
  status: 'sent' | 'failed'
  errorKind: EmailErrorKind | null
  createdAt: string
}

/** A plain check that catches typing mistakes; only a delivered message proves an address. */
export function isEmailAddress(value: string): boolean {
  return value.length <= 254 && /^[^\s@<>"(),;:\\]+@[^\s@<>"(),;:\\]+\.[^\s@<>"(),;:\\.]+$/.test(value)
}

export type AccountLinkPurpose = 'reset' | 'invite'

/** How a new or reset account gets its password; `temp_password` when left out. */
export type AccountDelivery = 'email' | 'temp_password'

/** Either the temporary password, or whether the email went out. */
export interface AccountDeliveryResult {
  tempPassword?: string
  emailSent?: boolean
  /** Why it did not. */
  kind?: EmailErrorKind
}
