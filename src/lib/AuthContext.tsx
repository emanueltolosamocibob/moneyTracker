import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import type { UserRole } from '../types/database'
import { supabase } from './supabaseClient'

interface AuthState {
  session: Session | null
  user: User | null
  role: UserRole | null
  loading: boolean
}

const AuthContext = createContext<AuthState>({ session: null, user: null, role: null, loading: true })

// Solo para probar el UI en local sin pasar por Google: entrar con
// http://localhost:5173/?mock=1 (o ?mock=1&role=alpha_group). Se elimina por
// completo del build de producción (import.meta.env.DEV es `false` ahí, así
// que esta rama muere en dead-code elimination). No hay sesión real de
// Supabase, así que cualquier query a la base va a volver vacía por RLS.
const MOCK_USER = {
  id: '00000000-0000-0000-0000-000000000000',
  email: 'dev@localhost',
} as User

function parseRole(value: unknown): UserRole {
  if (value === 'admin' || value === 'standard' || value === 'alpha_group') return value
  return 'alpha_group'
}

function useMockAuth() {
  return import.meta.env.DEV && new URLSearchParams(window.location.search).get('mock') === '1'
}

function getMockRole(): UserRole {
  const param = new URLSearchParams(window.location.search).get('role')
  if (param === 'admin' || param === 'standard' || param === 'alpha_group') return param
  return 'admin'
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [role, setRole] = useState<UserRole | null>(null)
  const [loading, setLoading] = useState(true)
  const mock = useMockAuth()

  useEffect(() => {
    if (mock) {
      setRole(getMockRole())
      setLoading(false)
      return
    }

    let active = true

    async function syncSession(nextSession: Session | null) {
      if (!active) return
      if (!nextSession) {
        setSession(null)
        setRole(null)
        setLoading(false)
        return
      }
      const { data } = await supabase.from('profiles').select('role').eq('id', nextSession.user.id).maybeSingle()
      if (!active) return
      setSession(nextSession)
      setRole(parseRole(data?.role))
      setLoading(false)
    }

    supabase.auth.getSession().then(({ data }) => {
      syncSession(data.session)
    })

    const { data: listener } = supabase.auth.onAuthStateChange((_event, newSession) => {
      syncSession(newSession)
    })

    return () => {
      active = false
      listener.subscription.unsubscribe()
    }
  }, [mock])

  const user = mock ? MOCK_USER : (session?.user ?? null)

  return <AuthContext.Provider value={{ session, user, role, loading }}>{children}</AuthContext.Provider>
}

export function useAuth() {
  return useContext(AuthContext)
}
