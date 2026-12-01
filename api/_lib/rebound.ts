// "Candidatos de rebote" en Inversiones: papeles de las alertas recientes que
// vienen de al menos 3 ruedas bajistas seguidas sin estar en picada, más cómo
// le fue a ese mismo patrón en el último año del papel. Todo en código, sin
// LLM (mismo criterio que el resto de las alertas: un modelo no sabe a cuánto
// cerró un papel). Describe lo que hizo el papel, no recomienda.
import type { DailyClose } from './priceHistory.js'

export const MIN_STREAK = 3
// Caída de toda la racha: menos de 3% es ruido, más de 12% suele ser noticia.
export const MIN_DROP_PCT = -12
export const MAX_DROP_PCT = -3
// "No viene en picada": en las 20 ruedas previas a la racha no bajó más de 5%.
export const PRIOR_SESSIONS = 20
export const MIN_PRIOR_PCT = -5

export interface ReboundSetup {
  streakDays: number
  dropPct: number
  priorPct: number
}

export interface ReturnStat {
  n: number
  // % de las veces que el cierre quedó por encima del de entrada.
  upRatePct: number
  avgPct: number
}

export interface ReboundEvaluation {
  setup: ReboundSetup | null
  // Veces que el patrón apareció en la serie (entrando al cierre de la 3.ª
  // rueda bajista) y cuánto rindió 1 y 2 ruedas después.
  occurrences: number
  day1: ReturnStat | null
  day2: ReturnStat | null
}

function pct(from: number, to: number) {
  return ((to - from) / from) * 100
}

// Ruedas seguidas que cerraron por debajo de la anterior, terminando en `end`.
function streakEndingAt(closes: number[], end: number) {
  let n = 0
  while (end - n > 0 && closes[end - n] < closes[end - n - 1]) n += 1
  return n
}

function setupAt(closes: number[], i: number): ReboundSetup | null {
  const streakDays = streakEndingAt(closes, i)
  if (streakDays < MIN_STREAK) return null
  const start = i - streakDays
  if (start - PRIOR_SESSIONS < 0) return null
  const dropPct = pct(closes[start], closes[i])
  const priorPct = pct(closes[start - PRIOR_SESSIONS], closes[start])
  if (dropPct < MIN_DROP_PCT || dropPct > MAX_DROP_PCT || priorPct < MIN_PRIOR_PCT) return null
  return { streakDays, dropPct, priorPct }
}

function stat(returns: number[]): ReturnStat | null {
  if (returns.length === 0) return null
  return {
    n: returns.length,
    upRatePct: (returns.filter((r) => r > 0).length / returns.length) * 100,
    avgPct: returns.reduce((sum, r) => sum + r, 0) / returns.length,
  }
}

export function evaluateRebound(bars: DailyClose[]): ReboundEvaluation {
  const closes = bars.map((b) => b.close)
  const last = closes.length - 1
  const day1: number[] = []
  const day2: number[] = []
  let occurrences = 0
  // Una entrada por racha: la rueda en que llega exactamente a 3 bajas, que
  // es cuando el usuario entra. Una 4.ª rueda roja no es una entrada nueva.
  for (let i = 0; i < last; i += 1) {
    if (streakEndingAt(closes, i) !== MIN_STREAK || !setupAt(closes, i)) continue
    occurrences += 1
    day1.push(pct(closes[i], closes[i + 1]))
    if (i + 2 <= last) day2.push(pct(closes[i], closes[i + 2]))
  }
  return { setup: last >= 0 ? setupAt(closes, last) : null, occurrences, day1: stat(day1), day2: stat(day2) }
}
