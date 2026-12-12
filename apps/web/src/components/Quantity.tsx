import type { QuantityView } from '../domain/models.ts'
import { formatMoney, formatQuantity } from '../lib/format.ts'

/** Cantidad con su unidad; un valor desconocido se muestra como texto, nunca como 0. */
export function Quantity({ value, missing = 'Sin dato' }: { value: QuantityView | null | undefined; missing?: string }) {
  const text = value ? formatQuantity(value.value, value.unit) : null
  return text ? <data value={String(value!.value)}>{text}</data> : <span className="app-muted">{missing}</span>
}

export function Money({ value, missing = 'Sin dato' }: { value: number | null | undefined; missing?: string }) {
  const text = formatMoney(value)
  return text ? <data value={String(value)}>{text}</data> : <span className="app-muted">{missing}</span>
}
