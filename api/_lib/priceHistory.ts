// Precios históricos diarios, para poder decir si una señal del grupo terminó
// funcionando o no.
//
// Fuente: el endpoint de chart de Yahoo Finance. No es una API documentada ni
// tiene contrato de estabilidad, pero es la única gratis que cubre BCBA: el
// free tier de Twelve Data (el que ya usa api/investments/symbols.ts) son 3
// exchanges, todos de EE.UU., y data912 solo expone precios en vivo, no
// series. Como es una fuente frágil, todo acá devuelve null en vez de tirar —
// una señal sin precio se muestra sin evaluar, no rompe el análisis entero.

export interface DailyClose {
  date: string
  close: number
}

// OHLC completo, no solo el cierre — usado por getDailyBars más abajo.
// `resolveSeries`/`createPriceLookup` siguen trabajando solo con el cierre
// porque a la tabla de alertas de compra (api/telegram/buy-alerts.ts) no le
// hace falta más.
export interface DailyBar extends DailyClose {
  open: number
  high: number
  low: number
}

interface YahooChartResult {
  meta?: {
    currency?: string
    regularMarketPrice?: number
    // Zona horaria del mercado (offset en segundos respecto de UTC) y horario
    // de la rueda en curso — los usa getIntradaySeries más abajo para agrupar
    // por día local y para saber cuánto falta para el cierre sin hardcodear
    // horarios por mercado (BYMA 11–17, NYSE 9:30–16).
    exchangeTimezoneName?: string
    fullExchangeName?: string
    gmtoffset?: number
    currentTradingPeriod?: { regular?: { start?: number; end?: number } }
  }
  timestamp?: number[]
  indicators?: {
    quote?: Array<{
      open?: (number | null)[]
      high?: (number | null)[]
      low?: (number | null)[]
      close?: (number | null)[]
      volume?: (number | null)[]
    }>
  }
}

interface YahooChartResponse {
  chart?: { error?: unknown; result?: YahooChartResult[] }
}

async function fetchYahooChart(ticker: string, params: Record<string, string>): Promise<YahooChartResult | null> {
  const qs = new URLSearchParams(params).toString()
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?${qs}`
  try {
    // Sin User-Agent de browser, Yahoo contesta 429/403 a este endpoint.
    const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } })
    if (!res.ok) return null
    const json = (await res.json()) as YahooChartResponse
    return json.chart?.result?.[0] ?? null
  } catch {
    return null
  }
}

// Yahoo a veces contesta la serie diaria de un CEDEAR con una sola vela (la de
// hoy) en vez de contestar 404 — VIST.BA es el caso testigo, y con una sola
// vela no hay variación que calcular. Antes eso alcanzaba para dar por buena
// la serie y no se probaba el candidato siguiente, así que esos papeles
// aparecían sin ningún valor en la tabla de alertas. Se pide un mínimo de dos
// ruedas para considerar usable una serie; si el .BA no llega, se cae al
// ticker pelado (en USD, pero una variación porcentual se compara igual).
const MIN_SERIES_BARS = 2

async function firstUsableBars(candidates: string[], fromMs: number, toMs: number): Promise<DailyBar[] | null> {
  for (const candidate of candidates) {
    const bars = await fetchYahooBars(candidate, fromMs, toMs)
    if (bars && bars.length >= MIN_SERIES_BARS) return bars
  }
  return null
}

async function fetchYahooBars(ticker: string, fromMs: number, toMs: number): Promise<DailyBar[] | null> {
  const result = await fetchYahooChart(ticker, {
    period1: String(Math.floor(fromMs / 1000)),
    period2: String(Math.floor(toMs / 1000)),
    interval: '1d',
  })
  const timestamps = result?.timestamp
  const quote = result?.indicators?.quote?.[0]
  if (!timestamps?.length || !quote) return null

  const bars: DailyBar[] = []
  for (let i = 0; i < timestamps.length; i += 1) {
    const open = quote.open?.[i]
    const high = quote.high?.[i]
    const low = quote.low?.[i]
    const close = quote.close?.[i]
    // Los feriados y las ruedas sin operaciones vienen como null en el medio
    // del array, no ausentes — hay que saltearlos explícitamente.
    if (open == null || high == null || low == null || close == null) continue
    bars.push({ date: new Date(timestamps[i] * 1000).toISOString().slice(0, 10), open, high, low, close })
  }
  return bars.length > 0 ? bars : null
}

// Las señales del grupo llegan como ticker suelto ("GGAL", "AAPL"), sin decir
// en qué mercado. Se prueba primero el sufijo argentino y después el ticker
// pelado, porque un grupo de alertas local nombra sobre todo papeles de acá y
// muchos tickers de ByMA existen igual en EE.UU. (GGAL, YPF, PAM son ADRs con
// el mismo nombre) — al revés, la primera coincidencia sería casi siempre la
// de Nueva York y estaríamos evaluando la señal contra el papel equivocado, en
// otra moneda.
export async function resolveSeries(symbol: string, fromMs: number, toMs: number): Promise<DailyClose[] | null> {
  const clean = symbol.trim().toUpperCase()
  if (!clean) return null
  const bars = await firstUsableBars([`${clean}.BA`, clean], fromMs, toMs)
  return bars ? bars.map(({ date, close }) => ({ date, close })) : null
}

export interface SignalOutcome {
  entryDate: string
  entryPrice: number
  lastDate: string
  lastPrice: number
  // Variación del precio desde la señal hasta hoy, en porcentaje. El signo es
  // siempre el del movimiento del papel — interpretarlo como acierto o error
  // depende de si la señal era de compra o de venta, y eso lo decide quien
  // llama (ver `worked`).
  changePct: number
  worked: boolean
}

// Cachea por símbolo dentro de una misma corrida: un grupo de alertas repite
// los mismos papeles decenas de veces y no tiene sentido pedir la serie de
// GGAL una vez por señal.
export function createPriceLookup(fromMs: number) {
  const cache = new Map<string, Promise<DailyClose[] | null>>()
  const toMs = Date.now()

  return async function evaluate(
    symbol: string,
    signalDate: string,
    action: 'buy' | 'sell' | 'hold',
    // Fecha hasta la que evaluar, en vez de hasta hoy — para una alerta ya
    // cerrada (el canal mandó la de venta) tiene más sentido medir el
    // rendimiento real de la operación, entrada a salida, que "cuánto se
    // movió el papel desde entonces hasta hoy" (ver buy-alerts.ts).
    asOfDate?: string,
  ): Promise<SignalOutcome | null> {
    // Una señal de "mantener" no tiene precio de entrada que evaluar.
    if (action === 'hold') return null

    let pending = cache.get(symbol)
    if (!pending) {
      pending = resolveSeries(symbol, fromMs, toMs)
      cache.set(symbol, pending)
    }
    const series = await pending
    if (!series) return null

    // Primera rueda en o después de la señal: si la alerta salió un domingo o
    // después del cierre, el precio al que realmente se podía entrar es el de
    // la rueda siguiente, no el último anterior.
    const entry = series.find((point) => point.date >= signalDate)
    // Mismo criterio que entry pero para el otro extremo: primera rueda en o
    // después de asOfDate. Si no hay ninguna todavía (ej. la venta es de hoy
    // y el mercado no cerró), cae al último punto disponible de la serie.
    const last = asOfDate ? (series.find((point) => point.date >= asOfDate) ?? series[series.length - 1]) : series[series.length - 1]
    if (!entry || !last || entry.date === last.date) return null

    const changePct = ((last.close - entry.close) / entry.close) * 100
    return {
      entryDate: entry.date,
      entryPrice: entry.close,
      lastDate: last.date,
      lastPrice: last.close,
      changePct,
      // Una señal de venta acierta cuando el papel efectivamente bajó.
      worked: action === 'buy' ? changePct > 0 : changePct < 0,
    }
  }
}

export interface DayChange {
  prevClose: number
  lastClose: number
  changePct: number
}

// Variación del día contra el cierre anterior — mismo criterio que
// `session.changePct` de api/investments/symbol-analysis.ts (no el gap
// contra la apertura, que es otra cosa). Trae las últimas ruedas diarias
// (mismo orden .BA-primero que resolveSeries) y compara las dos últimas: si
// el mercado está cerrado, la "última rueda" ya es la de hoy con su cierre
// puesto, así que sale la variación del día sin ninguna rama especial para
// mercado abierto/cerrado.
export async function getDayChangePct(symbol: string): Promise<DayChange | null> {
  const clean = symbol.trim().toUpperCase()
  if (!clean) return null
  const fromMs = Date.now() - 10 * 86_400_000
  const toMs = Date.now()
  const bars = await firstUsableBars([`${clean}.BA`, clean], fromMs, toMs)
  if (!bars) return null
  const last = bars[bars.length - 1]
  const prev = bars[bars.length - 2]
  if (!(prev.close > 0)) return null
  return { prevClose: prev.close, lastClose: last.close, changePct: ((last.close - prev.close) / prev.close) * 100 }
}

// Usado por api/investments/spy-benchmark.ts. A diferencia de resolveSeries
// de arriba (pensado para un grupo genérico que puede nombrar papeles de
// ByMA), acá se prueba el ticker pelado primero y el sufijo .BA solo como
// fallback, para tickers de EE.UU. como SPY.
function candidateSymbols(symbol: string): string[] {
  const clean = symbol.trim().toUpperCase()
  return clean.includes('.') ? [clean] : [clean, `${clean}.BA`]
}

// --- Intradiario ---
//
// Usado por api/investments/symbol-analysis.ts. Una sola llamada de 15m/60d
// alcanza para todo el análisis: agregando las barras por día local salen las
// velas diarias (para la media de volumen y la semana) y, sin pedir nada más,
// el perfil intradiario que hace falta para el volumen relativo "a la misma
// hora". No es solo una optimización: la serie *diaria* de Yahoo está vacía
// para varios CEDEARs (VIST.BA devuelve una sola vela, la de hoy) mientras que
// la de 15m devuelve ~57 ruedas del mismo papel.

export interface IntradayBar {
  // Epoch en segundos, UTC — la conversión al día/hora del mercado se hace con
  // `gmtOffset`, no con la zona horaria del server (Vercel corre en UTC).
  ts: number
  open: number
  high: number
  low: number
  close: number
  volume: number
}

export interface IntradaySeries {
  ticker: string
  currency: string | null
  exchangeName: string | null
  timezone: string | null
  gmtOffset: number
  // Apertura y cierre de la rueda en curso (o de la próxima, si el mercado
  // está cerrado), en epoch de segundos. Yahoo los da por mercado, así que el
  // horario de BYMA sale del propio dato.
  regularStart: number | null
  regularEnd: number | null
  bars: IntradayBar[]
}

export async function getIntradaySeries(
  tickers: string[],
  interval = '15m',
  range = '60d',
): Promise<IntradaySeries | null> {
  for (const ticker of tickers) {
    const result = await fetchYahooChart(ticker, { interval, range })
    const timestamps = result?.timestamp
    const quote = result?.indicators?.quote?.[0]
    if (!timestamps?.length || !quote) continue

    const bars: IntradayBar[] = []
    for (let i = 0; i < timestamps.length; i += 1) {
      const open = quote.open?.[i]
      const high = quote.high?.[i]
      const low = quote.low?.[i]
      const close = quote.close?.[i]
      // Igual que en las velas diarias: los huecos vienen como null en el
      // medio del array. En intradiario además la última barra del día en
      // curso puede estar todavía sin cerrar (volumen 0/null).
      if (open == null || high == null || low == null || close == null) continue
      bars.push({ ts: timestamps[i], open, high, low, close, volume: quote.volume?.[i] ?? 0 })
    }
    if (bars.length === 0) continue

    return {
      ticker,
      currency: result?.meta?.currency ?? null,
      exchangeName: result?.meta?.fullExchangeName ?? null,
      timezone: result?.meta?.exchangeTimezoneName ?? null,
      gmtOffset: result?.meta?.gmtoffset ?? 0,
      regularStart: result?.meta?.currentTradingPeriod?.regular?.start ?? null,
      regularEnd: result?.meta?.currentTradingPeriod?.regular?.end ?? null,
      bars,
    }
  }
  return null
}

// Velas diarias desde `since` (inclusive) hasta hoy, con un día de colchón
// hacia atrás porque Yahoo recorta por timestamp de apertura y sin margen se
// pierde la vela del propio día de entrada.
export async function getDailyBars(symbol: string, since: Date): Promise<DailyBar[]> {
  const fromMs = since.getTime() - 86_400_000
  return (await firstUsableBars(candidateSymbols(symbol), fromMs, Date.now())) ?? []
}
