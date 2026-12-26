-- Roles de usuario sobre `profiles` para diferenciar cuentas internas
-- (`admin`, `standard`) de clientes externos (`alpha_group`).
--
-- Los usuarios nuevos entran por defecto como `alpha_group` (el trigger
-- `handle_new_user` hereda el DEFAULT de la columna), y la cuenta dueña del
-- proyecto queda marcada como `admin`.

alter table public.profiles
  add column if not exists role text not null default 'alpha_group'
  check (role in ('admin', 'standard', 'alpha_group'));

update public.profiles
set role = 'admin'
where lower(email) = 'tolosaema11@gmail.com';

-- `profiles` tiene una política `update own` para el usuario autenticado:
-- este trigger impide que un cliente cambie su propio `role` desde el
-- navegador. Cuando el update viene de SQL Editor o `service_role`,
-- `auth.uid()` es null y el cambio de rol se permite normalmente.
create or replace function public.prevent_role_self_change()
returns trigger
language plpgsql
as $$
begin
  if new.role is distinct from old.role and auth.uid() is not null then
    raise exception 'No está permitido modificar el rol desde el cliente.';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_prevent_role_self_change on public.profiles;

create trigger profiles_prevent_role_self_change
  before update on public.profiles
  for each row execute procedure public.prevent_role_self_change();
