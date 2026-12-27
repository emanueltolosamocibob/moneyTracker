import { createClient } from '@supabase/supabase-js'

export type UserRole = 'admin' | 'standard' | 'alpha_group'

export interface AuthenticatedUser {
  userId: string
  email: string | null
  role: UserRole
  hasActiveSubscription: boolean
}

// Service role: bypassa RLS. Solo se usa server-side (funciones de Vercel),
// nunca se expone al cliente. Sin generic `Database` por el mismo motivo que
// en src/lib/supabaseClient.ts (ver ese archivo).
export function supabaseAdmin() {
  return createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
}

export async function getUserIdFromRequest(authHeader: string | undefined) {
  if (!authHeader?.startsWith('Bearer ')) return null
  const token = authHeader.slice('Bearer '.length)
  const client = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_ANON_KEY!)
  const { data, error } = await client.auth.getUser(token)
  if (error || !data.user) return null
  return data.user.id
}

function parseRole(value: unknown): UserRole {
  if (value === 'admin' || value === 'standard' || value === 'alpha_group') return value
  return 'alpha_group'
}

export function isSubscriptionActive(
  sub: { status?: string | null; current_period_end?: string | null } | null | undefined,
): boolean {
  if (!sub || sub.status === 'pending') return false
  if (!sub.current_period_end) return sub.status === 'authorized'
  return Date.parse(sub.current_period_end) > Date.now()
}

export async function getUserAuthFromRequest(authHeader: string | undefined): Promise<AuthenticatedUser | null> {
  const userId = await getUserIdFromRequest(authHeader)
  if (!userId) return null

  const admin = supabaseAdmin()
  const [{ data: profile }, { data: subscription }] = await Promise.all([
    admin.from('profiles').select('role, email').eq('id', userId).maybeSingle(),
    admin.from('subscriptions').select('status, current_period_end').eq('user_id', userId).maybeSingle(),
  ])

  const role = parseRole(profile?.role)
  const hasActiveSubscription = role !== 'alpha_group' || isSubscriptionActive(subscription)
  return {
    userId,
    email: (profile?.email as string | null) ?? null,
    role,
    hasActiveSubscription,
  }
}

// Las alertas de Telegram se sincronizan bajo la cuenta `admin` dueña de
// TELEGRAM_SESSION. Los usuarios `alpha_group` consumen ese mismo feed en
// modo solo lectura sin duplicar filas ni disparar syncs contra Telegram.
export async function getTelegramFeedOwnerId(
  admin: ReturnType<typeof supabaseAdmin>,
  chatId: string,
): Promise<string | null> {
  const { data: admins } = await admin.from('profiles').select('id').eq('role', 'admin').order('created_at', { ascending: true })
  const adminIds = (admins ?? []).map((row) => row.id as string)
  if (adminIds.length === 0) return null
  if (adminIds.length === 1) return adminIds[0]

  const { data: state } = await admin
    .from('telegram_sync_state')
    .select('user_id')
    .eq('chat_id', chatId)
    .in('user_id', adminIds)
    .order('last_synced_at', { ascending: false, nullsFirst: false })
    .limit(1)
    .maybeSingle()

  return (state?.user_id as string | undefined) ?? adminIds[0]
}
