import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getUserAuthFromRequest, supabaseAdmin } from '../_lib/supabaseAdmin.js'

// Llamado desde AuthCallback justo después del OAuth de Google, con el
// refresh_token de Gmail que Supabase capturó en la sesión inicial.
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' })
    return
  }

  const auth = await getUserAuthFromRequest(req.headers.authorization)
  if (!auth) {
    res.status(401).json({ error: 'Unauthorized' })
    return
  }

  // Los usuarios alpha_group no usan Transacciones ni escaneo de Gmail:
  // evitamos guardar su refresh_token para que el cron diario no les escanee
  // la casilla ni consuma cuota de Gemini.
  if (auth.role === 'alpha_group') {
    res.status(200).json({ ok: true, skipped: true })
    return
  }

  const { refresh_token, email } = req.body ?? {}
  if (!refresh_token || !email) {
    res.status(400).json({ error: 'Missing refresh_token or email' })
    return
  }

  const admin = supabaseAdmin()
  const { error } = await admin.from('gmail_connections').upsert({
    user_id: auth.userId,
    email,
    refresh_token,
    connected_at: new Date().toISOString(),
  })

  if (error) {
    res.status(500).json({ error: error.message })
    return
  }

  res.status(200).json({ ok: true })
}
