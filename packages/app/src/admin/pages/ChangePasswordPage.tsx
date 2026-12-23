import { useState, type FormEvent } from 'react'
import { api } from '../api/client'
import { authErrorMessage, passwordMessage } from '../auth-messages'
import { useAuth } from '../context/AuthContext'

export default function ChangePasswordPage() {
  const { endLocalSession } = useAuth()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const problem = passwordMessage(next)
    if (problem) { setError(problem); return }
    setBusy(true); setError('')
    try {
      await api.auth.changePassword(current, next)
      setDone(true)
      // The server already ended every session of this user (and cleared the cookie).
      setTimeout(endLocalSession, 1500)
    } catch (err) {
      setError(authErrorMessage(err, { 400: 'Parola actuală nu este corectă.' }))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="min-h-full flex items-center justify-center px-5">
      <div className="w-full max-w-sm">
        <h1 className="text-xl font-bold mb-1">Schimbă parola</h1>
        <p className="text-sm font-content text-(--muted) mb-6">
          Trebuie să schimbi parola înainte de a continua.
        </p>

        {done ? (
          <p className="text-sm font-content text-(--success)" data-testid="change-success">
            Parolă schimbată. Redirecționare…
          </p>
        ) : (
          <form onSubmit={submit} className="space-y-4" data-testid="change-password-form">
            {error && <p role="alert" data-testid="change-error" className="text-(--danger) text-sm font-content">{error}</p>}
            <input type="password" placeholder="Parola actuală" required value={current}
              onChange={e => setCurrent(e.target.value)}
              className="w-full bg-(--field) px-4 py-3 text-base font-content" />
            <input type="password" placeholder="Parola nouă (min. 8 caractere)" required value={next}
              onChange={e => setNext(e.target.value)} minLength={8}
              className="w-full bg-(--field) px-4 py-3 text-base font-content" />
            <button type="submit" disabled={busy}
              className="w-full py-3 theme-secondary text-xs tracking-widest uppercase font-content
                         hover:bg-(--surface-3) transition-colors disabled:opacity-40">
              {busy ? 'Se salvează…' : 'Salvează parola'}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
