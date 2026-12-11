import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../lib/AuthContext'
import type { BillAccount, BillPayment } from '../types/database'
import { IconCheck, IconPlus } from '../components/icons'
import Modal from '../components/Modal'
import DateField from '../components/DateField'

// Servicios e impuestos que se pagan todos los meses: cada cuenta con su link
// de pago, agrupadas por propiedad, y un tilde de "pagado" por mes.

function formatMoney(amount: number) {
  return amount.toLocaleString('es-AR', { style: 'currency', currency: 'ARS', minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

// Máscara de monto tipo "POS", igual que en Goals.tsx/Transactions.tsx.
function centsToNumber(digits: string) {
  return Number(digits || '0') / 100
}

function formatAmountDigits(digits: string) {
  return digits ? formatMoney(centsToNumber(digits)) : ''
}

function todayDateInput() {
  return new Date().toISOString().slice(0, 10)
}

function formatDateShort(dateStr: string) {
  const [y, m, d] = dateStr.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('es-AR')
}

// 'YYYY-MM-01' del mes actual desplazado `offset` meses.
function periodFor(offset: number) {
  const now = new Date()
  const d = new Date(now.getFullYear(), now.getMonth() + offset, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`
}

function periodLabel(period: string) {
  const [y, m] = period.split('-').map(Number)
  const label = new Date(y, m - 1, 1).toLocaleDateString('es-AR', { month: 'long', year: 'numeric' })
  return label.charAt(0).toUpperCase() + label.slice(1)
}

const KIND_LABELS: Record<BillAccount['kind'], string> = { servicio: 'Servicios', impuesto: 'Impuestos' }

interface AccountForm {
  id: string | null
  property: string
  kind: BillAccount['kind']
  name: string
  url: string
}

const EMPTY_ACCOUNT: AccountForm = { id: null, property: '', kind: 'servicio', name: '', url: '' }

export default function Bills() {
  const { user } = useAuth()
  const [accounts, setAccounts] = useState<BillAccount[]>([])
  const [payments, setPayments] = useState<BillPayment[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [monthOffset, setMonthOffset] = useState(0)
  const period = periodFor(monthOffset)

  const [accountForm, setAccountForm] = useState<AccountForm | null>(null)
  const [accountError, setAccountError] = useState<string | null>(null)
  const [accountSaving, setAccountSaving] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<AccountForm | null>(null)

  const [payAccount, setPayAccount] = useState<BillAccount | null>(null)
  const [payDate, setPayDate] = useState(todayDateInput())
  const [payAmountDigits, setPayAmountDigits] = useState('')
  const [payError, setPayError] = useState<string | null>(null)
  const [paySaving, setPaySaving] = useState(false)

  async function load() {
    if (!user) return
    setError(null)
    const [{ data: accountsData, error: accountsError }, { data: paymentsData, error: paymentsError }] =
      await Promise.all([
        supabase.from('bill_accounts').select('*').order('created_at'),
        supabase.from('bill_payments').select('*').eq('period', period),
      ])
    if (accountsError || paymentsError) {
      setError(accountsError?.message ?? paymentsError?.message ?? 'Error al cargar pagos')
    } else {
      setAccounts(accountsData ?? [])
      setPayments(paymentsData ?? [])
    }
    setLoading(false)
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, period])

  const paymentByAccount = useMemo(() => new Map(payments.map((p) => [p.account_id, p])), [payments])

  // Propiedad → tipo → cuentas, en el orden en que se cargaron.
  const groups = useMemo(() => {
    const map = new Map<string, Record<BillAccount['kind'], BillAccount[]>>()
    for (const a of accounts) {
      if (!map.has(a.property)) map.set(a.property, { servicio: [], impuesto: [] })
      map.get(a.property)![a.kind].push(a)
    }
    return [...map.entries()]
  }, [accounts])

  const paidCount = accounts.filter((a) => paymentByAccount.has(a.id)).length
  const paidTotal = payments.reduce((sum, p) => sum + (p.amount ?? 0), 0)
  const properties = groups.map(([property]) => property)

  async function handleAccountSubmit(e: FormEvent) {
    e.preventDefault()
    if (!user || !accountForm) return
    const { id, property, kind, name, url } = accountForm
    if (!property.trim() || !name.trim()) {
      setAccountError('Completá la propiedad y el nombre.')
      return
    }
    const trimmedUrl = url.trim()
    if (trimmedUrl && !/^https?:\/\//i.test(trimmedUrl)) {
      setAccountError('El link tiene que empezar con http:// o https://.')
      return
    }
    setAccountSaving(true)
    const row = { property: property.trim(), kind, name: name.trim(), url: trimmedUrl || null }
    const { error: saveError } = id
      ? await supabase.from('bill_accounts').update(row).eq('id', id)
      : await supabase.from('bill_accounts').insert({ ...row, user_id: user.id })
    setAccountSaving(false)
    if (saveError) {
      setAccountError(saveError.message)
      return
    }
    setAccountForm(null)
    load()
  }

  async function handleConfirmDelete() {
    if (!pendingDelete?.id) return
    const { error: deleteError } = await supabase.from('bill_accounts').delete().eq('id', pendingDelete.id)
    if (deleteError) setError(deleteError.message)
    setPendingDelete(null)
    load()
  }

  function openPay(account: BillAccount) {
    const existing = paymentByAccount.get(account.id)
    setPayAccount(account)
    setPayDate(existing?.paid_on ?? todayDateInput())
    setPayAmountDigits(existing?.amount != null ? Math.round(existing.amount * 100).toString() : '')
    setPayError(null)
  }

  async function handlePaySubmit(e: FormEvent) {
    e.preventDefault()
    if (!user || !payAccount) return
    if (!payDate) {
      setPayError('Ingresá la fecha de pago.')
      return
    }
    setPaySaving(true)
    const amount = centsToNumber(payAmountDigits)
    const { error: saveError } = await supabase.from('bill_payments').upsert(
      { user_id: user.id, account_id: payAccount.id, period, paid_on: payDate, amount: amount > 0 ? amount : null },
      { onConflict: 'account_id,period' },
    )
    setPaySaving(false)
    if (saveError) {
      setPayError(saveError.message)
      return
    }
    setPayAccount(null)
    load()
  }

  async function handleUnpay() {
    const existing = payAccount && paymentByAccount.get(payAccount.id)
    if (!existing) return
    const { error: deleteError } = await supabase.from('bill_payments').delete().eq('id', existing.id)
    if (deleteError) {
      setPayError(deleteError.message)
      return
    }
    setPayAccount(null)
    load()
  }

  return (
    <div>
      <div className="tx-header">
        <h2>Pagos</h2>
      </div>

      {error && <p className="error">{error}</p>}

      <div className="bills-toolbar">
        <div className="bills-month">
          <button type="button" className="gmail-scan-btn" aria-label="Mes anterior" onClick={() => setMonthOffset((o) => o - 1)}>
            ‹
          </button>
          <strong>{periodLabel(period)}</strong>
          <button type="button" className="gmail-scan-btn" aria-label="Mes siguiente" onClick={() => setMonthOffset((o) => o + 1)}>
            ›
          </button>
        </div>
        {accounts.length > 0 && (
          <span className="tg-muted">
            {paidCount} de {accounts.length} pagados{paidTotal > 0 && ` · ${formatMoney(paidTotal)}`}
          </span>
        )}
        <button
          type="button"
          className="gmail-scan-btn"
          onClick={() => {
            setAccountForm({ ...EMPTY_ACCOUNT, property: properties[0] ?? '' })
            setAccountError(null)
          }}
        >
          <IconPlus size={14} /> Agregar cuenta
        </button>
      </div>

      {loading ? (
        <p>Cargando...</p>
      ) : accounts.length === 0 ? (
        <p className="tg-muted">Todavía no cargaste servicios ni impuestos. Agregá uno con &quot;Agregar cuenta&quot;.</p>
      ) : (
        groups.map(([property, byKind]) => (
          <section key={property} className="bills-property">
            <h3>{property}</h3>
            {(['servicio', 'impuesto'] as const).map(
              (kind) =>
                byKind[kind].length > 0 && (
                  <div key={kind} className="tx-table-scroll">
                    <table className="tx-table bills-table">
                      <thead>
                        <tr>
                          <th>{KIND_LABELS[kind]}</th>
                          <th>Estado</th>
                          <th className="tx-amount-header">Monto</th>
                          <th />
                        </tr>
                      </thead>
                      <tbody>
                        {byKind[kind].map((account) => {
                          const payment = paymentByAccount.get(account.id)
                          return (
                            <tr
                              key={account.id}
                              title="Doble click para editar la cuenta"
                              onDoubleClick={() => {
                                setAccountForm({ ...account, url: account.url ?? '' })
                                setAccountError(null)
                              }}
                            >
                              <td>
                                {account.url ? (
                                  <a href={account.url} target="_blank" rel="noopener noreferrer" className="tg-ticker-link">
                                    {account.name} ↗
                                  </a>
                                ) : (
                                  account.name
                                )}
                              </td>
                              <td>
                                {payment ? (
                                  <span className="tg-hit">
                                    <IconCheck size={14} /> Pagado el {formatDateShort(payment.paid_on)}
                                  </span>
                                ) : (
                                  <span className="tg-muted">Pendiente</span>
                                )}
                              </td>
                              <td className="tx-amount">
                                {payment?.amount != null ? formatMoney(payment.amount) : <span className="tg-muted">—</span>}
                              </td>
                              <td>
                                <button
                                  type="button"
                                  className="gmail-scan-btn"
                                  onClick={() => openPay(account)}
                                  onDoubleClick={(e) => e.stopPropagation()}
                                >
                                  {payment ? 'Editar pago' : 'Marcar pagado'}
                                </button>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                ),
            )}
          </section>
        ))
      )}

      {accountForm && (
        <Modal>
          <h3>{accountForm.id ? 'Editar cuenta' : 'Agregar cuenta'}</h3>
          <form className="budget-form" onSubmit={handleAccountSubmit} noValidate>
            <input
              type="text"
              placeholder="Propiedad (ej. Depto centro)"
              list="bill-properties"
              value={accountForm.property}
              onChange={(e) => setAccountForm({ ...accountForm, property: e.target.value })}
            />
            <datalist id="bill-properties">
              {properties.map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
            <div className="type-toggle" role="group" aria-label="Tipo">
              {(['servicio', 'impuesto'] as const).map((kind) => (
                <button
                  key={kind}
                  type="button"
                  className={accountForm.kind === kind ? 'active' : ''}
                  onClick={() => setAccountForm({ ...accountForm, kind })}
                >
                  {kind === 'servicio' ? 'Servicio' : 'Impuesto'}
                </button>
              ))}
            </div>
            <input
              type="text"
              placeholder="Nombre (ej. EPEC)"
              value={accountForm.name}
              onChange={(e) => setAccountForm({ ...accountForm, name: e.target.value })}
            />
            <input
              type="url"
              placeholder="Link de pago (opcional)"
              value={accountForm.url}
              onChange={(e) => setAccountForm({ ...accountForm, url: e.target.value })}
            />
            {accountError && <p className="error">{accountError}</p>}
            <div className="modal-actions">
              {accountForm.id && (
                <button
                  type="button"
                  className="danger modal-actions-start"
                  onClick={() => {
                    setPendingDelete(accountForm)
                    setAccountForm(null)
                  }}
                >
                  Eliminar cuenta
                </button>
              )}
              <button type="button" onClick={() => setAccountForm(null)}>
                Cancelar
              </button>
              <button type="submit" className="primary" disabled={accountSaving}>
                {accountSaving ? 'Guardando...' : accountForm.id ? 'Guardar cambios' : 'Agregar'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {pendingDelete && (
        <Modal>
          <h3>Eliminar cuenta</h3>
          <p>
            Se va a eliminar &quot;{pendingDelete.name}&quot; ({pendingDelete.property}) junto con todos sus pagos
            registrados. Esta acción no se puede deshacer.
          </p>
          <div className="modal-actions">
            <button type="button" onClick={() => setPendingDelete(null)}>
              Cancelar
            </button>
            <button type="button" className="danger" onClick={handleConfirmDelete}>
              Eliminar
            </button>
          </div>
        </Modal>
      )}

      {payAccount && (
        <Modal>
          <h3>
            {payAccount.name} — {periodLabel(period)}
          </h3>
          <form className="budget-form" onSubmit={handlePaySubmit} noValidate>
            <DateField value={payDate} onChange={setPayDate} />
            <input
              type="text"
              inputMode="numeric"
              className="amount-input"
              placeholder="Monto (opcional)"
              value={formatAmountDigits(payAmountDigits)}
              onChange={(e) => setPayAmountDigits(e.target.value.replace(/\D/g, '').slice(0, 12))}
            />
            {payError && <p className="error">{payError}</p>}
            <div className="modal-actions">
              {paymentByAccount.has(payAccount.id) && (
                <button type="button" className="danger modal-actions-start" onClick={handleUnpay}>
                  Marcar como pendiente
                </button>
              )}
              <button type="button" onClick={() => setPayAccount(null)}>
                Cancelar
              </button>
              <button type="submit" className="primary" disabled={paySaving}>
                {paySaving ? 'Guardando...' : 'Guardar'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}
