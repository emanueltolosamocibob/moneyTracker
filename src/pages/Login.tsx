import { Navigate } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext'
import { signInWithGoogle } from '../lib/supabaseClient'
import { IconGoogle } from '../components/icons'

export default function Login() {
  const { user, loading } = useAuth()

  if (loading) return null
  if (user) return <Navigate to="/" replace />

  return (
    <div className="auth-screen gradient-bg">
      <div className="auth-card">
        <h1>
          Tus finanzas,
          <br />
          en un solo
          <br />
          lugar.
        </h1>
        <p>Seguimiento de inversiones, alertas, préstamos y objetivos desde tu cuenta.</p>
        <button className="google-btn" onClick={() => signInWithGoogle()}>
          <IconGoogle /> Continuar con Google
        </button>
        <p className="auth-note">
          Usamos tu cuenta de Google únicamente para iniciar sesión de forma segura.
        </p>
      </div>
    </div>
  )
}
