import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext'
import { supabase } from '../lib/supabaseClient'
import { IconBank, IconCheck, IconEye, IconLogout, IconMercadoPago, IconRefresh } from './icons'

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

export interface TransferInfo {
  alias: string | null
  cbu: string | null
  holder: string | null
  bank: string | null
  contact: string | null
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
  const [transfer, setTransfer] = useState<TransferInfo | null>(null)
  const [transferOpen, setTransferOpen] = useState(false)
  const [copiedField, setCopiedField] = useState<string | null>(null)
  const [configured, setConfigured] = useState(true)
  const [loading, setLoading] = useState(true)
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const preapprovalFromUrl = searchParams.get('preapproval_id')
  const returnedFromMp = Boolean(preapprovalFromUrl || searchParams.get('mp') === 'return')

  async function fetchSubscription(sync: boolean, preapprovalId?: string | null) {
    setError(null)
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
      setTransfer((json.transfer as TransferInfo | null) ?? null)

      if (sync) {
        if (preapprovalFromUrl || searchParams.get('mp')) {
          const next = new URLSearchParams(searchParams)
          next.delete('preapproval_id')
          next.delete('mp')
          setSearchParams(next, { replace: true })
        }
        await refreshAccountState()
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

  async function copyValue(label: string, value: string) {
    try {
      await navigator.clipboard.writeText(value)
      setCopiedField(label)
      setTimeout(() => setCopiedField((prev) => (prev === label ? null : prev)), 2000)
    } catch {
      // ignore clipboard errors on unsupported contexts
    }
  }

  return (
    <div className="auth-screen gradient-bg">
      <div className="auth-card subscription-gate-card">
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
                <IconMercadoPago size={20} />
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
              onClick={() => setTransferOpen((o) => !o)}
              aria-expanded={transferOpen}
            >
              <IconBank size={14} /> {transferOpen ? 'Ocultar datos de transferencia' : 'Pagar por transferencia'}
            </button>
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

        {transferOpen && (
          <div className="transfer-box">
            <strong>Transferencia bancaria (1 mes)</strong>
            {plan?.amount != null && (
              <p className="transfer-amount">
                Monto: <strong>{formatPrice(plan.amount, plan.currency)}</strong>
              </p>
            )}
            {transfer ? (
              <dl className="transfer-details">
                {transfer.alias && (
                  <div className="transfer-row">
                    <dt>Alias</dt>
                    <dd>
                      <code>{transfer.alias}</code>
                      <button
                        type="button"
                        className="transfer-copy-btn"
                        onClick={() => copyValue('alias', transfer.alias!)}
                      >
                        {copiedField === 'alias' ? (
                          <>
                            <IconCheck size={12} /> Copiado
                          </>
                        ) : (
                          'Copiar'
                        )}
                      </button>
                    </dd>
                  </div>
                )}
                {transfer.cbu && (
                  <div className="transfer-row">
                    <dt>CBU / CVU</dt>
                    <dd>
                      <code>{transfer.cbu}</code>
                      <button
                        type="button"
                        className="transfer-copy-btn"
                        onClick={() => copyValue('cbu', transfer.cbu!)}
                      >
                        {copiedField === 'cbu' ? (
                          <>
                            <IconCheck size={12} /> Copiado
                          </>
                        ) : (
                          'Copiar'
                        )}
                      </button>
                    </dd>
                  </div>
                )}
                {transfer.holder && (
                  <div className="transfer-row">
                    <dt>Titular</dt>
                    <dd>{transfer.holder}</dd>
                  </div>
                )}
                {transfer.bank && (
                  <div className="transfer-row">
                    <dt>Entidad</dt>
                    <dd>{transfer.bank}</dd>
                  </div>
                )}
                {transfer.contact && (
                  <div className="transfer-row">
                    <dt>Enviar comprobante</dt>
                    <dd>{transfer.contact}</dd>
                  </div>
                )}
              </dl>
            ) : (
              <p className="transfer-hint">
                Solicitá el alias o CBU al administrador para transferir el abono mensual.
              </p>
            )}
            <p className="transfer-hint">
              Enviá el comprobante indicando tu correo <strong>{user?.email}</strong>. Apenas lo verifiquemos
              habilitamos tu mes de acceso y podés tocar &quot;Ya pagué, verificar estado&quot;.
            </p>
          </div>
        )}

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
