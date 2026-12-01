-- Crea la categoría "Suscripciones" y mueve ahí los gastos de suscripciones
-- (YouTube Premium, Google One, Coursera, Claude, PedidosYa Plus), que hasta
-- ahora estaban repartidos entre Servicios, Hobbies y Comidas.
--
-- También se actualiza el caché merchant_categories (ver 0006): sin eso, el
-- próximo mail de un comercio ya conocido volvería a caer en su categoría
-- vieja sin pasar por el LLM.
--
-- Solo se crea la categoría para usuarios que tengan algún gasto que matchee,
-- y el regex es deliberadamente acotado: "google" a secas tomaría compras de
-- Google Play o Cloud que no son suscripciones (\m...\M = límite de palabra,
-- para que "Phone" no matchee "one").

insert into public.categories (user_id, name, icon, is_default)
select distinct user_id, 'Suscripciones', 'tv', false
from public.transactions
where type = 'expense'
  and merchant ~* 'youtube|google.*\mone\M|coursera|claude|anthropic|pedidosya plus'
on conflict (user_id, name) do nothing;

update public.transactions t
set category_id = s.id
from public.categories s
where s.user_id = t.user_id
  and s.name = 'Suscripciones'
  and t.type = 'expense'
  and t.merchant ~* 'youtube|google.*\mone\M|coursera|claude|anthropic|pedidosya plus';

update public.merchant_categories m
set category_id = s.id, updated_at = now()
from public.categories s
where s.user_id = m.user_id
  and s.name = 'Suscripciones'
  and m.merchant_key ~* 'youtube|google.*\mone\M|coursera|claude|anthropic|pedidosya plus';

-- Uber estaba en Servicios: va a Transporte (y su entrada del caché también).
update public.transactions t
set category_id = c.id
from public.categories c
where c.user_id = t.user_id
  and c.name = 'Transporte'
  and t.type = 'expense'
  and t.merchant ~* '^\s*uber\s*$';

update public.merchant_categories m
set category_id = c.id, updated_at = now()
from public.categories c
where c.user_id = m.user_id
  and c.name = 'Transporte'
  and m.merchant_key ~* '^\s*uber\s*$';

-- Pagos a la Municipalidad de Córdoba sin patente en el comercio: el usuario
-- confirmó que son de la contribución del auto. providerFor no los reconoce
-- solos (podrían ser del inmueble), así que se guarda el proveedor.
update public.transactions
set provider = 'auto_municipal'
where type = 'expense'
  and provider is null
  and merchant ~* 'municipalidaddeco';
