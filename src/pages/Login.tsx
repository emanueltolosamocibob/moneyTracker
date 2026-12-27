import { Navigate } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext'
import { signInWithGoogle } from '../lib/supabaseClient'
import { IconBank, IconGoogle, IconPiggyBank, IconShield, IconTrendingUp, IconZap } from '../components/icons'

export default function Login() {
  const { user, loading } = useAuth()

  if (loading) return null
  if (user) return <Navigate to="/" replace />

  return (
    <div className="auth-screen login-landing gradient-bg">
      <div className="login-container">
        <header className="auth-card login-hero">
          <div className="login-brand">AutoGasto</div>
          <h1>
            Tus finanzas,
            <br />
            en un solo lugar.
          </h1>
          <p>Seguimiento de inversiones, alertas del mercado, préstamos y objetivos desde tu cuenta.</p>
          <button className="google-btn" onClick={() => signInWithGoogle()}>
            <IconGoogle /> Continuar con Google
          </button>
          <p className="auth-note">
            Usamos tu cuenta de Google únicamente para iniciar sesión de forma segura.
          </p>
        </header>

        <section className="login-section" aria-label="Vista previa de la aplicación">
          <p className="login-section-label">Así se ve por dentro</p>
          <div className="login-previews-grid">
            <article className="login-preview-panel">
              <div className="login-preview-header">
                <IconTrendingUp size={16} />
                <span>Cartera de inversiones</span>
                <span className="tg-badge">ARS · USD</span>
              </div>
              <div className="login-preview-list">
                <div className="login-preview-row">
                  <span className="login-preview-symbol">AAPL</span>
                  <span className="login-preview-sub">USD · 15 nom.</span>
                  <span className="login-preview-metric tg-hit">+12,4%</span>
                </div>
                <div className="login-preview-row">
                  <span className="login-preview-symbol">GGAL</span>
                  <span className="login-preview-sub">ARS · 120 nom.</span>
                  <span className="login-preview-metric tg-hit">+6,1%</span>
                </div>
                <div className="login-preview-row">
                  <span className="login-preview-symbol">VIST</span>
                  <span className="login-preview-sub">ARS · 40 nom.</span>
                  <span className="login-preview-metric tg-hit">+9,3%</span>
                </div>
              </div>
              <p className="login-preview-foot">Ventas FIFO y análisis intradiario de gap y volumen (RVOL).</p>
            </article>

            <article className="login-preview-panel">
              <div className="login-preview-header">
                <IconZap size={16} />
                <span>Alertas y rebotes</span>
                <span className="tg-badge">En vivo</span>
              </div>
              <div className="login-preview-list">
                <div className="login-preview-row">
                  <span className="login-preview-symbol">MELI</span>
                  <span className="tg-status-badge tg-status-open">Abierta</span>
                  <span className="login-preview-metric tg-hit">+8,2%</span>
                </div>
                <div className="login-preview-row">
                  <span className="login-preview-symbol">NVDA</span>
                  <span className="tg-status-badge tg-status-closed">Cerrada</span>
                  <span className="login-preview-metric tg-hit">+5,4%</span>
                </div>
                <div className="login-preview-row">
                  <span className="login-preview-symbol">YPF</span>
                  <span className="login-preview-sub">Rebote 7 de 9</span>
                  <span className="login-preview-metric tg-miss">-4,6%</span>
                </div>
              </div>
              <p className="login-preview-foot">Períodos de 30 a 365 días, TradingView en un click y PDF.</p>
            </article>

            <article className="login-preview-panel">
              <div className="login-preview-header">
                <IconBank size={16} />
                <span>Préstamos y objetivos</span>
                <span className="tg-badge">UVA · ARS</span>
              </div>
              <div className="login-preview-bars">
                <div className="login-preview-bar-item">
                  <div className="login-preview-bar-head">
                    <span>Préstamo UVA</span>
                    <span className="login-preview-metric">8 / 24 cuotas</span>
                  </div>
                  <div className="tutorial-progress">
                    <div className="tutorial-progress-bar" style={{ width: '33%' }} />
                  </div>
                </div>
                <div className="login-preview-bar-item">
                  <div className="login-preview-bar-head">
                    <span>Fondo de reserva</span>
                    <span className="login-preview-metric tg-hit">68%</span>
                  </div>
                  <div className="tutorial-progress">
                    <div className="tutorial-progress-bar" style={{ width: '68%' }} />
                  </div>
                </div>
              </div>
              <p className="login-preview-foot">Valor oficial de UVA automático en cada cuota y metas con aportes.</p>
            </article>
          </div>
        </section>

        <section className="login-section" aria-label="Información de la plataforma">
          <div className="login-info-grid">
            <div className="login-info-card">
              <IconTrendingUp size={18} />
              <h3>Datos reales de mercado</h3>
              <p>
                Seguí el rendimiento de cada alerta, detectá candidatos de rebote en ByMA y abrí el análisis técnico de
                la rueda con volumen relativo y últimas 10 sesiones.
              </p>
            </div>
            <div className="login-info-card">
              <IconPiggyBank size={18} />
              <h3>Pensado para Argentina</h3>
              <p>
                Cartera separada en ARS (CEDEARs y acciones locales) y USD, préstamos en pesos o UVA con conversión
                automática y objetivos de ahorro claros.
              </p>
            </div>
            <div className="login-info-card">
              <IconShield size={18} />
              <h3>Cuenta privada y flexible</h3>
              <p>
                Tus datos son 100% privados en tu cuenta, accesibles desde computadora o celular, con prueba gratis de 7
                días y pago por Mercado Pago o transferencia.
              </p>
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}
