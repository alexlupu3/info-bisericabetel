import { useEffect, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import type { AccountLinkPurpose } from '@betel/shared'
import { useTheme } from '../../public/hooks/useTheme'
import { api } from '../api/client'
import { authErrorMessage, passwordMessage } from '../auth-messages'
import AuthLayout, { AUTH_BUTTON, AUTH_LINK, AUTH_TEXT } from '../components/AuthLayout'
import { FIELD, FIELD_HINT, FieldLabel } from '../components/ui/form'
import { useAuth } from '../context/AuthContext'

const tokenIn = (hash: string) => new URLSearchParams(hash.slice(1)).get('token')

type LinkState =
  | { status: 'checking' }
  | { status: 'valid'; email: string; purpose: AccountLinkPurpose }
  | { status: 'invalid' }
  | { status: 'error'; message: string }
  | { status: 'done' }

/** Where reset and invitation links lead (FR-147, FR-148). Opening it uses nothing up. */
export default function SetPasswordPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const { endLocalSession } = useAuth()
  useTheme()
  const [token, setToken] = useState(() => tokenIn(location.hash))
  const [link, setLink] = useState<LinkState>({ status: 'checking' })
  const [attempt, setAttempt] = useState(0)
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  // Take the token out of the address bar and the history at once.
  useEffect(() => {
    const found = tokenIn(location.hash)
    if (!found) return
    setToken(found)
    navigate(location.pathname, { replace: true })
  }, [location.hash, location.pathname, navigate])

  useEffect(() => {
    if (!token) { setLink({ status: 'invalid' }); return }
    let current = true
    setLink({ status: 'checking' })
    api.auth.checkLink(token).then(
      found => { if (current) setLink({ status: 'valid', ...found }) },
      err => {
        if (current) setLink(err?.status === 400 ? { status: 'invalid' } : { status: 'error', message: authErrorMessage(err, {}) })
      },
    )
    return () => { current = false }
  }, [token, attempt])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const problem = passwordMessage(password) ?? (password !== confirmation ? 'Parolele nu coincid.' : null)
    if (problem) { setError(problem); return }
    setBusy(true); setError('')
    try {
      await api.auth.useLink(token!, password)
      endLocalSession()
      setLink({ status: 'done' })
    } catch (err: any) {
      if (err?.data?.error === 'invalid_token') setLink({ status: 'invalid' })
      else setError(authErrorMessage(err, {}))
    } finally {
      setBusy(false)
    }
  }

  if (link.status === 'done') return (
    <AuthLayout title="Parola a fost salvată">
      <p role="status" className={AUTH_TEXT} data-testid="set-password-done">Intră în cont cu parola nouă.</p>
      <Link to="/admin/" className={AUTH_LINK} data-testid="set-password-login">Mergi la autentificare</Link>
    </AuthLayout>
  )

  if (link.status === 'invalid') return (
    <AuthLayout title="Linkul nu mai este valabil">
      <p role="alert" className={AUTH_TEXT} data-testid="set-password-invalid">
        A expirat, a fost deja folosit sau pagina a fost reîncărcată. Dacă abia l-ai primit, deschide-l din nou din email.
      </p>
      <p className={AUTH_TEXT}>Dacă ai primit o invitație, cere una nouă de la un administrator.</p>
      <Link to="/admin/forgot-password" className={AUTH_LINK} data-testid="set-password-request">Cere un link nou de resetare</Link>
    </AuthLayout>
  )

  return (
    <AuthLayout title={link.status === 'valid' && link.purpose === 'invite' ? 'Alege-ți parola' : 'Alege o parolă nouă'}>
      {link.status === 'checking' && <p role="status" className={AUTH_TEXT}>Se verifică linkul…</p>}
      {link.status === 'error' && (<>
        <p role="alert" className="mt-4 text-sm font-content text-(--danger)" data-testid="set-password-error">{link.message}</p>
        <button type="button" onClick={() => setAttempt(n => n + 1)} className={`${AUTH_BUTTON} mt-6`}>Reîncearcă</button>
      </>)}
      {link.status === 'valid' && (
        <form onSubmit={submit} className="mt-6 space-y-4" data-testid="set-password-form">
          {error && <p role="alert" className="text-(--danger) text-sm font-content" data-testid="set-password-error">{error}</p>}
          <div>
            <FieldLabel htmlFor="set-password-email">Email</FieldLabel>
            <input id="set-password-email" type="email" autoComplete="username" readOnly value={link.email}
              data-testid="set-password-email" className={FIELD} />
          </div>
          <div>
            <FieldLabel htmlFor="set-password-new">Parolă nouă</FieldLabel>
            <input id="set-password-new" type="password" autoComplete="new-password" required autoFocus value={password}
              aria-describedby="set-password-hint" onChange={e => setPassword(e.target.value)} data-testid="set-password-new" className={FIELD} />
            <p id="set-password-hint" className={FIELD_HINT}>Cel puțin 8 caractere.</p>
          </div>
          <div>
            <FieldLabel htmlFor="set-password-confirm">Confirmă parola</FieldLabel>
            <input id="set-password-confirm" type="password" autoComplete="new-password" required value={confirmation}
              onChange={e => setConfirmation(e.target.value)} data-testid="set-password-confirm" className={FIELD} />
          </div>
          <button type="submit" disabled={busy} data-testid="set-password-submit" className={AUTH_BUTTON}>
            {busy ? 'Se salvează…' : 'Salvează parola'}
          </button>
        </form>
      )}
    </AuthLayout>
  )
}
