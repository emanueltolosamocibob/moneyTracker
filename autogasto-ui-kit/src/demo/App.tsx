import { useState } from 'react'
import {
  AppShell,
  DateField,
  IconBank,
  IconCheck,
  IconHome,
  IconLogout,
  IconPencil,
  IconPlus,
  IconReceipt,
  IconRefresh,
  IconSettings,
  IconTrash,
  IconTrendingUp,
  IconWallet,
  Modal,
  Select,
  type SelectOption,
} from '../ui'

// Vitrina de todo lo que trae el kit. No es parte de la librería: al copiar
// src/ui/ al proyecto destino, esta carpeta se queda acá.

const NAV = [
  { label: 'Inicio', icon: <IconHome />, active: true },
  { label: 'Transacciones', icon: <IconReceipt /> },
  { label: 'Presupuestos', icon: <IconWallet /> },
  { label: 'Inversiones', icon: <IconTrendingUp /> },
  { label: 'Préstamos', icon: <IconBank /> },
  { label: 'Configuración', icon: <IconSettings /> },
]

const CATEGORIES: SelectOption[] = [
  { value: 'super', label: 'Supermercado' },
  { value: 'transporte', label: 'Transporte' },
  { value: 'servicios', label: 'Servicios' },
  { value: 'salud', label: 'Salud' },
  { value: 'ocio', label: 'Ocio' },
]

const ROWS = [
  { date: '10/8/2026', merchant: 'Coto', category: 'Supermercado', method: 'VISA ••42', amount: -18420.5 },
  { date: '9/8/2026', merchant: 'Sueldo', category: 'Ingresos', method: 'Transferencia', amount: 940000 },
  { date: '8/8/2026', merchant: 'YPF', category: 'Transporte', method: 'VISA ••42', amount: -32000, review: true },
  { date: '7/8/2026', merchant: 'Edenor', category: 'Servicios', method: 'Débito', amount: -27310.75 },
]

const money = (n: number) =>
  n.toLocaleString('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 })

export default function App() {
  const [formOpen, setFormOpen] = useState(true)
  const [type, setType] = useState<'expense' | 'income'>('expense')
  const [date, setDate] = useState('2026-08-11')
  const [category, setCategory] = useState('super')
  const [categories, setCategories] = useState(CATEGORIES)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [page, setPage] = useState(1)

  return (
    <AppShell
      brand="UI Kit"
      nav={NAV.map((item) => (
        <a key={item.label} href="#" className={`nav-btn${item.active ? ' active' : ''}`}>
          {item.icon} <span className="nav-label">{item.label}</span>
        </a>
      ))}
      footer={
        <>
          <span className="nav-label">usuario@ejemplo.com</span>
          <button>
            <IconLogout /> <span className="nav-label">Salir</span>
          </button>
        </>
      }
    >
      <div className="page-header">
        <h2>Componentes</h2>
        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
          <button className="btn" onClick={() => setSyncing(true)}>
            <IconRefresh /> Sincronizar
          </button>
          <button className="btn danger" onClick={() => setConfirmOpen(true)}>
            <IconTrash /> Vaciar
          </button>
        </div>
      </div>

      {/* --- Formulario en fila, con acordeón --- */}
      <button className={`form-toggle${formOpen ? ' open' : ''}`} onClick={() => setFormOpen((o) => !o)}>
        <IconPlus /> Nueva transacción
        <IconChevron />
      </button>

      <div className={`form-row${formOpen ? ' open' : ''}`}>
        <div className="type-toggle">
          <button className={type === 'expense' ? 'active' : ''} onClick={() => setType('expense')}>
            Egreso
          </button>
          <button
            className={type === 'income' ? 'active income' : ''}
            onClick={() => setType('income')}
          >
            Ingreso
          </button>
        </div>
        <DateField value={date} onChange={setDate} />
        <div className="field">
          <input className="mono-input" placeholder="0,00" defaultValue="18.420,50" />
        </div>
        <input placeholder="Comercio" />
        <Select
          value={category}
          onChange={setCategory}
          options={categories}
          placeholder="Categoría"
          createLabel="Nueva categoría"
          onCreate={(name) =>
            setCategories((c) => [...c, { value: name.toLowerCase(), label: name }])
          }
          onDelete={(value) => setCategories((c) => c.filter((o) => o.value !== value))}
        />
        <button>
          <IconPlus /> Agregar
        </button>
      </div>

      {/* --- Toolbar + tabla --- */}
      <div className="toolbar">
        <div className="toolbar-nav">
          <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1}>
            ‹
          </button>
          <span>Agosto 2026</span>
          <button onClick={() => setPage((p) => p + 1)}>›</button>
        </div>
        <div className="toolbar-right">
          <span className="counter">{ROWS.length} movimientos</span>
        </div>
      </div>

      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th>Fecha</th>
              <th>Comercio</th>
              <th>Categoría</th>
              <th className="table-divider">Medio de pago</th>
              <th className="amount-header">Monto</th>
              <th className="cell-actions" />
            </tr>
          </thead>
          <tbody>
            {ROWS.map((row) => (
              <tr key={row.merchant}>
                <td>{row.date}</td>
                <td>
                  {row.review ? <span className="dot-marker" /> : null}
                  {row.merchant}
                </td>
                <td>
                  {/* El flex va en un <span>, nunca en el <td>. */}
                  <span className="cell-inner">
                    <IconReceipt size={14} /> {row.category}
                  </span>
                </td>
                <td className="table-divider amount">{row.method}</td>
                <td className={`amount${row.amount > 0 ? ' income' : ''}`}>{money(row.amount)}</td>
                <td className="cell-actions">
                  <button className="icon-btn" aria-label="Editar">
                    <IconPencil size={14} />
                  </button>
                  <button className="icon-btn" aria-label="Eliminar" onClick={() => setConfirmOpen(true)}>
                    <IconTrash size={14} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="pagination">
        <div className="pagination-size">
          <span>Por página</span>
          {[10, 25, 50].map((n) => (
            <button key={n} className={n === 25 ? 'active' : ''}>
              {n}
            </button>
          ))}
        </div>
        <div className="pagination-nav">
          <button disabled>Anterior</button>
          <span>Página 1 de 3</span>
          <button>Siguiente</button>
        </div>
      </div>

      {/* --- Paneles y badges --- */}
      <h3 className="section-heading">Paneles</h3>
      <div className="two-column-grid">
        <section className="panel">
          <div className="panel-header">
            <h3>Estados</h3>
            <button className="btn">
              <IconCheck /> Acción
            </button>
          </div>
          <p className="muted">Texto secundario, para bajadas y aclaraciones.</p>
          <p className="error">Mensaje de error.</p>
          <p className="empty-state">Sin datos todavía.</p>
          {/* .field-error va debajo del input, dentro de un .field. Ojo: si el
              .field está en un .form-row, mostrarlo estira a los controles
              hermanos de la misma línea — ver "Quirks conocidos" en el README. */}
          <div className="field" style={{ maxWidth: 260 }}>
            <input placeholder="Campo con error" defaultValue="abc" />
            <span className="field-error">Tiene que ser un número</span>
          </div>
          <p style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <span className="badge">Neutro</span>
            <span className="badge income">Al día</span>
            <span className="badge warning">Cerca del límite</span>
            <span className="badge danger">Excedido</span>
          </p>
        </section>
        <section className="panel">
          <div className="panel-header">
            <h3>Icon picker</h3>
          </div>
          <div className="icon-picker" style={{ marginTop: '0.75rem' }}>
            {[IconHome, IconReceipt, IconWallet, IconBank, IconSettings, IconTrendingUp].map(
              (Icon, i) => (
                <button key={i} className={`icon-picker-option${i === 0 ? ' active' : ''}`}>
                  <Icon />
                </button>
              ),
            )}
          </div>
        </section>
      </div>

      {/* --- Modales --- */}
      {confirmOpen ? (
        <Modal>
          <h3>¿Eliminar el registro?</h3>
          <p>Esta acción no se puede deshacer.</p>
          <div className="modal-actions">
            <button onClick={() => setConfirmOpen(false)}>Cancelar</button>
            <button className="danger" onClick={() => setConfirmOpen(false)}>
              <IconTrash /> Eliminar
            </button>
          </div>
        </Modal>
      ) : null}

      {syncing ? (
        <Modal>
          <div className="modal-panel-sync">
            <IconRefresh size={28} />
            <p>Sincronizando…</p>
            <div className="modal-actions">
              <button onClick={() => setSyncing(false)}>Cerrar</button>
            </div>
          </div>
        </Modal>
      ) : null}
    </AppShell>
  )
}

// El acordeón espera un chevron como último hijo; se importa aparte solo para
// que el JSX de arriba se lea más limpio.
function IconChevron() {
  return (
    <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
      <path d="M6 9l6 6 6-6" />
    </svg>
  )
}
