import { Fragment, useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { openTickerTabs, tradingViewUrl } from '../lib/tradingView'

interface ReturnStat {
  n: number
  upRatePct: number
  avgPct: number
}

interface Candidate {
  ticker: string
  source: 'alert' | 'market'
  companyName: string | null
  alertDate: string | null
  streakStartDate: string
  lastDate: string
  lastClose: number
  setup: { streakDays: number; dropPct: number; priorPct: number }
  occurrences: number
  day1: ReturnStat | null
  day2: ReturnStat | null
}

interface ReboundResponse {
  checked: number
  checkedAlerts: number
  withoutData: string[]
  candidates: Candidate[]
}

interface NewsResult {
  verdict: 'cause' | 'market' | 'none' | null
  summary: string
  sources: { url: string; title: string | null }[]
}

type NewsState = { loading: true } | { loading: false; error: string } | { loading: false; data: NewsResult }

const VERDICT_LABELS = {
  cause: 'Causa concreta',
  market: 'Contexto de mercado',
  none: 'Sin noticias',
}

async function authHeaders() {
  const { data } = await supabase.auth.getSession()
  return { Authorization: `Bearer ${data.session?.access_token}` }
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

// Papeles de las alertas de los últimos 180 días y los más operados de ByMA
// que vienen de 3+ ruedas bajistas sin estar en picada, y cómo le fue a ese
// patrón en el último año del papel. La lógica vive en api/_lib/rebound.ts;
// "Noticias" pide a Gemini (api/_lib/reboundNews.ts) si hay una causa detrás.
export default function ReboundCandidates() {
  const [data, setData] = useState<ReboundResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [news, setNews] = useState<Record<string, NewsState>>({})

  async function loadNews(c: Candidate) {
    setNews((n) => ({ ...n, [c.ticker]: { loading: true } }))
    const params = new URLSearchParams({
      view: 'rebound-news',
      ticker: c.ticker,
      since: c.streakStartDate,
    })
    if (c.companyName) params.set('name', c.companyName)
    try {
      const res = await fetch(`/api/telegram/buy-alerts?${params}`, {
        headers: await authHeaders(),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error ?? 'No se pudieron buscar noticias.')
      setNews((n) => ({ ...n, [c.ticker]: { loading: false, data: json } }))
    } catch (err) {
      setNews((n) => ({
        ...n,
        [c.ticker]: { loading: false, error: (err as Error).message },
      }))
    }
  }

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const res = await fetch('/api/telegram/buy-alerts?view=rebounds', {
          headers: await authHeaders(),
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
        Símbolos de las alertas de los últimos 180 días y los más operados de ByMA (40 CEDEARs y 15 acciones) con 3 o
        más ruedas bajistas seguidas, una caída de entre 3% y 12% en la racha, y sin bajar más de 5% en las 20 ruedas
        anteriores. El historial mide, en el último año del papel, el cierre 1 y 2 ruedas después de la 3.ª baja.
        &quot;Noticias&quot; busca con Gemini si hay una causa concreta detrás de la baja. Describe lo que hizo el
        papel, no es una recomendación.
      </p>

      {loading ? (
        <p>Analizando símbolos...</p>
      ) : error ? (
        <p className="error">{error}</p>
      ) : !data || data.candidates.length === 0 ? (
        <p className="empty-state">
          Ningún símbolo cumple el patrón hoy
          {data ? ` (revisados: ${data.checked}, ${data.checkedAlerts} de alertas)` : ''}.
        </p>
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
                <th />
              </tr>
            </thead>
            <tbody>
              {data.candidates.map((c) => {
                const state = news[c.ticker]
                return (
                  <Fragment key={c.ticker}>
                    <tr>
                      <td className="tx-amount">
                        <span className="tg-badge">{c.source === 'alert' ? 'Alerta' : 'Mercado'}</span>
                        <a
                          href={tradingViewUrl(c.ticker)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="tg-ticker-link"
                          title={`Abre el papel y su CEDEAR en TradingView${c.alertDate ? ` · alerta del ${formatDate(c.alertDate)}` : ''}`}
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
                      <td>
                        <button
                          type="button"
                          className="gmail-scan-btn"
                          disabled={state?.loading}
                          onClick={() => loadNews(c)}
                        >
                          {state?.loading ? 'Buscando...' : 'Noticias'}
                        </button>
                      </td>
                    </tr>
                    {state && !state.loading && (
                      <tr>
                        <td colSpan={10} className="rebound-news">
                          {'error' in state ? (
                            <span className="error">{state.error}</span>
                          ) : (
                            <>
                              {state.data.verdict && (
                                <span className="tg-badge">{VERDICT_LABELS[state.data.verdict]}</span>
                              )}
                              {state.data.summary}
                              {state.data.sources.length > 0 && (
                                <span className="rebound-news-sources">
                                  Fuentes:{' '}
                                  {state.data.sources.map((src, i) => (
                                    <Fragment key={src.url}>
                                      {i > 0 && ' · '}
                                      <a href={src.url} target="_blank" rel="noopener noreferrer">
                                        {src.title ?? new URL(src.url).hostname}
                                      </a>
                                    </Fragment>
                                  ))}
                                </span>
                              )}
                            </>
                          )}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {data && data.candidates.length > 0 && (
        <div className="rebound-help">
          <strong>Cómo leer &quot;1 rueda después&quot; y &quot;2 ruedas después&quot;</strong>
          <p>
            Si en el último año hubieras entrado en el papel cada vez que hizo este mismo patrón, al cierre de la 3.ª
            rueda bajista, esto es cómo te habría ido al cierre del día siguiente (o de dos días después).
          </p>
          <ul>
            <li>El primer número es el rendimiento promedio de esas entradas.</li>
            <li>&quot;Subió X%&quot; es la proporción de esas veces en que cerró por encima del precio de entrada.</li>
          </ul>
          <p>
            Por ejemplo, &quot;+0,9% · subió 80%&quot; con 10 veces en el año: en promedio ganó 0,9%, y en 8 de las 10
            veces cerró arriba.
          </p>
          <p className="tg-muted">
            Mide cierres, no el máximo de la rueda. Con pocas veces (columna &quot;Veces en 1 año&quot;) el número pesa
            poco. Es lo que pasó antes, no un pronóstico.
          </p>
        </div>
      )}

      {data && data.withoutData.length > 0 && (
        <p className="tg-meta">Sin serie de precios: {data.withoutData.join(', ')}.</p>
      )}
    </section>
  )
}
