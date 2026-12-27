import type { ReactNode } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext'
import SubscriptionGate from './SubscriptionGate'

export default function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, role, hasActiveSubscription, isPreviewingPaywall, loading } = useAuth()

  if (loading) return null
  if (!user) return <Navigate to="/login" replace />

  // Usuarios alpha_group sin suscripción vigente (nuevos o vencidos) no
  // acceden al Layout ni al menú: ven exclusivamente la pantalla de pago/renovación.
  if (isPreviewingPaywall || (role === 'alpha_group' && !hasActiveSubscription)) {
    return <SubscriptionGate />
  }

  return <>{children}</>
}
