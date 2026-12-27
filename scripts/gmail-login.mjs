// Genera un refresh_token de Gmail (scope gmail.readonly) usando un cliente
// OAuth privado en modo Testing, independiente del login público de Supabase.
//
// Uso:
//   GMAIL_CLIENT_ID=... GMAIL_CLIENT_SECRET=... node scripts/gmail-login.mjs
//
// Opcional: si también pasás SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY, guarda
// el refresh_token directamente en `gmail_connections` para tu cuenta `admin`.
//
// En Google Cloud Console (el cliente OAuth privado para Gmail), agregá como
// Authorized redirect URI: http://localhost:3333/callback

import http from 'node:http'
import { createClient } from '@supabase/supabase-js'

const PORT = 3333
const REDIRECT_URI = `http://localhost:${PORT}/callback`
const SCOPE = 'https://www.googleapis.com/auth/gmail.readonly openid email'

const clientId = process.env.GMAIL_CLIENT_ID || process.env.GOOGLE_CLIENT_ID
const clientSecret = process.env.GMAIL_CLIENT_SECRET || process.env.GOOGLE_CLIENT_SECRET

if (!clientId || !clientSecret) {
  console.error('Faltan GMAIL_CLIENT_ID y GMAIL_CLIENT_SECRET (o GOOGLE_CLIENT_ID/SECRET).')
  process.exit(1)
}

const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth')
authUrl.searchParams.set('client_id', clientId)
authUrl.searchParams.set('redirect_uri', REDIRECT_URI)
authUrl.searchParams.set('response_type', 'code')
authUrl.searchParams.set('scope', SCOPE)
authUrl.searchParams.set('access_type', 'offline')
authUrl.searchParams.set('prompt', 'consent')

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://localhost:${PORT}`)
  if (url.pathname !== '/callback') {
    res.writeHead(404)
    res.end('Not found')
    return
  }

  const error = url.searchParams.get('error')
  const code = url.searchParams.get('code')
  if (error || !code) {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end(`Error de autorización: ${error ?? 'falta code'}`)
    server.close()
    process.exit(1)
  }

  try {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: REDIRECT_URI,
        grant_type: 'authorization_code',
      }),
    })
    const tokenJson = await tokenRes.json()
    if (!tokenRes.ok || !tokenJson.refresh_token) {
      throw new Error(`No se obtuvo refresh_token: ${JSON.stringify(tokenJson)}`)
    }

    const userRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    })
    const userJson = userRes.ok ? await userRes.json() : {}
    const email = userJson.email ?? null

    console.log('\n=== REFRESH TOKEN DE GMAIL ===')
    if (email) console.log(`Email: ${email}`)
    console.log(`refresh_token: ${tokenJson.refresh_token}\n`)

    if (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY && email) {
      const admin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY)
      const { data: profile, error: profileErr } = await admin
        .from('profiles')
        .select('id, email')
        .ilike('email', email)
        .maybeSingle()

      if (profileErr || !profile) {
        console.warn(`No se encontró perfil en Supabase para ${email}; actualizá gmail_connections a mano.`)
      } else {
        const { error: upsertErr } = await admin.from('gmail_connections').upsert({
          user_id: profile.id,
          email: profile.email,
          refresh_token: tokenJson.refresh_token,
          connected_at: new Date().toISOString(),
        })
        if (upsertErr) throw upsertErr
        console.log(`Guardado automáticamente en gmail_connections para ${profile.email}.`)
      }
    }

    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end('Listo! Ya podés cerrar esta pestaña y volver a la terminal.')
  } catch (err) {
    console.error('Falló el intercambio de token:', err)
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end('Error al obtener el token. Revisá la terminal.')
    process.exitCode = 1
  } finally {
    server.close()
  }
})

server.listen(PORT, () => {
  console.log('Abrí esta URL en tu navegador para autorizar Gmail (solo lectura):\n')
  console.log(authUrl.toString())
  console.log('\nEsperando callback en', REDIRECT_URI, '...')
})
