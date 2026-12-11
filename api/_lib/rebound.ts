// "Candidatos de rebote" en Inversiones: papeles de las alertas recientes y
// de los más operados de ByMA que vienen de al menos 2 ruedas bajistas
// seguidas sin estar en picada, más cómo le fue a ese mismo patrón en el
// último año del papel. Todo en código, sin LLM (mismo criterio que el resto
// de las alertas: un modelo no sabe a cuánto cerró un papel). Describe lo que
// hizo el papel, no recomienda.
import type { DailyClose } from './priceHistory.js'

export const MIN_STREAK = 2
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

// Resultado de la estrategia del usuario en cada vez que el patrón apareció:
// entrar al cierre del día en que se cumple; si al día siguiente cierra arriba
// salir ahí, si no salir al cierre del segundo día. Sin mirar el futuro: es la
// regla que se puede seguir en el momento.
export interface ReboundHistory {
  trades: number
  wins: number
  // Promedio solo de las salidas con ganancia (null si no hubo ninguna). Las
  // perdedoras quedan afuera a pedido del usuario: el número dice cuánto se
  // gana cuando sale bien, no si la estrategia conviene en total.
  avgWinPct: number | null
}

export interface ReboundEvaluation {
  setup: ReboundSetup | null
  history: ReboundHistory | null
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
  if (i < 0) return null
  const streakDays = streakEndingAt(closes, i)
  if (streakDays < MIN_STREAK) return null
  const start = i - streakDays
  if (start - PRIOR_SESSIONS < 0) return null
  const dropPct = pct(closes[start], closes[i])
  const priorPct = pct(closes[start - PRIOR_SESSIONS], closes[start])
  if (dropPct < MIN_DROP_PCT || dropPct > MAX_DROP_PCT || priorPct < MIN_PRIOR_PCT) return null
  return { streakDays, dropPct, priorPct }
}

export function evaluateRebound(bars: DailyClose[]): ReboundEvaluation {
  const closes = bars.map((b) => b.close)
  const last = closes.length - 1
  const results: number[] = []
  for (let i = 0; i < last; i += 1) {
    // Una entrada por racha: el primer día en que se cumple el patrón. Si al
    // día anterior ya se cumplía, es la misma racha, no una entrada nueva.
    if (!setupAt(closes, i) || setupAt(closes, i - 1)) continue
    const day1 = pct(closes[i], closes[i + 1])
    if (day1 > 0) results.push(day1)
    else if (i + 2 <= last) results.push(pct(closes[i], closes[i + 2]))
    // Si bajó al día siguiente y el segundo día todavía no pasó, la operación
    // sigue abierta: no cuenta.
  }
  const wins = results.filter((r) => r > 0)
  return {
    setup: setupAt(closes, last),
    history:
      results.length > 0
        ? {
            trades: results.length,
            wins: wins.length,
            avgWinPct: wins.length > 0 ? wins.reduce((sum, r) => sum + r, 0) / wins.length : null,
          }
        : null,
  }
}
