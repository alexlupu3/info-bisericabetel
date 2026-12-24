/** Rules for a password someone chooses (setup, change password, `seed-admin`). */
export const PASSWORD_MIN_LENGTH = 8
/** bcrypt ignores everything after 72 bytes, so a longer password would be weaker than it looks. */
export const PASSWORD_MAX_BYTES = 72

export type PasswordProblem = 'too_short' | 'too_long'

export const PASSWORD_ERRORS: Record<PasswordProblem, string> = {
  too_short: `password must be at least ${PASSWORD_MIN_LENGTH} characters`,
  too_long: `password must be at most ${PASSWORD_MAX_BYTES} bytes`,
}

export function passwordProblem(password: unknown): PasswordProblem | null {
  if (typeof password !== 'string' || password.length < PASSWORD_MIN_LENGTH) return 'too_short'
  // Letters with diacritics take two bytes, emoji four.
  if (new TextEncoder().encode(password).length > PASSWORD_MAX_BYTES) return 'too_long'
  return null
}
