import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { openTickerTabs, tradingViewUrl } from '../lib/tradingView'

interface ReturnStat {
  n: number
  upRatePct: number
  avgPct: number
}

interface Candidate {
  ticker: string
  companyName: string | null
  alertDate: string
  lastDate: string
  lastClose: number
  setup: { streakDays: number; dropPct: number; priorPct: number }
  occurrences: number
  day1: ReturnStat | null
  day2: ReturnStat | null
}

interface ReboundResponse {
  checked: number
  withoutData: string[]
  candidates: Candidate[]
}

function formatPct(value: number) {
  return `${value > 0 ? '+' : ''}${value.toFixed(1)}%`
}

function formatDate(date: string) {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('es-AR')
}

function StatCell({ stat }: { stat: ReturnStat | null }) {
  if (!stat) return <span className="tg-muted">—</span>
  return (
    <>
      <span className={stat.avgPct >= 0 ? 'tg-hit' : 'tg-miss'}>{formatPct(stat.avgPct)}</span>{' '}
      <span className="tg-muted">· subió {Math.round(stat.upRatePct)}%</span>
    </>
  )
}

// Papeles de las alertas de los últimos 180 días que vienen de 3+ ruedas
// bajistas sin estar en picada, y cómo le fue a ese patrón en el último año
// del papel. La lógica vive en api/_lib/rebound.ts; esto solo la muestra.
export default function ReboundCandidates() {
  const [data, setData] = useState<ReboundResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    async function load() {
      const { data: session } = await supabase.auth.getSession()
      try {
        const res = await fetch('/api/telegram/buy-alerts?view=rebounds', {
          headers: { Authorization: `Bearer ${session.session?.access_token}` },
        })
        const json = await res.json()
        if (!res.ok) throw new Error(json.error ?? 'No se pudieron calcular los candidatos.')
        if (!cancelled) setData(json)
      } catch (err) {
        if (!cancelled) setError((err as Error).message)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <section className="tg-section">
      <div className="tx-header">
        <h3>Candidatos de rebote</h3>
      </div>
      <p className="tg-meta">
        Símbolos de las alertas de los últimos 180 días con 3 o más ruedas bajistas seguidas, una caída de entre 3% y
        12% en la racha, y sin bajar más de 5% en las 20 ruedas anteriores. El historial mide, en el último año del
        papel, el cierre 1 y 2 ruedas después de la 3.ª baja. Describe lo que hizo el papel, no es una recomendación.
      </p>

      {loading ? (
        <p>Analizando símbolos...</p>
      ) : error ? (
        <p className="error">{error}</p>
      ) : !data || data.candidates.length === 0 ? (
        <p className="empty-state">Ningún símbolo cumple el patrón hoy{data ? ` (revisados: ${data.checked})` : ''}.</p>
      ) : (
        <div className="tx-table-scroll">
          <table className="tx-table">
            <thead>
              <tr>
                <th>Símbolo</th>
                <th>Compañía</th>
                <th className="tx-amount-header">Racha</th>
                <th className="tx-amount-header">Caída</th>
                <th className="tx-amount-header">20 ruedas previas</th>
                <th className="tx-amount-header">Veces en 1 año</th>
                <th className="tx-amount-header">1 rueda después</th>
                <th className="tx-amount-header">2 ruedas después</th>
                <th>Último cierre</th>
              </tr>
            </thead>
            <tbody>
              {data.candidates.map((c) => (
                <tr key={c.ticker}>
                  <td className="tx-amount">
                    <a
                      href={tradingViewUrl(c.ticker)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="tg-ticker-link"
                      title={`Abre el papel y su CEDEAR en TradingView · alerta del ${formatDate(c.alertDate)}`}
                      onClick={(e) => openTickerTabs(e, c.ticker)}
                    >
                      {c.ticker}
                    </a>
                  </td>
                  <td className="tg-company">{c.companyName ?? <span className="tg-muted">—</span>}</td>
                  <td className="tx-amount">{c.setup.streakDays} ruedas</td>
                  <td className="tx-amount tg-miss">{formatPct(c.setup.dropPct)}</td>
                  <td className="tx-amount">{formatPct(c.setup.priorPct)}</td>
                  <td className="tx-amount">{c.occurrences}</td>
                  <td className="tx-amount">
                    <StatCell stat={c.day1} />
                  </td>
                  <td className="tx-amount">
                    <StatCell stat={c.day2} />
                  </td>
                  <td>{formatDate(c.lastDate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {data && data.withoutData.length > 0 && (
        <p className="tg-meta">Sin serie de precios: {data.withoutData.join(', ')}.</p>
      )}
    </section>
  )
}
