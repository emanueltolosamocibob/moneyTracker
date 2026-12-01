import { useEffect, useState, type ReactNode } from 'react'
import { IconChevronDown } from './icons'

interface AppShellProps {
  /** Texto o nodo del logo, arriba de todo en la sidebar. */
  brand: ReactNode
  /**
   * Los links de navegación. El shell no sabe de routing a propósito: pasale
   * los <NavLink className="nav-btn"> de react-router, o <a className="nav-btn">
   * pelados, o lo que use el proyecto destino. El estado activo es la clase
   * `active` sobre `.nav-btn` (react-router's NavLink ya la pone solo).
   */
  nav: ReactNode
  /** Zona de abajo de la sidebar (usuario logueado, botón de salir). */
  footer?: ReactNode
  /**
   * Cambiá este valor en cada navegación (típicamente `location.pathname`) y
   * el menú mobile se cierra solo. Es la única concesión al router, y por
   * valor en vez de por dependencia.
   */
  routeKey?: string
  /** Clave de localStorage para recordar la sidebar colapsada en desktop. */
  collapseKey?: string
  children: ReactNode
}

export default function AppShell({
  brand,
  nav,
  footer,
  routeKey,
  collapseKey = 'sidebarCollapsed',
  children,
}: AppShellProps) {
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(collapseKey) === '1')
  // Menú desplegable en mobile: siempre arranca cerrado y no se persiste, a
  // diferencia de `collapsed`, que es la preferencia de sidebar angosta en
  // desktop. Son dos conceptos independientes que conviven en el mismo <aside>
  // — ver la media query en ui.css.
  const [mobileOpen, setMobileOpen] = useState(false)

  useEffect(() => {
    localStorage.setItem(collapseKey, collapsed ? '1' : '0')
  }, [collapsed, collapseKey])

  useEffect(() => {
    setMobileOpen(false)
  }, [routeKey])

  return (
    <div className="app-shell gradient-bg">
      <aside className={`sidebar${collapsed ? ' collapsed' : ''}${mobileOpen ? ' mobile-open' : ''}`}>
        <div
          className="sidebar-brand"
          onClick={() => setMobileOpen((o) => !o)}
          role="button"
          tabIndex={0}
          aria-label={mobileOpen ? 'Cerrar menú' : 'Abrir menú'}
          aria-expanded={mobileOpen}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              setMobileOpen((o) => !o)
            }
          }}
        >
          <span className="brand nav-label">{brand}</span>
          <button
            type="button"
            className="sidebar-toggle"
            onClick={(e) => {
              // Sin esto el click también burbujea al .sidebar-brand y abre el
              // menú mobile al mismo tiempo que colapsa la sidebar.
              e.stopPropagation()
              setCollapsed((c) => !c)
            }}
            aria-label={collapsed ? 'Expandir menú' : 'Colapsar menú'}
          >
            <IconChevronDown size={16} />
          </button>
          <span className={`mobile-menu-toggle${mobileOpen ? ' open' : ''}`} aria-hidden="true">
            <IconChevronDown size={20} />
          </span>
        </div>
        <nav className="sidebar-nav">{nav}</nav>
        {footer ? <div className="sidebar-user">{footer}</div> : null}
      </aside>
      <main className="app-content">{children}</main>
    </div>
  )
}
