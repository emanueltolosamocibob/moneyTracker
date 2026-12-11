// Chequeo de api/_lib/rebound.ts: `node scripts/check-rebound.ts`
import assert from 'node:assert/strict'
import { evaluateRebound } from '../api/_lib/rebound.ts'

const bars = (closes: number[]) => closes.map((close, i) => ({ date: `d${i}`, close }))
const flat = Array.from({ length: 25 }, (_, i) => 100 + i * 0.1) // leve suba previa

// 2 bajas de ~2% sin tendencia previa negativa → candidato.
const dip = evaluateRebound(bars([...flat, 103, 101, 99]))
assert.equal(dip.setup?.streakDays, 2)
assert.ok(dip.setup!.dropPct < -3.5 && dip.setup!.dropPct > -4.5)

// Una sola baja no alcanza.
assert.equal(evaluateRebound(bars([...flat, 103, 99])).setup, null)

// Picada constante: cae 1% por rueda hace un mes → la racha es larga y la caída excede el tope.
assert.equal(evaluateRebound(bars(Array.from({ length: 40 }, (_, i) => 100 * 0.99 ** i))).setup, null)

// Venía cayendo (−0,5% diario por 25 ruedas), una rueda verde y después 2 bajas
// → la racha sola pasaría, pero las 20 ruedas previas la descartan.
const sliding = Array.from({ length: 25 }, (_, i) => 100 * 0.995 ** i)
const last = sliding[sliding.length - 1]
assert.equal(evaluateRebound(bars([...sliding, last * 1.01, last * 0.98, last * 0.96])).setup, null)

// Caída fuerte (−20% en 2 ruedas) → suele ser noticia. Caída mínima (−1%) → ruido.
assert.equal(evaluateRebound(bars([...flat, 103, 92, 82])).setup, null)
assert.equal(evaluateRebound(bars([...flat, 103, 102.5, 102])).setup, null)

// Historial: entra en 99 (2.ª baja); al día siguiente baja (97), sale al 2.º día (100) → +1%.
const lateExit = evaluateRebound(bars([...flat, 103, 101, 99, 97, 100]))
assert.equal(lateExit.history?.trades, 1)
assert.equal(lateExit.history?.wins, 1)
assert.ok(Math.abs(lateExit.history!.avgWinPct! - 1.01) < 0.01)

// Si sube al día siguiente sale ahí, aunque el 2.º día sea mejor.
const earlyExit = evaluateRebound(bars([...flat, 103, 101, 99, 100, 105]))
assert.ok(Math.abs(earlyExit.history!.avgWinPct! - 1.01) < 0.01)

// Pierde si los dos días siguientes cierran debajo de la entrada: sin ganadoras, sin promedio.
const loss = evaluateRebound(bars([...flat, 103, 101, 99, 98, 98.5]))
assert.equal(loss.history?.wins, 0)
assert.equal(loss.history?.avgWinPct, null)

// El promedio es solo de las ganadoras: una de +1% y una perdedora (−3,9%) → +1%, no −1,5%.
// (la primera racha rebota al día siguiente; 25 ruedas planas después, la segunda pierde)
const mixed = evaluateRebound(bars([...flat, 103, 101, 99, 99.99, ...flat.map((c) => c + 2), 104, 102, 100, 98, 98]))
assert.equal(mixed.history?.trades, 2)
assert.equal(mixed.history?.wins, 1)
assert.ok(Math.abs(mixed.history!.avgWinPct! - 1) < 0.01)

// La entrada es el primer día en que se cumple el patrón: acá las 2 primeras
// bajas suman −1,5% (ruido) y recién la 3.ª entra en rango; las siguientes
// ruedas rojas son la misma racha, no entradas nuevas.
const slowStart = evaluateRebound(bars([...flat, 103, 102.2, 101.5, 99.5, 98, 97, 99]))
assert.equal(slowStart.history?.trades, 1)

// Bajó al día siguiente y el 2.º día todavía no pasó → operación abierta, no cuenta.
assert.equal(evaluateRebound(bars([...flat, 103, 101, 99, 98])).history, null)

console.log('rebound ok')
