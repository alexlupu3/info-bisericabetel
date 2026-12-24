import { useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { api } from '../api/client'
import { authErrorMessage } from '../auth-messages'
import { useAuth } from '../context/AuthContext'

export default function LoginPage() {
  const { login } = useAuth()
  const { data: options } = useQuery({ queryKey: ['auth-options'], queryFn: api.auth.options, retry: false })
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true); setError('')
    try {
      await login(email, password)
    } catch (err) {
      setError(authErrorMessage(err, { 401: 'Email sau parolă greșită.' }))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="min-h-full flex items-center justify-center px-5">
      <div className="w-full max-w-sm">
        <h1 className="text-3xl mb-1">
          <span className="font-bold block">BETEL</span>
          <span className="font-light text-(--muted) text-xl tracking-widest">ADMIN</span>
        </h1>
        <div className="mt-6 h-px w-6 bg-(--accent)" />

        <form onSubmit={submit} className="mt-8 space-y-4" data-testid="login-form">
          {error && (
            <p role="alert" className="text-(--danger) text-sm font-content" data-testid="login-error">{error}</p>
          )}
          <div>
            <label htmlFor="login-email" className="block text-xs tracking-widest uppercase text-(--muted) font-content mb-1">
              Email
            </label>
            <input
              id="login-email" type="email" autoComplete="username" required value={email}
              onChange={e => setEmail(e.target.value)}
              data-testid="login-email"
              className="w-full bg-(--field) px-4 py-3
                         text-base font-content text-(--text)
                         "
            />
          </div>
          <div>
            <label htmlFor="login-password" className="block text-xs tracking-widest uppercase text-(--muted) font-content mb-1">
              Parolă
            </label>
            <input
              id="login-password" type="password" autoComplete="current-password" required value={password}
              onChange={e => setPassword(e.target.value)}
              data-testid="login-password"
              className="w-full bg-(--field) px-4 py-3
                         text-base font-content text-(--text)
                         "
            />
          </div>
          <button
            type="submit" disabled={busy}
            data-testid="login-submit"
            className="w-full py-3 theme-secondary text-xs tracking-widest
                       uppercase font-content hover:bg-(--surface-3)
                       hover:text-(--accent) transition-colors disabled:opacity-40"
          >
            {busy ? 'Se autentifică…' : 'Autentificare'}
          </button>
        </form>

        {options?.passwordReset && (
          <p className="mt-6 text-sm font-content text-center">
            <Link to="/admin/forgot-password" className="underline hover:text-(--accent) transition-colors" data-testid="forgot-link">
              Ai uitat parola?
            </Link>
          </p>
        )}

        <p className="mt-6 text-xs font-content text-(--muted) text-center">
          Prima instalare?{' '}
          <Link to="setup" className="underline hover:text-(--text) transition-colors"
                data-testid="setup-link">
            Configurare inițială
          </Link>
        </p>
      </div>
    </div>
  )
}
