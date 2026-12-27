import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext'
import { supabase } from '../lib/supabaseClient'
import { IconEye, IconLogout, IconRefresh } from './icons'

export interface MpPlanInfo {
  id: string
  reason: string
  amount: number | null
  currency: string
  frequency: number
  frequencyType: string
  freeTrialDays: number
  checkoutUrl: string
}

function formatPrice(amount: number, currency: string) {
  return amount.toLocaleString('es-AR', { style: 'currency', currency, maximumFractionDigits: 0 })
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('es-AR')
}

// Pantalla de bloqueo total (sin menú ni barra lateral) para usuarios
// alpha_group nuevos o con suscripción vencida/cancelada. Valida siempre
// contra /api/subscriptions (que consulta la API de Mercado Pago).
export default function SubscriptionGate() {
  const { user, subscription, refreshAccountState, isPreviewingPaywall, setPreviewPaywall } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const [plan, setPlan] = useState<MpPlanInfo | null>(null)
  const [configured, setConfigured] = useState(true)
  const [loading, setLoading] = useState(true)
  const [checking, setChecking] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const preapprovalFromUrl = searchParams.get('preapproval_id')
  const returnedFromMp = Boolean(preapprovalFromUrl || searchParams.get('mp') === 'return')

  async function fetchSubscription(sync: boolean, preapprovalId?: string | null) {
    setError(null)
    setNotice(null)
    if (sync) setChecking(true)
    else setLoading(true)

    try {
      const { data } = await supabase.auth.getSession()
      const token = data.session?.access_token
      if (!token) return

      const params = new URLSearchParams()
      if (sync) params.set('sync', '1')
      if (preapprovalId) params.set('preapproval_id', preapprovalId)
      const qs = params.toString()

      const res = await fetch(`/api/subscriptions${qs ? `?${qs}` : ''}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error ?? 'No se pudo consultar el estado de la suscripción.')

      setConfigured(Boolean(json.configured))
      setPlan((json.plan as MpPlanInfo | null) ?? null)

      if (sync) {
        if (preapprovalFromUrl || searchParams.get('mp')) {
          const next = new URLSearchParams(searchParams)
          next.delete('preapproval_id')
          next.delete('mp')
          setSearchParams(next, { replace: true })
        }
        await refreshAccountState()
        if (!json.active && !isPreviewingPaywall) {
          setNotice(
            'Todavía no figura acreditada la suscripción en Mercado Pago. Si recién terminaste el proceso, aguardá unos segundos y volvé a verificar.',
          )
        }
      }
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setLoading(false)
      setChecking(false)
    }
  }

  useEffect(() => {
    fetchSubscription(returnedFromMp, preapprovalFromUrl)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const isExpired = Boolean(
    subscription &&
      (subscription.mp_preapproval_id ||
        subscription.status === 'cancelled' ||
        subscription.status === 'paused' ||
        subscription.current_period_end),
  )

  const trialDays = plan?.freeTrialDays ?? 7

  return (
    <div className="auth-screen gradient-bg">
      <div className="auth-card subscription-gate-card">
        <span className="tg-badge">AlphaGroup</span>

        {isExpired ? (
          <>
            <h1>Tu suscripción venció.</h1>
            <p>
              Renová tu suscripción en Mercado Pago para recuperar el acceso a Inversiones, Alertas, Préstamos y
              Objetivos.
              {subscription?.current_period_end && (
                <>
                  {' '}
                  <span className="tg-muted">(Venció el {formatDate(subscription.current_period_end)}.)</span>
                </>
              )}
            </p>
          </>
        ) : (
          <>
            <h1>
              {trialDays > 0 ? `Activá tu prueba gratis de ${trialDays} días.` : 'Activá tu suscripción de AlphaGroup.'}
            </h1>
            <p>
              Accedé a tu cartera de inversiones, alertas de Telegram, candidatos de rebote, préstamos y objetivos.
              {trialDays > 0 && ' Hoy no se te cobra nada y podés cancelar cuando quieras.'}
            </p>
          </>
        )}

        {plan?.amount != null && (
          <div className="subscription-price">
            <strong>{formatPrice(plan.amount, plan.currency)}</strong>
            <span> / mes{!isExpired && trialDays > 0 ? ` después de los ${trialDays} días gratis` : ''}</span>
          </div>
        )}

        {loading ? (
          <p className="auth-note">Cargando plan...</p>
        ) : !configured ? (
          <p className="error">
            La suscripción con Mercado Pago todavía no está configurada. Contactá al administrador.
          </p>
        ) : (
          <div className="subscription-gate-actions">
            {plan?.checkoutUrl && (
              <a href={plan.checkoutUrl} className="google-btn subscription-cta">
                {isExpired
                  ? 'Renovar en Mercado Pago'
                  : trialDays > 0
                    ? `Probar ${trialDays} días gratis en Mercado Pago`
                    : 'Suscribirme con Mercado Pago'}
              </a>
            )}
            <button
              type="button"
              className="gmail-scan-btn"
              disabled={checking}
              onClick={() => fetchSubscription(true)}
            >
              <IconRefresh size={14} /> {checking ? 'Verificando...' : 'Ya pagué, verificar estado'}
            </button>
          </div>
        )}

        {notice && <p className="auth-note">{notice}</p>}
        {error && <p className="error">{error}</p>}

        {user?.email && (
          <p className="auth-note">
            Sesión iniciada como <strong>{user.email}</strong>. Usá el mismo correo en Mercado Pago o aguardá a volver
            a la app al finalizar para activar tu cuenta al instante.
          </p>
        )}

        <div className="subscription-gate-footer">
          {isPreviewingPaywall && (
            <button type="button" className="gmail-scan-btn" onClick={() => setPreviewPaywall(false)}>
              <IconEye size={14} /> Salir de vista previa
            </button>
          )}
          <button type="button" className="gmail-scan-btn" onClick={() => supabase.auth.signOut()}>
            <IconLogout size={14} /> Salir
          </button>
        </div>
      </div>
    </div>
  )
}
