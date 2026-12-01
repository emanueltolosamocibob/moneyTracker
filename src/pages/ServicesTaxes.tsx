import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../lib/AuthContext'
import { PROVIDERS, providerFor, type ProviderKind } from '../lib/providers'
import type { Transaction } from '../types/database'
import Select from '../components/Select'

const ALL = 'all'

function formatCurrency(amount: number, currency: string) {
  return amount.toLocaleString('es-AR', { style: 'currency', currency })
}

// Solo gastos de los proveedores de PROVIDERS, sin importar la categoría: el
// impuesto municipal del auto, por ejemplo, puede estar cargado en Transporte.
export default function ServicesTaxes() {
  const { user } = useAuth()
  const [year, setYear] = useState(() => new Date().getFullYear())
  const [kind, setKind] = useState<ProviderKind | typeof ALL>(ALL)
  const [providerFilter, setProviderFilter] = useState(ALL)
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!user) return
    setLoading(true)
    // ponytail: trae todos los egresos del año y filtra por proveedor acá (el
    // reconocimiento por comercio es un regex de JS); si el volumen anual se
    // vuelve pesado, pasar el match a la query.
    supabase
      .from('transactions')
      .select('*')
      .eq('type', 'expense')
      .gte('occurred_at', new Date(year, 0, 1).toISOString())
      .lt('occurred_at', new Date(year + 1, 0, 1).toISOString())
      .order('occurred_at', { ascending: false })
      .then(({ data, error }) => {
        if (error) setError(error.message)
        else setTransactions(((data ?? []) as Transaction[]).filter((t) => providerFor(t)))
        setLoading(false)
      })
  }, [user, year])

  async function handleProviderChange(t: Transaction, provider: string) {
    const previous = t.provider
    setTransactions((txs) => txs.map((x) => (x.id === t.id ? { ...x, provider } : x)))
    const { error } = await supabase.from('transactions').update({ provider }).eq('id', t.id)
    if (error) {
      setError(error.message)
      setTransactions((txs) => txs.map((x) => (x.id === t.id ? { ...x, provider: previous } : x)))
    }
  }

  const visible = transactions.filter((t) => {
    const p = providerFor(t)
    return (kind === ALL || p?.kind === kind) && (providerFilter === ALL || p?.value === providerFilter)
  })
  const totalARS = visible.filter((t) => t.currency !== 'USD').reduce((sum, t) => sum + t.amount, 0)
  const totalUSD = visible.filter((t) => t.currency === 'USD').reduce((sum, t) => sum + t.amount, 0)

  return (
    <div>
      <div className="tx-header">
        <h2>Servicios e Impuestos</h2>
      </div>

      <div className="tx-summary">
        <div>
          <span>Total {year}</span>
          <strong className="tx-amount">{formatCurrency(totalARS, 'ARS')}</strong>
          {totalUSD > 0 && <span className="tx-summary-usd">+ {formatCurrency(totalUSD, 'USD')}</span>}
        </div>
      </div>

      <div className="tx-controls">
        <div className="tx-month-nav">
          <button type="button" aria-label="Año anterior" onClick={() => setYear((y) => y - 1)}>
            ‹
          </button>
          <span>{year}</span>
          <button
            type="button"
            aria-label="Año siguiente"
            disabled={year >= new Date().getFullYear()}
            onClick={() => setYear((y) => y + 1)}
          >
            ›
          </button>
        </div>
        <div className="tx-controls-right">
          <div className="type-toggle" role="group" aria-label="Tipo">
            {([ALL, 'servicios', 'impuestos'] as const).map((k) => (
              <button
                key={k}
                type="button"
                className={kind === k ? 'active' : ''}
                onClick={() => {
                  setKind(k)
                  setProviderFilter(ALL)
                }}
              >
                {k === ALL ? 'Todos' : k === 'servicios' ? 'Servicios' : 'Impuestos'}
              </button>
            ))}
          </div>
          <Select
            value={providerFilter}
            onChange={setProviderFilter}
            placeholder="Proveedor"
            options={[
              { value: ALL, label: 'Todos los proveedores' },
              ...PROVIDERS.filter((p) => kind === ALL || p.kind === kind),
            ]}
          />
          <span className="tx-counter">Gastos: {visible.length}</span>
        </div>
      </div>

      {error && <p className="error">{error}</p>}
      {loading ? (
        <p>Cargando...</p>
      ) : visible.length === 0 ? (
        <p className="empty-state">
          No hay gastos para este filtro. Si falta alguno, asignale el proveedor desde el modal de edición en
          Transacciones.
        </p>
      ) : (
        <div className="tx-table-scroll">
          <table className="tx-table">
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Proveedor</th>
                <th>Comercio</th>
                <th className="tx-amount-header">Monto</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((t) => (
                <tr key={t.id}>
                  <td>{new Date(t.occurred_at).toLocaleDateString('es-AR')}</td>
                  <td className="tx-category">
                    <Select
                      value={providerFor(t)?.value ?? ''}
                      onChange={(v) => handleProviderChange(t, v)}
                      placeholder="Proveedor"
                      options={PROVIDERS}
                    />
                  </td>
                  <td className="tx-merchant">{t.merchant ?? '—'}</td>
                  <td className="tx-amount">-{formatCurrency(t.amount, t.currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
