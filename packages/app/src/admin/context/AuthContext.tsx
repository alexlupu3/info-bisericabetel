import { createContext, useContext, useState, useEffect, useCallback, type ReactNode } from 'react'
import {
  api, getToken, setToken, clearToken, refreshAccessToken, AUTH_EXPIRED_EVENT, type User,
} from '../api/client'

interface AuthCtx {
  user: User | null
  loading: boolean
  /** The server could not be reached while restoring the session; the session is kept. */
  offline: boolean
  retry: () => void
  login: (email: string, password: string) => Promise<void>
  /**
   * Revokes the server session, then signs out locally. Rejects (and keeps the user signed in)
   * when the server could not revoke it, so a shared device is never left with a live session.
   */
  logout: () => Promise<void>
  /** Signs out locally only; for when the server has already ended the sessions (password change). */
  endLocalSession: () => void
}

const Ctx = createContext<AuthCtx | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const [offline, setOffline] = useState(false)

  const restore = useCallback(async () => {
    setLoading(true); setOffline(false)
    try {
      // No access token yet (new tab after it was cleared): the refresh cookie may still hold a session.
      if (!getToken() && !(await refreshAccessToken())) { setUser(null); return }
      // api.auth.me() refreshes and retries by itself when the access token has expired.
      setUser(await api.auth.me())
    } catch (err: any) {
      if (err?.status === 401) {
        clearToken(); setUser(null)
      } else if (getToken()) {
        // Network error, deploy in progress, 5xx: keep the token and let the user retry.
        setOffline(true)
      } else {
        setUser(null)
      }
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { restore() }, [restore])

  useEffect(() => {
    const onExpired = () => setUser(null)
    window.addEventListener(AUTH_EXPIRED_EVENT, onExpired)
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, onExpired)
  }, [])

  const login = async (email: string, password: string) => {
    const res = await api.auth.login(email, password)
    setToken(res.token)
    setOffline(false)
    setUser(res.user)
  }

  const endLocalSession = () => { clearToken(); setUser(null) }

  const logout = async () => {
    await api.auth.logout()
    endLocalSession()
  }

  return <Ctx.Provider value={{ user, loading, offline, retry: restore, login, logout, endLocalSession }}>
    {children}
  </Ctx.Provider>
}

export function useAuth() {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
