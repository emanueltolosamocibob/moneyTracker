import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getTelegramFeedOwnerId, getUserAuthFromRequest, supabaseAdmin } from '../_lib/supabaseAdmin.js'
import { extractDisplayFields } from '../_lib/parseSignal.js'
import { createPriceLookup, getDayChangePct, resolveSeries, type DayChange } from '../_lib/priceHistory.js'
import { evaluateRebound } from '../_lib/rebound.js'
import { explainDrop } from '../_lib/reboundNews.js'

const DEFAULT_DAYS = 90
const MAX_DAYS = 365

// Tabla de "Alertas de Telegram" en Inversiones: una fila por alerta de
// compra, con los datos tal como los declaró el canal. Lee directo de
// `trade_signals` — ya parseado por regex al sincronizar (ver
// api/_lib/signalIngest.ts y api/_lib/parseSignal.ts) — sin costo de LLM.
//
// PATCH acá mismo en vez de un archivo nuevo (api/telegram/edit-alert.ts):
// el plan Hobby de Vercel tope a 12 funciones (ver CLAUDE.md) y no vale la
// pena gastar una función más por un método HTTP.
export default async function handler(req: VercelRequest, res: VercelResponse) {
  const auth = await getUserAuthFromRequest(req.headers.authorization)
  if (!auth) {
    res.status(401).json({ error: 'Unauthorized' })
    return
  }

  if (auth.role !== 'admin' && auth.role !== 'alpha_group') {
    res.status(403).json({ error: 'Forbidden' })
    return
  }
  if (!auth.hasActiveSubscription) {
    res.status(402).json({ error: 'Suscripción inactiva o vencida.' })
    return
  }

  const chatId = process.env.TELEGRAM_CHAT_ID
  if (!chatId) {
    res.status(400).json({ error: 'Falta configurar TELEGRAM_CHAT_ID.' })
    return
  }

  if (req.method === 'PATCH') {
    if (auth.role !== 'admin') {
      res.status(403).json({ error: 'Forbidden' })
      return
    }
    await handlePatch(req, res, auth.userId, chatId)
    return
  }
  if (req.method === 'POST') {
    if (auth.role !== 'admin') {
      res.status(403).json({ error: 'Forbidden' })
      return
    }
    await handlePost(req, res, auth.userId, chatId)
    return
  }
  if (req.method === 'DELETE') {
    if (auth.role !== 'admin') {
      res.status(403).json({ error: 'Forbidden' })
      return
    }
    await handleDelete(req, res, auth.userId, chatId)
    return
  }

  if (req.query.view === 'rebound-news') {
    if (auth.role !== 'admin') {
      res.status(403).json({ error: 'Forbidden' })
      return
    }
    await handleReboundNews(req, res)
    return
  }

  const feedUserId = auth.role === 'admin' ? auth.userId : await getTelegramFeedOwnerId(supabaseAdmin(), chatId)

  if (req.query.view === 'rebounds') {
    await handleRebounds(res, feedUserId, chatId)
    return
  }

  await handleGet(req, res, feedUserId, chatId)
}

const REBOUND_ALERT_DAYS = 180
// Un año de velas: alcanza para el historial del patrón (~250 ruedas) y para
// las 20 ruedas previas a la racha.
const REBOUND_HISTORY_DAYS = 365
// Universo "de mercado", además de las alertas: los papeles más operados de
// ByMA. Liquidez a propósito (se entra y sale en 1-2 ruedas) y acotado porque
// cada símbolo es una llamada a Yahoo, que limita por ráfaga.
const REBOUND_TOP_CEDEARS = 40
const REBOUND_TOP_STOCKS = 15
const YAHOO_CONCURRENCY = 6

interface Data912Row {
  symbol: string
  v?: number | null
  c?: number | null
}

// Los N símbolos con más monto operado hoy (nominales × precio) en una lista
// de data912. Cada papel aparece también en dólares (sufijo D) y cable (C):
// esas variantes se descartan, porque son el mismo papel.
async function mostTraded(list: 'arg_cedears' | 'arg_stocks', n: number): Promise<string[]> {
  try {
    const res = await fetch(`https://data912.com/live/${list}`)
    if (!res.ok) return []
    const rows = (await res.json()) as Data912Row[]
    const symbols = new Set(rows.map((r) => r.symbol))
    return rows
      .filter((r) => !(/[DC]$/.test(r.symbol) && symbols.has(r.symbol.slice(0, -1))))
      .sort((a, b) => (b.v ?? 0) * (b.c ?? 0) - (a.v ?? 0) * (a.c ?? 0))
      .slice(0, n)
      .map((r) => r.symbol.toUpperCase())
  } catch {
    return []
  }
}

async function mapLimited<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++
        out[i] = await fn(items[i])
      }
    }),
  )
  return out
}

// "Candidatos de rebote" (src/components/ReboundCandidates.tsx): símbolos de
// las alertas de compra de los últimos 180 días (abiertas o cerradas) más los
// más operados de ByMA, que hoy cumplen el patrón de api/_lib/rebound.ts.
// Vista del GET en vez de un archivo nuevo por el tope de 12 funciones.
async function handleRebounds(res: VercelResponse, feedUserId: string | null, chatId: string) {
  const [signalsResult, cedears, stocks] = await Promise.all([
    feedUserId
      ? supabaseAdmin()
          .from('trade_signals')
          .select('ticker, posted_at, raw_text')
          .eq('user_id', feedUserId)
          .eq('chat_id', chatId)
          .eq('kind', 'buy')
          .not('ticker', 'is', null)
          .gte('posted_at', new Date(Date.now() - REBOUND_ALERT_DAYS * 86_400_000).toISOString())
          .order('posted_at', { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    mostTraded('arg_cedears', REBOUND_TOP_CEDEARS),
    mostTraded('arg_stocks', REBOUND_TOP_STOCKS),
  ])
  if (signalsResult.error) {
    res.status(500).json({ error: signalsResult.error.message })
    return
  }

  // Una fila por símbolo, con su alerta más reciente (viene ordenado desc).
  const alertByTicker = new Map<string, { posted_at: string; raw_text: string }>()
  for (const s of signalsResult.data ?? []) {
    const ticker = (s.ticker as string).trim().toUpperCase()
    if (!alertByTicker.has(ticker)) alertByTicker.set(ticker, s)
  }
  const tickers = [...new Set([...alertByTicker.keys(), ...cedears, ...stocks])]

  const fromMs = Date.now() - REBOUND_HISTORY_DAYS * 86_400_000
  const results = await mapLimited(tickers, YAHOO_CONCURRENCY, async (ticker) => {
    // .BA primero y el ticker pelado de fallback, igual que "% desde la
    // alerta": para CEDEARs sin serie diaria en Yahoo se evalúa el papel de
    // Nueva York, cuya variación porcentual es comparable.
    const bars = await resolveSeries(ticker, fromMs, Date.now())
    if (!bars) return { ticker, candidate: null }
    const evaluation = evaluateRebound(bars)
    if (!evaluation.setup) return { ticker, candidate: undefined }
    const alert = alertByTicker.get(ticker)
    return {
      ticker,
      candidate: {
        ticker,
        source: alert ? 'alert' : 'market',
        companyName: alert ? extractDisplayFields(alert.raw_text).companyName : null,
        alertDate: alert ? alert.posted_at.slice(0, 10) : null,
        streakStartDate: bars[bars.length - 1 - evaluation.setup.streakDays].date,
        lastDate: bars[bars.length - 1].date,
        lastClose: bars[bars.length - 1].close,
        ...evaluation,
      },
    }
  })

  res.status(200).json({
    checked: results.length,
    checkedAlerts: alertByTicker.size,
    withoutData: results.filter((r) => r.candidate === null).map((r) => r.ticker),
    candidates: results.flatMap((r) => (r.candidate ? [r.candidate] : [])),
  })
}

// Botón "¿Hay noticias?" de cada candidato: Gemini con búsqueda web resume si
// hay una causa concreta detrás de la baja (ver api/_lib/reboundNews.ts).
async function handleReboundNews(req: VercelRequest, res: VercelResponse) {
  const ticker = typeof req.query.ticker === 'string' ? req.query.ticker.trim().toUpperCase() : ''
  const since = parseDateParam(req.query.since)
  const name = typeof req.query.name === 'string' ? req.query.name.trim().slice(0, 80) : ''
  if (!/^[A-Z0-9.]{1,10}$/.test(ticker) || !since) {
    res.status(400).json({ error: 'Símbolo o fecha inválidos.' })
    return
  }
  try {
    res.status(200).json(await explainDrop(ticker, name || null, since))
  } catch (err) {
    console.error('explainDrop falló', err)
    res.status(502).json({ error: 'No se pudo consultar a Gemini (puede ser el límite de la cuota gratis). Probá en un rato.' })
  }
}

// Alerta de compra cargada a mano (botón "+ Agregar alerta"), sin mensaje
// real de Telegram detrás — ver 0019_trade_signal_manual_flag.sql. message_id
// negativo porque los ids reales de Telegram siempre son positivos (evita
// pisar uno real) y raw_text se arma en el mismo formato que ya sabe leer
// extractDisplayFields, para no tener que duplicar esa lógica acá.
async function handlePost(req: VercelRequest, res: VercelResponse, userId: string, chatId: string) {
  const { date, ticker, companyName, possibleGainPct, stopLossPct } = req.body ?? {}
  if (!date || typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    res.status(400).json({ error: 'Fecha inválida.' })
    return
  }
  const tickerClean = typeof ticker === 'string' ? ticker.trim().toUpperCase() : ''
  if (!tickerClean) {
    res.status(400).json({ error: 'El símbolo no puede estar vacío.' })
    return
  }
  const companyClean = typeof companyName === 'string' ? companyName.trim() : ''

  const admin = supabaseAdmin()
  const rawText = `🟢ALERTA DE COMPRA🟢 ${companyClean || tickerClean} ($${tickerClean}) [Cargada manualmente]`

  const { error: insertError } = await admin.from('trade_signals').insert({
    user_id: userId,
    chat_id: chatId,
    message_id: -Date.now(),
    posted_at: `${date}T12:00:00.000Z`,
    kind: 'buy',
    ticker: tickerClean,
    possible_gain_pct: possibleGainPct === '' || possibleGainPct == null ? null : Number(possibleGainPct),
    possible_loss_pct: stopLossPct === '' || stopLossPct == null ? null : Number(stopLossPct),
    raw_text: rawText,
    is_manual: true,
  })

  if (insertError) {
    res.status(500).json({ error: insertError.message })
    return
  }

  res.status(200).json({ ok: true })
}

// Solo borra lo que ya es de este usuario y sigue siendo una alerta de compra.
async function handleDelete(req: VercelRequest, res: VercelResponse, userId: string, chatId: string) {
  const id = typeof req.query.id === 'string' ? req.query.id : null
  if (!id) {
    res.status(400).json({ error: 'Falta el id de la alerta.' })
    return
  }

  const admin = supabaseAdmin()
  const { error: deleteError } = await admin
    .from('trade_signals')
    .delete()
    .eq('id', id)
    .eq('user_id', userId)
    .eq('chat_id', chatId)
    .eq('kind', 'buy')

  if (deleteError) {
    res.status(500).json({ error: deleteError.message })
    return
  }

  res.status(200).json({ ok: true })
}

async function handlePatch(req: VercelRequest, res: VercelResponse, userId: string, chatId: string) {
  const { id, date, ticker, possibleGainPct, stopLossPct, manualSellDate, resultPct } = req.body ?? {}
  if (!id || typeof id !== 'string') {
    res.status(400).json({ error: 'Falta el id de la alerta.' })
    return
  }
  if (!date || typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    res.status(400).json({ error: 'Fecha inválida.' })
    return
  }
  const tickerClean = typeof ticker === 'string' ? ticker.trim().toUpperCase() : ''
  if (!tickerClean) {
    res.status(400).json({ error: 'El símbolo no puede estar vacío.' })
    return
  }
  // '' o null borra el cierre manual (vuelve a Abierta, salvo que exista una
  // alerta de venta real — ver handleGet). No se valida contra esa alerta
  // real acá: guardar una fecha manual cuando ya hay una de verdad no rompe
  // nada, simplemente queda sin usarse porque la real tiene prioridad.
  if (manualSellDate != null && manualSellDate !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(manualSellDate)) {
    res.status(400).json({ error: 'Fecha de venta inválida.' })
    return
  }

  const admin = supabaseAdmin()

  // Solo se edita lo que ya es de este usuario y sigue siendo una alerta de
  // compra — mantiene la hora original del mensaje, solo cambia el día
  // (editar la hora no tiene sentido acá, la UI solo pide una fecha).
  const { data: existing, error: fetchError } = await admin
    .from('trade_signals')
    .select('posted_at')
    .eq('id', id)
    .eq('user_id', userId)
    .eq('chat_id', chatId)
    .eq('kind', 'buy')
    .maybeSingle()

  if (fetchError) {
    res.status(500).json({ error: fetchError.message })
    return
  }
  if (!existing) {
    res.status(404).json({ error: 'No se encontró la alerta.' })
    return
  }

  const timeOfDay = existing.posted_at.slice(10)
  const newPostedAt = `${date}${timeOfDay}`

  const { error: updateError } = await admin
    .from('trade_signals')
    .update({
      posted_at: newPostedAt,
      ticker: tickerClean,
      possible_gain_pct: possibleGainPct === '' || possibleGainPct == null ? null : Number(possibleGainPct),
      possible_loss_pct: stopLossPct === '' || stopLossPct == null ? null : Number(stopLossPct),
      manual_sell_date: manualSellDate === '' || manualSellDate == null ? null : manualSellDate,
      // Reusa reported_result_pct: en una fila kind='sell' es el % que el
      // canal reportó en su propio mensaje de venta; en kind='buy' (esta
      // ruta solo edita compras) nunca lo pobló el parser, así que queda
      // libre para el resultado real cargado a mano cuando Yahoo no tiene
      // serie para el símbolo y el cálculo automático da null (ver
      // handleGet) — no hizo falta agregar una columna nueva.
      reported_result_pct: resultPct === '' || resultPct == null ? null : Number(resultPct),
    })
    .eq('id', id)
    .eq('user_id', userId)

  if (updateError) {
    res.status(500).json({ error: updateError.message })
    return
  }

  res.status(200).json({ ok: true })
}

function parseDateParam(value: unknown): string | null {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null
}

async function handleGet(req: VercelRequest, res: VercelResponse, feedUserId: string | null, chatId: string) {
  // Rango personalizado (from/to, YYYY-MM-DD) tiene prioridad sobre days: lo
  // manda el selector "Personalizado" del frontend cuando el usuario elige
  // fechas puntuales en vez de uno de los períodos fijos.
  const fromParam = parseDateParam(req.query.from)
  const toParam = parseDateParam(req.query.to)

  let days: number | null = null
  let fromMs: number
  let toMs: number | null = null

  if (fromParam && toParam) {
    fromMs = new Date(`${fromParam}T00:00:00.000Z`).getTime()
    toMs = new Date(`${toParam}T23:59:59.999Z`).getTime()
  } else {
    const requestedDays = Number(req.query.days)
    days = Number.isFinite(requestedDays) ? Math.min(Math.max(requestedDays, 1), MAX_DAYS) : DEFAULT_DAYS
    fromMs = Date.now() - days * 24 * 60 * 60 * 1000
  }

  if (!feedUserId) {
    res.status(200).json({ alerts: [], days, from: fromParam, to: toParam, syncState: null })
    return
  }

  const admin = supabaseAdmin()
  let signalsQuery = admin
    .from('trade_signals')
    .select('id, posted_at, ticker, possible_gain_pct, possible_loss_pct, raw_text, manual_sell_date, reported_result_pct, is_manual')
    .eq('user_id', feedUserId)
    .eq('chat_id', chatId)
    .eq('kind', 'buy')
    .gte('posted_at', new Date(fromMs).toISOString())
  if (toMs != null) signalsQuery = signalsQuery.lte('posted_at', new Date(toMs).toISOString())

  const [
    { data: signals, error },
    { data: allSignals, error: allError },
    { data: syncStateRow },
  ] = await Promise.all([
    signalsQuery.order('posted_at', { ascending: false }),
    // Para "abierta"/"cerrada" hace falta ver también las alertas de venta, y
    // no solo dentro de la ventana pedida: una compra de hace 89 días con venta
    // hace 2 tiene que verse cerrada aunque se esté mirando "30 días". Por eso
    // esta segunda consulta no filtra por fecha, solo trae lo mínimo (ticker,
    // kind, posted_at) de todo el historial del canal.
    admin
      .from('trade_signals')
      .select('ticker, kind, posted_at')
      .eq('user_id', feedUserId)
      .eq('chat_id', chatId)
      .not('ticker', 'is', null)
      .order('posted_at', { ascending: true }),
    admin
      .from('telegram_sync_state')
      .select('chat_id, chat_title, last_synced_at, backfill_done')
      .eq('user_id', feedUserId)
      .eq('chat_id', chatId)
      .maybeSingle(),
  ])

  if (error) {
    res.status(500).json({ error: error.message })
    return
  }

  if (allError) {
    res.status(500).json({ error: allError.message })
    return
  }

  // Recorre el historial completo por símbolo en orden cronológico: cada
  // compra abre una posición (si ya había una abierta, una nueva compra del
  // mismo símbolo no abre una segunda, se toma como ampliar la misma), cada
  // venta cierra la posición abierta más reciente de ese símbolo. Guarda,
  // para cada compra que quedó cerrada, el posted_at de la venta que la
  // cerró — eso es lo que se muestra como "Fecha de venta" en la tabla.
  const closedBuyToSellDate = new Map<string, string>()
  const eventsByTicker = new Map<string, { kind: string; posted_at: string }[]>()
  for (const s of allSignals ?? []) {
    const list = eventsByTicker.get(s.ticker!) ?? []
    list.push({ kind: s.kind, posted_at: s.posted_at })
    eventsByTicker.set(s.ticker!, list)
  }
  for (const [ticker, events] of eventsByTicker) {
    let openBuyAt: string | null = null
    for (const ev of events) {
      if (ev.kind === 'buy') {
        if (!openBuyAt) openBuyAt = ev.posted_at
      } else if (ev.kind === 'sell' && openBuyAt) {
        closedBuyToSellDate.set(`${ticker}|${openBuyAt}`, ev.posted_at)
        openBuyAt = null
      }
    }
  }

  // El precio de entrada se toma a la fecha de la alerta (primera rueda en o
  // después) — cachea por símbolo, así que un ticker que se repite en varias
  // alertas no vuelve a pedir la serie.
  const evaluate = createPriceLookup(fromMs)

  // % en el día (contra el cierre anterior, igual que "Var. del día" en el
  // análisis de símbolo) — solo tiene sentido para alertas abiertas, pero se
  // pide por ticker una sola vez acá igual que `evaluate` cachea por símbolo
  // dentro de esta misma corrida.
  const dayChangeCache = new Map<string, Promise<DayChange | null>>()
  function dayChangeFor(ticker: string) {
    let pending = dayChangeCache.get(ticker)
    if (!pending) {
      pending = getDayChangePct(ticker)
      dayChangeCache.set(ticker, pending)
    }
    return pending
  }

  const alerts = await Promise.all(
    (signals ?? [])
      .filter((s) => s.ticker)
      .map(async (s) => {
        const { companyName } = extractDisplayFields(s.raw_text)
        // Una alerta de venta real del canal manda sobre el cierre manual
        // (ver 0018_trade_signal_manual_sell_date.sql) — si en algún momento
        // llega la de verdad, la manual queda de respaldo sin usarse.
        const autoSellDate = closedBuyToSellDate.get(`${s.ticker}|${s.posted_at}`)?.slice(0, 10) ?? null
        const sellDate = autoSellDate ?? s.manual_sell_date ?? null
        const sellDateSource: 'signal' | 'manual' | null = autoSellDate ? 'signal' : sellDate ? 'manual' : null
        // Cerrada: "% desde la alerta" mide la operación real, entrada a
        // venta, no hasta hoy. Abierta: sigue siendo hasta hoy (asOfDate
        // undefined), que es el comportamiento que ya tenía.
        const outcome = await evaluate(s.ticker!, s.posted_at.slice(0, 10), 'buy', sellDate ?? undefined)
        // Un resultado cargado a mano (ver handlePatch) manda sobre el
        // calculado con Yahoo — para cuando ese cálculo automático da null
        // (símbolo sin serie ahí) pero el usuario sabe el resultado real.
        const changePctSource: 'manual' | 'computed' | null =
          s.reported_result_pct != null ? 'manual' : outcome?.changePct != null ? 'computed' : null
        // Cerrada: la rueda de hoy no es parte de la operación, no vale la
        // pena pedirla.
        const dayChange = sellDate ? null : await dayChangeFor(s.ticker!)
        return {
          id: s.id,
          date: s.posted_at.slice(0, 10),
          ticker: s.ticker!,
          companyName,
          possibleGainPct: s.possible_gain_pct,
          stopLossPct: s.possible_loss_pct,
          changePct: s.reported_result_pct ?? outcome?.changePct ?? null,
          changePctSource,
          manualResultPct: s.reported_result_pct,
          sellDate,
          sellDateSource,
          manualSellDate: s.manual_sell_date,
          status: sellDate ? 'closed' : 'open',
          isManual: s.is_manual,
          dayChangePct: dayChange?.changePct ?? null,
        }
      }),
  )

  res.status(200).json({
    alerts,
    days,
    from: fromParam,
    to: toParam,
    syncState: syncStateRow ?? null,
  })
}
