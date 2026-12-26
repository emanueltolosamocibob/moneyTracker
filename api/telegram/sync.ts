import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getUserAuthFromRequest, supabaseAdmin } from '../_lib/supabaseAdmin.js'
import { syncTelegramForUser, type TelegramSyncState } from '../_lib/telegramSync.js'
import { ingestUnprocessedSignals } from '../_lib/signalIngest.js'

// Botón "Sincronizar" del bloque de alertas en Inversiones: mismo core que el
// cron, pero al toque y solo para el usuario logueado.
//
// La fila de telegram_sync_state la crea este endpoint la primera vez, no el
// cron: acá es donde hay un JWT del que sacar el user_id. El cron después
// recorre las filas ya existentes (igual que hace con gmail_connections).
//
// Después de traer mensajes nuevos, los convierte en señales (trade_signals)
// vía ingestUnprocessedSignals — antes ese paso lo hacía el pipeline de
// paper trading (eliminado), así que ahora vive acá para que "Alertas de
// Telegram" siga recibiendo alertas nuevas sin ese portfolio simulado.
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
  if (auth.role !== 'admin') {
    res.status(403).json({ error: 'Forbidden' })
    return
  }
  const userId = auth.userId

  const chatId = process.env.TELEGRAM_CHAT_ID
  if (!chatId) {
    res.status(400).json({ error: 'Falta configurar TELEGRAM_CHAT_ID.' })
    return
  }

  const admin = supabaseAdmin()
  const { data: existing, error } = await admin
    .from('telegram_sync_state')
    .select('user_id, chat_id, last_message_id, backfill_cursor, backfill_done')
    .eq('user_id', userId)
    .eq('chat_id', chatId)
    .maybeSingle()

  if (error) {
    res.status(500).json({ error: error.message })
    return
  }

  const state: TelegramSyncState = existing ?? {
    user_id: userId,
    chat_id: chatId,
    last_message_id: null,
    backfill_cursor: null,
    backfill_done: false,
  }

  try {
    const result = await syncTelegramForUser(admin, state)
    await ingestUnprocessedSignals(admin, userId, chatId)
    res.status(200).json({ result })
  } catch (err) {
    res.status(500).json({ error: (err as Error).message })
  }
}
