-- Proveedor de un gasto de Servicios o Impuestos, para poder filtrarlos en la
-- sección "Servicios e Impuestos" (src/pages/ServicesTaxes.tsx). El comercio
-- (`merchant`) no alcanza: el impuesto del auto y el inmobiliario de Rentas
-- llegan con el mismo comercio, así que el usuario lo asigna a mano. Lista
-- cerrada a propósito — la misma que PROVIDERS en ServicesTaxes.tsx.
alter table public.transactions add column provider text
  check (provider in (
    'aguas_cordobesas', 'ecogas', 'epec',
    'auto_municipal', 'auto_provincial', 'inmueble_municipal', 'inmueble_provincial'
  ));
