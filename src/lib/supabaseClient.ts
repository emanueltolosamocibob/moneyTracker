import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    'Faltan VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY. Copiá .env.example a .env.local y completá los valores.',
  )
}

// Sin generic `Database`: hasta que exista un proyecto Supabase real, se
// puede regenerar con `supabase gen types typescript` (ver README). Mientras
// tanto tipamos manualmente en el punto de uso con los tipos de src/types.
export const supabase = createClient(supabaseUrl, supabaseAnonKey)

// Login público con Google: solo scopes básicos (openid/email/profile), sin
// `gmail.readonly` ni `access_type=offline`. Esto permite publicar la app de
// OAuth en Producción sin auditoría CASA y sin pedir acceso al correo a los
// clientes. El refresh_token de Gmail para el escaneo del admin se gestiona
// por separado (ver scripts/gmail-login.mjs y api/_lib/gmail.ts).
export async function signInWithGoogle() {
  return supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      scopes: 'openid email profile',
      redirectTo: `${window.location.origin}/auth/callback`,
    },
  })
}
