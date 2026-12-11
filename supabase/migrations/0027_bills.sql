-- Pestaña "Pagos": servicios e impuestos que se pagan todos los meses, cada
-- uno con el link donde se paga, agrupados por propiedad (texto libre, p. ej.
-- un departamento). bill_payments marca cada cuenta como pagada en un mes;
-- no hay fila = pendiente.
create table public.bill_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  property text not null,
  kind text not null check (kind in ('servicio', 'impuesto')),
  name text not null,
  url text,
  created_at timestamptz not null default now()
);

alter table public.bill_accounts enable row level security;

create policy "bill_accounts: all own" on public.bill_accounts
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create table public.bill_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  account_id uuid not null references public.bill_accounts (id) on delete cascade,
  period date not null check (extract(day from period) = 1), -- primer día del mes
  paid_on date not null,
  amount numeric(14, 2) check (amount > 0),
  created_at timestamptz not null default now(),
  unique (account_id, period)
);

alter table public.bill_payments enable row level security;

create policy "bill_payments: all own" on public.bill_payments
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
