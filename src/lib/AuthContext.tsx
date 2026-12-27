import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import type { Subscription, UserRole } from '../types/database'
import { supabase } from './supabaseClient'

const PREVIEW_ROLE_KEY = 'previewAlphaGroup'
const PREVIEW_PAYWALL_KEY = 'previewPaywall'

interface AuthState {
  session: Session | null
  user: User | null
  role: UserRole | null
  actualRole: UserRole | null
  subscription: Subscription | null
  hasActiveSubscription: boolean
  tutorialCompleted: boolean
  tutorialOpen: boolean
  openTutorial: () => void
  completeTutorial: () => Promise<void>
  refreshAccountState: () => Promise<void>
  isPreviewingAlphaGroup: boolean
  setPreviewAlphaGroup: (enabled: boolean) => void
  isPreviewingPaywall: boolean
  setPreviewPaywall: (enabled: boolean) => void
  loading: boolean
}

const AuthContext = createContext<AuthState>({
  session: null,
  user: null,
  role: null,
  actualRole: null,
  subscription: null,
  hasActiveSubscription: false,
  tutorialCompleted: true,
  tutorialOpen: false,
  openTutorial: () => {},
  completeTutorial: async () => {},
  refreshAccountState: async () => {},
  isPreviewingAlphaGroup: false,
  setPreviewAlphaGroup: () => {},
  isPreviewingPaywall: false,
  setPreviewPaywall: () => {},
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

function isSubscriptionActive(sub: Subscription | null): boolean {
  if (!sub || sub.status === 'pending') return false
  if (!sub.current_period_end) return sub.status === 'authorized'
  return Date.parse(sub.current_period_end) > Date.now()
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
  const [subscription, setSubscription] = useState<Subscription | null>(null)
  const [tutorialCompleted, setTutorialCompleted] = useState(true)
  const [tutorialOpen, setTutorialOpen] = useState(false)
  const [previewAlphaGroup, setPreviewAlphaGroupState] = useState(
    () => sessionStorage.getItem(PREVIEW_ROLE_KEY) === '1',
  )
  const [previewPaywall, setPreviewPaywallState] = useState(
    () => sessionStorage.getItem(PREVIEW_PAYWALL_KEY) === '1',
  )
  const [loading, setLoading] = useState(true)
  const mock = useMockAuth()

  const setPreviewAlphaGroup = useCallback((enabled: boolean) => {
    setPreviewAlphaGroupState(enabled)
    if (enabled) sessionStorage.setItem(PREVIEW_ROLE_KEY, '1')
    else {
      sessionStorage.removeItem(PREVIEW_ROLE_KEY)
      setPreviewPaywallState(false)
      sessionStorage.removeItem(PREVIEW_PAYWALL_KEY)
    }
  }, [])

  const setPreviewPaywall = useCallback((enabled: boolean) => {
    setPreviewPaywallState(enabled)
    if (enabled) sessionStorage.setItem(PREVIEW_PAYWALL_KEY, '1')
    else sessionStorage.removeItem(PREVIEW_PAYWALL_KEY)
  }, [])

  const fetchAccountForUser = useCallback(async (userId: string) => {
    const [{ data: profile }, { data: sub }] = await Promise.all([
      supabase.from('profiles').select('role, tutorial_completed_at').eq('id', userId).maybeSingle(),
      supabase.from('subscriptions').select('*').eq('user_id', userId).maybeSingle(),
    ])
    const parsedRole = parseRole(profile?.role)
    const done = Boolean(profile?.tutorial_completed_at)
    setActualRole(parsedRole)
    setSubscription((sub as Subscription | null) ?? null)
    setTutorialCompleted(done)
    if (!done) setTutorialOpen(true)
  }, [])

  const refreshAccountState = useCallback(async () => {
    if (mock) return
    const { data } = await supabase.auth.getSession()
    const currentUser = data.session?.user
    if (!currentUser) return
    await fetchAccountForUser(currentUser.id)
  }, [mock, fetchAccountForUser])

  const openTutorial = useCallback(() => {
    setTutorialOpen(true)
  }, [])

  const completeTutorial = useCallback(async () => {
    setTutorialOpen(false)
    if (tutorialCompleted || mock) {
      setTutorialCompleted(true)
      return
    }
    const userId = session?.user.id
    setTutorialCompleted(true)
    if (userId) {
      await supabase
        .from('profiles')
        .update({ tutorial_completed_at: new Date().toISOString() })
        .eq('id', userId)
    }
  }, [tutorialCompleted, mock, session])

  useEffect(() => {
    if (mock) {
      setActualRole(getMockRole())
      setTutorialCompleted(true)
      setLoading(false)
      return
    }

    let active = true

    async function syncSession(nextSession: Session | null) {
      if (!active) return
      if (!nextSession) {
        setSession(null)
        setActualRole(null)
        setSubscription(null)
        setTutorialCompleted(true)
        setTutorialOpen(false)
        setPreviewAlphaGroup(false)
        setPreviewPaywall(false)
        setLoading(false)
        return
      }
      await fetchAccountForUser(nextSession.user.id)
      if (!active) return
      setSession(nextSession)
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
  }, [mock, fetchAccountForUser, setPreviewAlphaGroup, setPreviewPaywall])

  const user = mock ? MOCK_USER : (session?.user ?? null)
  const isPreviewingAlphaGroup = actualRole === 'admin' && previewAlphaGroup
  const isPreviewingPaywall = actualRole === 'admin' && previewPaywall
  const role: UserRole | null = isPreviewingAlphaGroup ? 'alpha_group' : actualRole
  const hasActiveSubscription = actualRole !== 'alpha_group' || isSubscriptionActive(subscription)

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        role,
        actualRole,
        subscription,
        hasActiveSubscription,
        tutorialCompleted,
        tutorialOpen,
        openTutorial,
        completeTutorial,
        refreshAccountState,
        isPreviewingAlphaGroup,
        setPreviewAlphaGroup,
        isPreviewingPaywall,
        setPreviewPaywall,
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
