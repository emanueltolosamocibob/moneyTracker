-- Suscripciones mensuales de AlphaGroup (Mercado Pago preapproval_plan) y
-- seguimiento del tutorial inicial (una vez por usuario).

alter table public.profiles
  add column if not exists tutorial_completed_at timestamptz;

create table if not exists public.subscriptions (
  user_id uuid primary key references auth.users (id) on delete cascade,
  mp_preapproval_id text unique,
  mp_plan_id text,
  mp_payer_email text,
  status text not null default 'pending'
    check (status in ('pending', 'authorized', 'paused', 'cancelled')),
  current_period_end timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists subscriptions_mp_preapproval_idx
  on public.subscriptions (mp_preapproval_id)
  where mp_preapproval_id is not null;

alter table public.subscriptions enable row level security;

-- El usuario solo puede leer su propia suscripción; nunca crear ni modificar
-- su estado desde el navegador. Toda escritura ocurre server-side con
-- service_role después de verificar contra la API de Mercado Pago.
create policy "subscriptions: select own" on public.subscriptions
  for select using (auth.uid() = user_id);
