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
  logout: () => Promise<void>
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

  const logout = async () => {
    // Best effort: the server revokes the refresh-token session and clears its cookie.
    await api.auth.logout().catch(() => {})
    clearToken(); setUser(null)
  }

  return <Ctx.Provider value={{ user, loading, offline, retry: restore, login, logout }}>{children}</Ctx.Provider>
}

export function useAuth() {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
