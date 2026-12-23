import { PASSWORD_MAX_BYTES, PASSWORD_MIN_LENGTH, passwordProblem } from '@betel/shared'
import { countLabel } from './labels'

/** Romanian text for a password that cannot be chosen, or null when it is fine. */
export function passwordMessage(password: string): string | null {
  switch (passwordProblem(password)) {
    case 'too_short': return `Parola trebuie să aibă cel puțin ${PASSWORD_MIN_LENGTH} caractere.`
    case 'too_long': return `Parola este prea lungă: cel mult ${PASSWORD_MAX_BYTES} de caractere, mai puține dacă folosești diacritice.`
    case null: return null
  }
}

/**
 * Romanian text for a refused sign-in request, chosen by status rather than by the server's
 * English text. `byStatus` holds what a status means on the calling page.
 */
export function authErrorMessage(err: unknown, byStatus: Record<number, string>): string {
  const { status, data } = (err ?? {}) as { status?: number; data?: { retryAfterSeconds?: number } }
  if (status === undefined) return 'Serverul nu a putut fi contactat. Verifică conexiunea și încearcă din nou.'
  if (status === 429) {
    const minutes = Math.max(1, Math.ceil((data?.retryAfterSeconds ?? 60) / 60))
    return `Prea multe încercări. Încearcă din nou peste ${countLabel(minutes, 'minut', 'minute')}.`
  }
  return byStatus[status] ?? 'A apărut o eroare. Încearcă din nou.'
}
