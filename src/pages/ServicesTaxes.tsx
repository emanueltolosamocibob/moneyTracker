import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../lib/AuthContext'
import type { Category, Transaction } from '../types/database'
import Select from '../components/Select'

type Kind = 'servicios' | 'impuestos'

// Misma lista que el check de transactions.provider (migración 0024).
const PROVIDERS: { value: string; label: string; kind: Kind; match?: RegExp }[] = [
  { value: 'aguas_cordobesas', label: 'Aguas Cordobesas', kind: 'servicios', match: /aguas\s*cordobesas/i },
  { value: 'ecogas', label: 'Ecogas', kind: 'servicios', match: /ecogas|gas del centro/i },
  { value: 'epec', label: 'EPEC', kind: 'servicios', match: /epec/i },
  { value: 'auto_municipal', label: 'Auto · Municipal', kind: 'impuestos' },
  { value: 'auto_provincial', label: 'Auto · Provincial', kind: 'impuestos' },
  { value: 'inmueble_municipal', label: 'Inmueble · Municipal', kind: 'impuestos' },
  { value: 'inmueble_provincial', label: 'Inmueble · Provincial', kind: 'impuestos' },
]

const ALL = 'all'
const UNASSIGNED = 'none'

function formatCurrency(amount: number, currency: string) {
  return amount.toLocaleString('es-AR', { style: 'currency', currency })
}

// Los servicios se reconocen por el comercio mientras no tengan proveedor
// guardado; los impuestos no (Rentas cobra auto e inmobiliario con el mismo
// comercio), así que esos hay que asignarlos a mano desde la tabla.
function effectiveProvider(t: Transaction) {
  return t.provider ?? PROVIDERS.find((p) => p.match?.test(t.merchant ?? ''))?.value ?? null
}

export default function ServicesTaxes() {
  const { user } = useAuth()
  const [year, setYear] = useState(() => new Date().getFullYear())
  const [kind, setKind] = useState<Kind | typeof ALL>(ALL)
  const [providerFilter, setProviderFilter] = useState(ALL)
  const [categories, setCategories] = useState<Category[] | null>(null)
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const kindByCategoryId = useMemo(() => {
    const map = new Map<string, Kind>()
    for (const c of categories ?? []) {
      const name = c.name.trim().toLowerCase()
      if (name === 'servicios' || name === 'impuestos') map.set(c.id, name)
    }
    return map
  }, [categories])

  useEffect(() => {
    if (!user) return
    supabase
      .from('categories')
      .select('*')
      .then(({ data, error }) => {
        if (error) setError(error.message)
        else setCategories(data ?? [])
      })
  }, [user])

  useEffect(() => {
    if (!user || !categories) return
    if (kindByCategoryId.size === 0) {
      setLoading(false)
      return
    }
    setLoading(true)
    supabase
      .from('transactions')
      .select('*')
      .eq('type', 'expense')
      .in('category_id', [...kindByCategoryId.keys()])
      .gte('occurred_at', new Date(year, 0, 1).toISOString())
      .lt('occurred_at', new Date(year + 1, 0, 1).toISOString())
      .order('occurred_at', { ascending: false })
      .then(({ data, error }) => {
        if (error) setError(error.message)
        else setTransactions(data ?? [])
        setLoading(false)
      })
  }, [user, year, categories, kindByCategoryId])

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
    if (kind !== ALL && kindByCategoryId.get(t.category_id ?? '') !== kind) return false
    if (providerFilter === ALL) return true
    const p = effectiveProvider(t)
    return providerFilter === UNASSIGNED ? p === null : p === providerFilter
  })
  const totalARS = visible.filter((t) => t.currency !== 'USD').reduce((sum, t) => sum + t.amount, 0)
  const totalUSD = visible.filter((t) => t.currency === 'USD').reduce((sum, t) => sum + t.amount, 0)

  const filterOptions = [
    { value: ALL, label: 'Todos los proveedores' },
    ...PROVIDERS.filter((p) => kind === ALL || p.kind === kind),
    { value: UNASSIGNED, label: 'Sin asignar' },
  ]
  const present = new Set(kindByCategoryId.values())
  const missing = categories ? ['Servicios', 'Impuestos'].filter((n) => !present.has(n.toLowerCase() as Kind)) : []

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
          <div className="type-toggle" role="group" aria-label="Categoría">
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
          <Select value={providerFilter} onChange={setProviderFilter} placeholder="Proveedor" options={filterOptions} />
          <span className="tx-counter">Gastos: {visible.length}</span>
        </div>
      </div>

      {missing.length > 0 && (
        <p className="empty-state">
          No encontré la categoría {missing.join(' ni ')} — creala en Configuración para que sus gastos aparezcan acá.
        </p>
      )}
      {error && <p className="error">{error}</p>}
      {loading ? (
        <p>Cargando...</p>
      ) : visible.length === 0 ? (
        <p className="empty-state">No hay gastos para este filtro.</p>
      ) : (
        <div className="tx-table-scroll">
          <table className="tx-table">
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Proveedor</th>
                <th>Comercio</th>
                <th>Categoría</th>
                <th className="tx-amount-header">Monto</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((t) => {
                const rowKind = kindByCategoryId.get(t.category_id ?? '')
                return (
                  <tr key={t.id}>
                    <td>{new Date(t.occurred_at).toLocaleDateString('es-AR')}</td>
                    <td className="tx-category">
                      <Select
                        value={effectiveProvider(t) ?? ''}
                        onChange={(v) => handleProviderChange(t, v)}
                        placeholder="Sin asignar"
                        options={PROVIDERS.filter((p) => p.kind === rowKind)}
                      />
                    </td>
                    <td className="tx-merchant">{t.merchant ?? '—'}</td>
                    <td>{rowKind === 'servicios' ? 'Servicios' : 'Impuestos'}</td>
                    <td className="tx-amount">-{formatCurrency(t.amount, t.currency)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
