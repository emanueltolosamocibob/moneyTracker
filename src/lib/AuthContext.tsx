import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import type { UserRole } from '../types/database'
import { supabase } from './supabaseClient'

const PREVIEW_ROLE_KEY = 'previewAlphaGroup'

interface AuthState {
  session: Session | null
  user: User | null
  role: UserRole | null
  actualRole: UserRole | null
  isPreviewingAlphaGroup: boolean
  setPreviewAlphaGroup: (enabled: boolean) => void
  loading: boolean
}

const AuthContext = createContext<AuthState>({
  session: null,
  user: null,
  role: null,
  actualRole: null,
  isPreviewingAlphaGroup: false,
  setPreviewAlphaGroup: () => {},
  loading: true,
})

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
  const [actualRole, setActualRole] = useState<UserRole | null>(null)
  const [previewAlphaGroup, setPreviewAlphaGroupState] = useState(
    () => sessionStorage.getItem(PREVIEW_ROLE_KEY) === '1',
  )
  const [loading, setLoading] = useState(true)
  const mock = useMockAuth()

  function setPreviewAlphaGroup(enabled: boolean) {
    setPreviewAlphaGroupState(enabled)
    if (enabled) sessionStorage.setItem(PREVIEW_ROLE_KEY, '1')
    else sessionStorage.removeItem(PREVIEW_ROLE_KEY)
  }

  useEffect(() => {
    if (mock) {
      setActualRole(getMockRole())
      setLoading(false)
      return
    }

    let active = true

    async function syncSession(nextSession: Session | null) {
      if (!active) return
      if (!nextSession) {
        setSession(null)
        setActualRole(null)
        setPreviewAlphaGroup(false)
        setLoading(false)
        return
      }
      const { data } = await supabase.from('profiles').select('role').eq('id', nextSession.user.id).maybeSingle()
      if (!active) return
      setSession(nextSession)
      setActualRole(parseRole(data?.role))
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
  const isPreviewingAlphaGroup = actualRole === 'admin' && previewAlphaGroup
  const role: UserRole | null = isPreviewingAlphaGroup ? 'alpha_group' : actualRole

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        role,
        actualRole,
        isPreviewingAlphaGroup,
        setPreviewAlphaGroup,
        loading,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext)
}
