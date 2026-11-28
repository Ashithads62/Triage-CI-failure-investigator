import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { authApi } from '../services/api'
import type { User } from '../services/api'

interface AuthContextValue {
  user: User | null
  loading: boolean
  login: (email: string, password: string) => Promise<void>
  demoLogin: () => Promise<void>
  logout: () => Promise<void>
  refresh: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    try {
      const { data } = await authApi.me()
      setUser(data)
    } catch {
      setUser(null)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    refresh()
    const handler = () => { setUser(null); setLoading(false) }
    window.addEventListener('triage:unauthorized', handler)
    return () => window.removeEventListener('triage:unauthorized', handler)
  }, [refresh])

  const login = async (email: string, password: string) => {
    const { data } = await authApi.login({ email, password })
    setUser(data.user)
  }

  const demoLogin = async () => {
    const { data } = await authApi.demoLogin()
    setUser(data.user)
  }

  const logout = async () => {
    await authApi.logout()
    setUser(null)
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, demoLogin, logout, refresh }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}

export function useRequireAuth() {
  const { user, loading } = useAuth()
  return { user, loading }
}
