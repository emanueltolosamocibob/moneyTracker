// Chequeo de api/_lib/rebound.ts: `node scripts/check-rebound.ts`
import assert from 'node:assert/strict'
import { evaluateRebound } from '../api/_lib/rebound.ts'

const bars = (closes: number[]) => closes.map((close, i) => ({ date: `d${i}`, close }))
const flat = Array.from({ length: 25 }, (_, i) => 100 + i * 0.1) // leve suba previa

// 3 bajas de ~2% sin tendencia previa negativa → candidato.
const dip = evaluateRebound(bars([...flat, 103, 101, 99, 97]))
assert.equal(dip.setup?.streakDays, 3)
assert.ok(dip.setup!.dropPct < -5 && dip.setup!.dropPct > -7)

// Picada constante: cae 1% por rueda hace un mes → la racha es larga y la caída excede el tope.
const freefall = evaluateRebound(bars(Array.from({ length: 40 }, (_, i) => 100 * 0.99 ** i)))
assert.equal(freefall.setup, null)

// Venía cayendo (−0,5% diario por 25 ruedas), una rueda verde y después 3 bajas
// chicas → la racha sola pasaría, pero las 20 ruedas previas la descartan.
const sliding = Array.from({ length: 25 }, (_, i) => 100 * 0.995 ** i)
const last = sliding[sliding.length - 1]
assert.equal(evaluateRebound(bars([...sliding, last * 1.01, last * 0.99, last * 0.97, last * 0.95])).setup, null)

// Caída fuerte (−20% en 3 ruedas) → no es candidato, suele ser noticia.
assert.equal(evaluateRebound(bars([...flat, 103, 92, 87, 82])).setup, null)

// Caída mínima (−1,5%) → ruido.
assert.equal(evaluateRebound(bars([...flat, 103, 102.5, 102, 101.5])).setup, null)

// Historial: el patrón aparece una vez y rebota al día siguiente.
const history = evaluateRebound(bars([...flat, 103, 101, 99, 97, 100, 102]))
assert.equal(history.occurrences, 1)
assert.equal(history.day1?.upRatePct, 100)
assert.ok(history.day2!.avgPct > 5)
assert.equal(history.setup, null) // hoy ya no está en racha

// Una 4.ª rueda roja no cuenta como entrada nueva.
assert.equal(evaluateRebound(bars([...flat, 103, 101.5, 100, 98.5, 97, 99])).occurrences, 1)

console.log('rebound ok')
