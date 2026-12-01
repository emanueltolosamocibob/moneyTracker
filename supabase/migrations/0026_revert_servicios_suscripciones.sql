-- Deshace 0024 y 0025 por decisión del usuario (se revirtió también el código
-- de la sección Servicios e Impuestos). Mismo criterio que 0023: las
-- migraciones aplicadas quedan en el historial y esta las compensa, en vez de
-- reparar el historial a mano.
--
-- Cada gasto vuelve a la categoría que tenía antes de 0025 (relevado antes de
-- aplicarla): Coursera estaba en Hobbies, "PedidosYa Plus" (sin DLO*) en
-- Comidas, y el resto (YouTube, Google One, DLO*PedidosYa Plus) en Servicios.
-- Uber vuelve de Transporte a Servicios.

update public.transactions t
set category_id = c.id
from public.categories s, public.categories c
where s.id = t.category_id
  and s.name = 'Suscripciones'
  and c.user_id = t.user_id
  and c.name = case
    when t.merchant ~* 'coursera' then 'Hobbies'
    when t.merchant ~* '^\s*pedidosya plus\s*$' then 'Comidas'
    else 'Servicios'
  end;

update public.merchant_categories m
set category_id = c.id, updated_at = now()
from public.categories s, public.categories c
where s.id = m.category_id
  and s.name = 'Suscripciones'
  and c.user_id = m.user_id
  and c.name = case when m.merchant_key ~* 'coursera' then 'Hobbies' else 'Servicios' end;

update public.transactions t
set category_id = c.id
from public.categories c
where c.user_id = t.user_id
  and c.name = 'Servicios'
  and t.type = 'expense'
  and t.merchant ~* '^\s*uber\s*$';

update public.merchant_categories m
set category_id = c.id, updated_at = now()
from public.categories c
where c.user_id = m.user_id
  and c.name = 'Servicios'
  and m.merchant_key ~* '^\s*uber\s*$';

-- Ya sin gastos ni caché apuntándole.
delete from public.categories where name = 'Suscripciones';

-- Se pierden los 3 pagos a la Municipalidad marcados como auto_municipal en
-- 0025; vuelven a ser gastos comunes de Impuestos.
alter table public.transactions drop column provider;
