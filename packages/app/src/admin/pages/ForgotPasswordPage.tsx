import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/client'
import { authErrorMessage } from '../auth-messages'
import AuthLayout, { AUTH_BUTTON, AUTH_LINK, AUTH_TEXT } from '../components/AuthLayout'
import { FIELD, FieldLabel } from '../components/ui/form'

/** Asks for a reset link (FR-147). The answer never says whether the account exists. */
export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true); setError('')
    try {
      await api.auth.forgotPassword(email.trim())
      setDone(true)
    } catch (err) {
      setError(authErrorMessage(err, {}))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthLayout title="Ai uitat parola?">
      {done ? (
        <p role="status" className={AUTH_TEXT} data-testid="forgot-done">
          Dacă există un cont cu această adresă, vei primi un email în câteva minute.
        </p>
      ) : (<>
        <p className={AUTH_TEXT}>Îți trimitem un link cu care alegi o parolă nouă.</p>
        <form onSubmit={submit} className="mt-6 space-y-4" data-testid="forgot-form">
          {error && <p role="alert" className="text-(--danger) text-sm font-content" data-testid="forgot-error">{error}</p>}
          <div>
            <FieldLabel htmlFor="forgot-email">Email</FieldLabel>
            <input id="forgot-email" type="email" required autoComplete="username" value={email}
              onChange={e => setEmail(e.target.value)} data-testid="forgot-email" className={FIELD} />
          </div>
          <button type="submit" disabled={busy} data-testid="forgot-submit" className={AUTH_BUTTON}>
            {busy ? 'Se trimite…' : 'Trimite linkul'}
          </button>
        </form>
      </>)}
      <Link to="/admin/" className={AUTH_LINK}>Înapoi la autentificare</Link>
    </AuthLayout>
  )
}
