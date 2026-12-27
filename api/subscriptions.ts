import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getUserAuthFromRequest, isSubscriptionActive, supabaseAdmin } from './_lib/supabaseAdmin.js'
import {
  cancelMpPreapproval,
  computePeriodEnd,
  fetchMpAuthorizedPayment,
  fetchMpPlanInfo,
  fetchMpPreapproval,
  getMpConfig,
  normalizeMpStatus,
  searchMpPreapprovalsByEmail,
  verifyMpWebhookSignature,
  type MpPreapproval,
} from './_lib/mercadoPago.js'

// Función 12 de 12 del plan Hobby de Vercel: concentra toda la gestión de
// suscripciones y administración de usuarios en un único archivo:
//   - POST ?source=mp-webhook : webhook firmado de Mercado Pago
//   - GET  ?scope=admin       : listado de usuarios y suscripciones (solo admin)
//   - POST ?scope=admin       : habilitar +30 días por transferencia o revocar (solo admin)
//   - GET                     : estado de suscripción + datos del plan + datos de transferencia
//   - DELETE                  : cancelación de la suscripción del usuario en MP

interface TransferInfo {
  alias: string | null
  cbu: string | null
  holder: string | null
  bank: string | null
  contact: string | null
}

function getTransferInfo(): TransferInfo | null {
  const alias = process.env.TRANSFER_ALIAS?.trim() || null
  const cbu = process.env.TRANSFER_CBU?.trim() || null
  const holder = process.env.TRANSFER_HOLDER?.trim() || null
  const bank = process.env.TRANSFER_BANK?.trim() || null
  const contact = process.env.TRANSFER_CONTACT?.trim() || null
  if (!alias && !cbu && !holder && !bank && !contact) return null
  return { alias, cbu, holder, bank, contact }
}

interface SubscriptionRow {
  user_id: string
  mp_preapproval_id: string | null
  mp_plan_id: string | null
  mp_payer_email: string | null
  status: string
  current_period_end: string | null
}

async function upsertFromPreapproval(
  userId: string,
  preapproval: MpPreapproval,
  existing: SubscriptionRow | null,
  fallbackTrialDays: number,
): Promise<SubscriptionRow> {
  const status = normalizeMpStatus(preapproval.status)
  const currentPeriodEnd = computePeriodEnd(preapproval, existing?.current_period_end ?? null, fallbackTrialDays)
  const row = {
    user_id: userId,
    mp_preapproval_id: preapproval.id,
    mp_plan_id: preapproval.preapproval_plan_id ?? existing?.mp_plan_id ?? null,
    mp_payer_email: preapproval.payer_email ?? existing?.mp_payer_email ?? null,
    status,
    current_period_end: currentPeriodEnd,
    updated_at: new Date().toISOString(),
  }

  const { error } = await supabaseAdmin().from('subscriptions').upsert(row, { onConflict: 'user_id' })
  if (error) throw new Error(error.message)
  return row
}

async function handleWebhook(req: VercelRequest, res: VercelResponse) {
  const cfg = getMpConfig()
  if (!cfg.configured) {
    res.status(503).json({ error: 'Mercado Pago no está configurado.' })
    return
  }

  const body = (req.body ?? {}) as { type?: string; action?: string; data?: { id?: string | number } }
  const queryDataId = typeof req.query['data.id'] === 'string' ? req.query['data.id'] : null
  const bodyDataId = body.data?.id != null ? String(body.data.id) : null
  const dataId = queryDataId ?? bodyDataId
  const topic = body.type ?? (typeof req.query.type === 'string' ? req.query.type : typeof req.query.topic === 'string' ? req.query.topic : '')

  if (cfg.webhookSecret && !verifyMpWebhookSignature(req, cfg.webhookSecret, dataId)) {
    res.status(401).json({ error: 'Firma de webhook inválida.' })
    return
  }

  if (!dataId) {
    res.status(200).json({ ok: true, ignored: 'missing_data_id' })
    return
  }

  try {
    let preapprovalId: string | null = null
    if (topic === 'subscription_preapproval' || topic === 'preapproval') {
      preapprovalId = dataId
    } else if (topic === 'subscription_authorized_payment' || topic === 'authorized_payment') {
      const payment = await fetchMpAuthorizedPayment(cfg.accessToken, dataId)
      preapprovalId = payment?.preapproval_id ?? null
    } else {
      res.status(200).json({ ok: true, ignored: topic || 'unknown_topic' })
      return
    }

    if (!preapprovalId) {
      res.status(200).json({ ok: true, ignored: 'no_preapproval_id' })
      return
    }

    const preapproval = await fetchMpPreapproval(cfg.accessToken, preapprovalId)
    if (!preapproval) {
      res.status(200).json({ ok: true, ignored: 'preapproval_not_found' })
      return
    }

    if (preapproval.preapproval_plan_id && preapproval.preapproval_plan_id !== cfg.planId) {
      res.status(200).json({ ok: true, ignored: 'other_plan' })
      return
    }

    const admin = supabaseAdmin()
    const { data: existingByMp } = await admin
      .from('subscriptions')
      .select('user_id, mp_preapproval_id, mp_plan_id, mp_payer_email, status, current_period_end')
      .eq('mp_preapproval_id', preapproval.id)
      .maybeSingle()

    let targetUserId: string | null = (existingByMp?.user_id as string | undefined) ?? null
    let existingRow: SubscriptionRow | null = (existingByMp as SubscriptionRow | null) ?? null

    if (!targetUserId && preapproval.external_reference) {
      const { data: profileByRef } = await admin
        .from('profiles')
        .select('id')
        .eq('id', preapproval.external_reference)
        .maybeSingle()
      if (profileByRef?.id) targetUserId = profileByRef.id as string
    }

    if (!targetUserId && preapproval.payer_email) {
      const { data: profileByEmail } = await admin
        .from('profiles')
        .select('id')
        .ilike('email', preapproval.payer_email)
        .maybeSingle()
      if (profileByEmail?.id) targetUserId = profileByEmail.id as string
    }

    if (!targetUserId) {
      console.log(`[mp-webhook] preapproval=${preapproval.id} sin usuario asociado todavía (email=${preapproval.payer_email ?? 'n/a'})`)
      res.status(200).json({ ok: true, unmatched: true })
      return
    }

    if (!existingRow) {
      const { data: existingByUser } = await admin
        .from('subscriptions')
        .select('user_id, mp_preapproval_id, mp_plan_id, mp_payer_email, status, current_period_end')
        .eq('user_id', targetUserId)
        .maybeSingle()
      existingRow = (existingByUser as SubscriptionRow | null) ?? null
    }

    const plan = await fetchMpPlanInfo(cfg.accessToken, cfg.planId)
    await upsertFromPreapproval(targetUserId, preapproval, existingRow, plan.freeTrialDays)
    res.status(200).json({ ok: true })
  } catch (err) {
    console.error('[mp-webhook] error:', err)
    res.status(500).json({ error: (err as Error).message })
  }
}

async function handleGet(req: VercelRequest, res: VercelResponse) {
  const auth = await getUserAuthFromRequest(req.headers.authorization)
  if (!auth) {
    res.status(401).json({ error: 'Unauthorized' })
    return
  }

  const cfg = getMpConfig()
  const admin = supabaseAdmin()

  const { data: currentSub } = await admin
    .from('subscriptions')
    .select('user_id, mp_preapproval_id, mp_plan_id, mp_payer_email, status, current_period_end')
    .eq('user_id', auth.userId)
    .maybeSingle()

  let subscription: SubscriptionRow | null = (currentSub as SubscriptionRow | null) ?? null

  const transfer = getTransferInfo()

  if (!cfg.configured) {
    res.status(200).json({
      configured: false,
      plan: null,
      transfer,
      subscription,
      active: auth.role !== 'alpha_group' || isSubscriptionActive(subscription),
    })
    return
  }

  try {
    const plan = await fetchMpPlanInfo(cfg.accessToken, cfg.planId)
    const shouldSync = req.query.sync === '1'
    const returnedPreapprovalId =
      typeof req.query.preapproval_id === 'string' ? req.query.preapproval_id.trim() : ''

    if (shouldSync) {
      let mpPreapproval: MpPreapproval | null = null

      if (returnedPreapprovalId) {
        const candidate = await fetchMpPreapproval(cfg.accessToken, returnedPreapprovalId)
        if (candidate && (!candidate.preapproval_plan_id || candidate.preapproval_plan_id === cfg.planId)) {
          // Evita que un usuario se apropie del preapproval_id de otro.
          const { data: owner } = await admin
            .from('subscriptions')
            .select('user_id')
            .eq('mp_preapproval_id', candidate.id)
            .maybeSingle()
          if (!owner || owner.user_id === auth.userId) {
            mpPreapproval = candidate
          }
        }
      } else if (subscription?.mp_preapproval_id) {
        mpPreapproval = await fetchMpPreapproval(cfg.accessToken, subscription.mp_preapproval_id)
      } else if (auth.email) {
        const matches = await searchMpPreapprovalsByEmail(cfg.accessToken, cfg.planId, auth.email)
        const preferred = matches.find((m) => m.status === 'authorized') ?? matches[0] ?? null
        if (preferred) {
          const { data: owner } = await admin
            .from('subscriptions')
            .select('user_id')
            .eq('mp_preapproval_id', preferred.id)
            .maybeSingle()
          if (!owner || owner.user_id === auth.userId) {
            mpPreapproval = preferred
          }
        }
      }

      if (mpPreapproval) {
        subscription = await upsertFromPreapproval(auth.userId, mpPreapproval, subscription, plan.freeTrialDays)
      }
    }

    res.status(200).json({
      configured: true,
      plan,
      transfer,
      subscription,
      active: auth.role !== 'alpha_group' || isSubscriptionActive(subscription),
    })
  } catch (err) {
    res.status(502).json({ error: (err as Error).message })
  }
}

async function handleDelete(req: VercelRequest, res: VercelResponse) {
  const auth = await getUserAuthFromRequest(req.headers.authorization)
  if (!auth) {
    res.status(401).json({ error: 'Unauthorized' })
    return
  }

  const cfg = getMpConfig()
  if (!cfg.configured) {
    res.status(503).json({ error: 'Mercado Pago no está configurado.' })
    return
  }

  const admin = supabaseAdmin()
  const { data: sub } = await admin
    .from('subscriptions')
    .select('user_id, mp_preapproval_id, mp_plan_id, mp_payer_email, status, current_period_end')
    .eq('user_id', auth.userId)
    .maybeSingle()

  if (!sub?.mp_preapproval_id) {
    res.status(404).json({ error: 'No tenés una suscripción activa para cancelar.' })
    return
  }

  try {
    const cancelled = await cancelMpPreapproval(cfg.accessToken, sub.mp_preapproval_id as string)
    const plan = await fetchMpPlanInfo(cfg.accessToken, cfg.planId)
    const updated = await upsertFromPreapproval(auth.userId, cancelled, sub as SubscriptionRow, plan.freeTrialDays)
    res.status(200).json({
      ok: true,
      subscription: updated,
      active: auth.role !== 'alpha_group' || isSubscriptionActive(updated),
    })
  } catch (err) {
    res.status(502).json({ error: (err as Error).message })
  }
}

async function handleAdminGet(req: VercelRequest, res: VercelResponse) {
  const auth = await getUserAuthFromRequest(req.headers.authorization)
  if (!auth) {
    res.status(401).json({ error: 'Unauthorized' })
    return
  }
  if (auth.role !== 'admin') {
    res.status(403).json({ error: 'Forbidden' })
    return
  }

  const admin = supabaseAdmin()
  const [{ data: profiles, error: profilesErr }, { data: subs, error: subsErr }] = await Promise.all([
    admin
      .from('profiles')
      .select('id, email, full_name, role, created_at')
      .order('created_at', { ascending: false }),
    admin
      .from('subscriptions')
      .select('user_id, mp_preapproval_id, mp_payer_email, status, current_period_end, updated_at'),
  ])

  if (profilesErr) {
    res.status(500).json({ error: profilesErr.message })
    return
  }
  if (subsErr) {
    res.status(500).json({ error: subsErr.message })
    return
  }

  const subByUser = new Map(
    (subs ?? []).map((s) => [
      s.user_id as string,
      s as {
        user_id: string
        mp_preapproval_id: string | null
        mp_payer_email: string | null
        status: string
        current_period_end: string | null
        updated_at: string
      },
    ]),
  )

  const users = (profiles ?? []).map((p) => {
    const sub = subByUser.get(p.id as string) ?? null
    const active = p.role !== 'alpha_group' || isSubscriptionActive(sub)
    const source: 'mercadopago' | 'transfer' | null = !sub
      ? null
      : sub.mp_preapproval_id
        ? 'mercadopago'
        : 'transfer'
    return {
      id: p.id as string,
      email: p.email as string,
      fullName: (p.full_name as string | null) ?? null,
      role: p.role as string,
      createdAt: p.created_at as string,
      subscription: sub
        ? {
            status: sub.status,
            currentPeriodEnd: sub.current_period_end,
            source,
            updatedAt: sub.updated_at,
          }
        : null,
      active,
    }
  })

  res.status(200).json({ users })
}

async function handleAdminPost(req: VercelRequest, res: VercelResponse) {
  const auth = await getUserAuthFromRequest(req.headers.authorization)
  if (!auth) {
    res.status(401).json({ error: 'Unauthorized' })
    return
  }
  if (auth.role !== 'admin') {
    res.status(403).json({ error: 'Forbidden' })
    return
  }

  const { userId: targetUserId, action, days } = (req.body ?? {}) as {
    userId?: string
    action?: string
    days?: number
  }
  if (!targetUserId || typeof targetUserId !== 'string') {
    res.status(400).json({ error: 'Falta userId.' })
    return
  }
  if (action !== 'grant_month' && action !== 'revoke') {
    res.status(400).json({ error: 'Acción inválida.' })
    return
  }

  const admin = supabaseAdmin()
  const { data: targetProfile } = await admin
    .from('profiles')
    .select('id, email, role')
    .eq('id', targetUserId)
    .maybeSingle()

  if (!targetProfile) {
    res.status(404).json({ error: 'Usuario no encontrado.' })
    return
  }
  if (targetProfile.role === 'admin') {
    res.status(400).json({ error: 'No se modifica la suscripción de una cuenta admin.' })
    return
  }

  const { data: existingSub } = await admin
    .from('subscriptions')
    .select('user_id, mp_preapproval_id, mp_plan_id, mp_payer_email, status, current_period_end')
    .eq('user_id', targetUserId)
    .maybeSingle()

  const nowMs = Date.now()
  const nowIso = new Date(nowMs).toISOString()

  if (action === 'grant_month') {
    const grantDays = Number.isFinite(days) && (days as number) > 0 && (days as number) <= 365 ? Math.round(days as number) : 30
    const existingEndMs = existingSub?.current_period_end ? Date.parse(existingSub.current_period_end as string) : 0
    const baseMs = Number.isFinite(existingEndMs) && existingEndMs > nowMs ? existingEndMs : nowMs
    const nextPeriodEnd = new Date(baseMs + grantDays * 86_400_000).toISOString()

    const { error: upsertErr } = await admin.from('subscriptions').upsert(
      {
        user_id: targetUserId,
        mp_preapproval_id: (existingSub?.mp_preapproval_id as string | null) ?? null,
        mp_plan_id: (existingSub?.mp_plan_id as string | null) ?? null,
        mp_payer_email: (existingSub?.mp_payer_email as string | null) ?? (targetProfile.email as string),
        status: 'authorized',
        current_period_end: nextPeriodEnd,
        updated_at: nowIso,
      },
      { onConflict: 'user_id' },
    )
    if (upsertErr) {
      res.status(500).json({ error: upsertErr.message })
      return
    }
    res.status(200).json({ ok: true, currentPeriodEnd: nextPeriodEnd, status: 'authorized' })
    return
  }

  // action === 'revoke'
  const { error: revokeErr } = await admin.from('subscriptions').upsert(
    {
      user_id: targetUserId,
      mp_preapproval_id: (existingSub?.mp_preapproval_id as string | null) ?? null,
      mp_plan_id: (existingSub?.mp_plan_id as string | null) ?? null,
      mp_payer_email: (existingSub?.mp_payer_email as string | null) ?? (targetProfile.email as string),
      status: 'cancelled',
      current_period_end: nowIso,
      updated_at: nowIso,
    },
    { onConflict: 'user_id' },
  )
  if (revokeErr) {
    res.status(500).json({ error: revokeErr.message })
    return
  }
  res.status(200).json({ ok: true, currentPeriodEnd: nowIso, status: 'cancelled' })
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.query.source === 'mp-webhook') {
    if (req.method !== 'POST') {
      res.status(405).json({ error: 'Method not allowed' })
      return
    }
    await handleWebhook(req, res)
    return
  }

  if (req.query.scope === 'admin') {
    if (req.method === 'GET') {
      await handleAdminGet(req, res)
      return
    }
    if (req.method === 'POST') {
      await handleAdminPost(req, res)
      return
    }
    res.status(405).json({ error: 'Method not allowed' })
    return
  }

  if (req.method === 'GET') {
    await handleGet(req, res)
    return
  }

  if (req.method === 'DELETE') {
    await handleDelete(req, res)
    return
  }

  res.status(405).json({ error: 'Method not allowed' })
}
