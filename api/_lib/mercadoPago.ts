// Integración con Mercado Pago Suscripciones (preapproval_plan / preapproval).
// Toda validación ocurre server-to-server contra la API de Mercado Pago con
// MP_ACCESS_TOKEN; nunca se confía en parámetros del navegador ni en el body
// del webhook sin verificar contra MP.
import { createHmac, timingSafeEqual } from 'node:crypto'
import type { VercelRequest } from '@vercel/node'

const MP_API_BASE = 'https://api.mercadopago.com'
const PLAN_CACHE_TTL_MS = 10 * 60 * 1000
// Margen de gracia de 24h sobre next_payment_date para evitar cortes por
// demoras de acreditación o reintento el día del débito mensual.
const PERIOD_GRACE_MS = 24 * 60 * 60 * 1000

export interface MpPlanPublicInfo {
  id: string
  reason: string
  amount: number | null
  currency: string
  frequency: number
  frequencyType: string
  freeTrialDays: number
  checkoutUrl: string
}

export interface MpPreapproval {
  id: string
  preapproval_plan_id?: string | null
  payer_email?: string | null
  external_reference?: string | null
  status: string
  date_created?: string | null
  next_payment_date?: string | null
  auto_recurring?: {
    free_trial?: {
      frequency?: number
      frequency_type?: string
    } | null
  } | null
}

export interface MpAuthorizedPayment {
  id: string | number
  preapproval_id?: string | null
  status?: string | null
}

export function getMpConfig() {
  const accessToken = process.env.MP_ACCESS_TOKEN?.trim() || ''
  const planId = process.env.MP_PLAN_ID?.trim() || ''
  const webhookSecret = process.env.MP_WEBHOOK_SECRET?.trim() || ''
  return {
    configured: Boolean(accessToken && planId),
    accessToken,
    planId,
    webhookSecret,
  }
}

let planCache: { planId: string; fetchedAt: number; info: MpPlanPublicInfo } | null = null

export async function fetchMpPlanInfo(accessToken: string, planId: string): Promise<MpPlanPublicInfo> {
  if (planCache && planCache.planId === planId && Date.now() - planCache.fetchedAt < PLAN_CACHE_TTL_MS) {
    return planCache.info
  }

  const res = await fetch(`${MP_API_BASE}/preapproval_plan/${encodeURIComponent(planId)}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  if (!res.ok) {
    throw new Error(`No se pudo consultar el plan en Mercado Pago (${res.status}).`)
  }
  const json = (await res.json()) as {
    id: string
    reason?: string
    init_point?: string
    auto_recurring?: {
      transaction_amount?: number
      currency_id?: string
      frequency?: number
      frequency_type?: string
      free_trial?: { frequency?: number; frequency_type?: string } | null
    }
  }

  const freeTrial = json.auto_recurring?.free_trial
  const freeTrialDays =
    freeTrial?.frequency && freeTrial.frequency_type === 'days'
      ? freeTrial.frequency
      : freeTrial?.frequency && freeTrial.frequency_type === 'months'
        ? freeTrial.frequency * 30
        : 0

  const info: MpPlanPublicInfo = {
    id: json.id ?? planId,
    reason: json.reason ?? 'Suscripción AlphaGroup',
    amount: json.auto_recurring?.transaction_amount ?? null,
    currency: json.auto_recurring?.currency_id ?? 'ARS',
    frequency: json.auto_recurring?.frequency ?? 1,
    frequencyType: json.auto_recurring?.frequency_type ?? 'months',
    freeTrialDays,
    checkoutUrl:
      json.init_point ?? `https://www.mercadopago.com.ar/subscriptions/checkout?preapproval_plan_id=${encodeURIComponent(planId)}`,
  }

  planCache = { planId, fetchedAt: Date.now(), info }
  return info
}

export async function fetchMpPreapproval(accessToken: string, preapprovalId: string): Promise<MpPreapproval | null> {
  const res = await fetch(`${MP_API_BASE}/preapproval/${encodeURIComponent(preapprovalId)}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  if (res.status === 404) return null
  if (!res.ok) {
    throw new Error(`No se pudo consultar la suscripción en Mercado Pago (${res.status}).`)
  }
  return (await res.json()) as MpPreapproval
}

export async function fetchMpAuthorizedPayment(
  accessToken: string,
  paymentId: string,
): Promise<MpAuthorizedPayment | null> {
  const res = await fetch(`${MP_API_BASE}/authorized_payments/${encodeURIComponent(paymentId)}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  if (res.status === 404) return null
  if (!res.ok) {
    throw new Error(`No se pudo consultar el pago autorizado en Mercado Pago (${res.status}).`)
  }
  return (await res.json()) as MpAuthorizedPayment
}

export async function searchMpPreapprovalsByEmail(
  accessToken: string,
  planId: string,
  email: string,
): Promise<MpPreapproval[]> {
  const params = new URLSearchParams({
    preapproval_plan_id: planId,
    payer_email: email,
    sort: 'date_created:desc',
    limit: '5',
  })
  const res = await fetch(`${MP_API_BASE}/preapproval/search?${params}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  if (!res.ok) return []
  const json = (await res.json()) as { results?: MpPreapproval[] }
  return json.results ?? []
}

export async function cancelMpPreapproval(accessToken: string, preapprovalId: string): Promise<MpPreapproval> {
  const res = await fetch(`${MP_API_BASE}/preapproval/${encodeURIComponent(preapprovalId)}`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ status: 'cancelled' }),
  })
  if (!res.ok) {
    throw new Error(`No se pudo cancelar la suscripción en Mercado Pago (${res.status}).`)
  }
  return (await res.json()) as MpPreapproval
}

export type NormalizedSubStatus = 'pending' | 'authorized' | 'paused' | 'cancelled'

export function normalizeMpStatus(status: string | null | undefined): NormalizedSubStatus {
  if (status === 'authorized' || status === 'paused' || status === 'cancelled' || status === 'pending') {
    return status
  }
  return 'pending'
}

export function computePeriodEnd(
  preapproval: MpPreapproval,
  existingPeriodEnd: string | null,
  fallbackTrialDays = 7,
): string | null {
  const status = normalizeMpStatus(preapproval.status)
  if (status === 'pending') return null
  if (status === 'cancelled' || status === 'paused') {
    return existingPeriodEnd
  }

  // status === 'authorized'
  if (preapproval.next_payment_date) {
    const nextMs = Date.parse(preapproval.next_payment_date)
    if (Number.isFinite(nextMs)) {
      return new Date(nextMs + PERIOD_GRACE_MS).toISOString()
    }
  }

  const baseMs = preapproval.date_created && Number.isFinite(Date.parse(preapproval.date_created))
    ? Date.parse(preapproval.date_created)
    : Date.now()
  const trialDays =
    preapproval.auto_recurring?.free_trial?.frequency &&
    preapproval.auto_recurring.free_trial.frequency_type === 'days'
      ? preapproval.auto_recurring.free_trial.frequency
      : fallbackTrialDays
  const days = trialDays > 0 ? trialDays : 30
  return new Date(baseMs + days * 86_400_000 + PERIOD_GRACE_MS).toISOString()
}

// Verificación oficial de firma HMAC-SHA256 de webhooks de Mercado Pago:
// header `x-signature: ts=<ts>,v1=<hash>` y `x-request-id: <uuid>`.
export function verifyMpWebhookSignature(req: VercelRequest, secret: string, dataId: string | null): boolean {
  const sigHeader = typeof req.headers['x-signature'] === 'string' ? req.headers['x-signature'] : ''
  const requestId = typeof req.headers['x-request-id'] === 'string' ? req.headers['x-request-id'] : ''
  if (!sigHeader) return false

  let ts = ''
  let v1 = ''
  for (const part of sigHeader.split(',')) {
    const [k, v] = part.split('=').map((s) => s.trim())
    if (k === 'ts') ts = v ?? ''
    if (k === 'v1') v1 = v ?? ''
  }
  if (!ts || !v1) return false

  const pieces: string[] = []
  if (dataId) pieces.push(`id:${dataId.toLowerCase()};`)
  if (requestId) pieces.push(`request-id:${requestId};`)
  pieces.push(`ts:${ts};`)
  const manifest = pieces.join('')

  const expected = createHmac('sha256', secret).update(manifest).digest('hex')
  const expectedBuf = Buffer.from(expected, 'utf8')
  const receivedBuf = Buffer.from(v1, 'utf8')
  if (expectedBuf.length !== receivedBuf.length) return false
  return timingSafeEqual(expectedBuf, receivedBuf)
}
