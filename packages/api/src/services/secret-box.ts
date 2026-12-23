// Encrypts secrets kept in the database (spec 16 §6.4): AES-256-GCM, a fresh IV per value,
// stored as `v1.<iv>.<tag>.<ciphertext>`.
import { createCipheriv, createDecipheriv, randomBytes } from 'crypto'

/** Parses a base64 key of exactly 32 bytes (`openssl rand -base64 32`). */
export function parseSecretKey(value: string): Buffer {
  const key = Buffer.from(value, 'base64')
  if (key.length !== 32 || key.toString('base64') !== value) throw new Error('expected 32 bytes in base64 (openssl rand -base64 32)')
  return key
}

export function seal(plain: string, key: Buffer): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  return ['v1', ...[iv, cipher.getAuthTag(), body].map(b => b.toString('base64url'))].join('.')
}

/** The secret, or null when it was sealed with another key or altered. */
export function unseal(sealed: string, key: Buffer): string | null {
  const [version, iv, tag, body] = sealed.split('.')
  if (version !== 'v1' || !iv || !tag || body === undefined) return null
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'), { authTagLength: 16 })
    decipher.setAuthTag(Buffer.from(tag, 'base64url'))
    return Buffer.concat([decipher.update(Buffer.from(body, 'base64url')), decipher.final()]).toString('utf8')
  } catch {
    return null
  }
}
