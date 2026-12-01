import type { Transaction } from '../types/database'

export type ProviderKind = 'servicios' | 'impuestos'

// Misma lista que el check de transactions.provider (migración 0024). `match`
// reconoce el proveedor por el comercio mientras no haya uno guardado; los que
// no lo tienen (o no matchean) se asignan a mano desde el modal de edición de
// Transacciones o desde la tabla de Servicios e Impuestos.
export const PROVIDERS: { value: string; label: string; kind: ProviderKind; match?: RegExp }[] = [
  { value: 'aguas_cordobesas', label: 'Aguas Cordobesas', kind: 'servicios', match: /aguas\s*cordobesas/i },
  { value: 'ecogas', label: 'Ecogas', kind: 'servicios', match: /ecogas|gas\s*del\s*centro/i },
  { value: 'epec', label: 'EPEC', kind: 'servicios', match: /\bepec\b/i },
  // La contribución municipal del auto llega con la patente en el comercio
  // ("IMPUESTOS MUNICIPALES AB672VT"); formatos AA000AA y AAA000.
  {
    value: 'auto_municipal',
    label: 'Auto · Municipal',
    kind: 'impuestos',
    match: /municipal.*\b([a-z]{2}\d{3}[a-z]{2}|[a-z]{3}\d{3})\b/i,
  },
  { value: 'auto_provincial', label: 'Auto · Provincial', kind: 'impuestos' },
  { value: 'inmueble_municipal', label: 'Inmueble · Municipal', kind: 'impuestos' },
  { value: 'inmueble_provincial', label: 'Inmueble · Provincial', kind: 'impuestos' },
]

export function providerFor(t: Pick<Transaction, 'provider' | 'merchant'>) {
  const value = t.provider ?? PROVIDERS.find((p) => p.match?.test(t.merchant ?? ''))?.value
  return PROVIDERS.find((p) => p.value === value) ?? null
}
