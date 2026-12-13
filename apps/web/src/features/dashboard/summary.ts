/**
 * Textos del Inicio de escritorio (D16) generados a partir de los indicadores.
 * Funciones puras: no inventan cifras; si falta un dato, la frase lo dice.
 */
import type { CostSliceView, DashboardView } from '../../domain/models.ts'
import { BUSINESS_TIME_ZONE, formatDate, formatMoney, formatQuantity } from '../../lib/format.ts'

const CATEGORY_LABELS: Readonly<Record<string, string>> = {
  insumo: 'Insumos',
  mano_obra: 'Mano de obra',
  maquinaria: 'Maquinaria',
  combustible: 'Combustible',
  transporte: 'Transporte',
  servicios: 'Servicios',
  mantenimiento: 'Mantenimiento',
  otro: 'Otros gastos',
  otros: 'Otros gastos',
}

export function costCategoryLabel(category: string): string {
  const known = CATEGORY_LABELS[category]
  if (known) return known
  const text = category.replaceAll('_', ' ').trim()
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : 'Sin categoría'
}

function hourIn(now: Date): number {
  const hour = new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: BUSINESS_TIME_ZONE }).format(now)
  return Number(hour) % 24
}

/** Saludo según la hora de República Dominicana. */
export function greeting(now: Date = new Date()): string {
  const hour = hourIn(now)
  if (hour >= 5 && hour < 12) return 'Buenos días'
  if (hour >= 12 && hour < 19) return 'Buenas tardes'
  return 'Buenas noches'
}

/** Frase de resumen del ciclo: producción, costos e ingresos, y lo que falta. */
export function cycleSummary(view: DashboardView): string {
  const { production, costs, income, onHand } = view.indicators
  const parts: string[] = []
  const produced = production?.value != null ? formatQuantity(production.value, production.unit) : null
  parts.push(produced ? `${produced} cosechados` : 'todavía sin cosecha registrada')
  const spent = costs?.value != null ? formatMoney(costs.value) : null
  parts.push(spent ? `${spent} en costos` : 'sin costos registrados')
  const name = view.activeCycle?.name ?? 'El ciclo'
  let sentence = `${name} lleva ${parts.join(' y ')}`
  if (income?.value != null) {
    sentence += `; ya entraron ${formatMoney(income.value)} por ventas`
    if (onHand?.value != null && onHand.value > 0) sentence += ` y quedan ${formatQuantity(onHand.value, onHand.unit)} por vender`
  } else if (onHand?.value != null && onHand.value > 0) {
    sentence += `; aún no hay ventas y quedan ${formatQuantity(onHand.value, onHand.unit)} por vender`
  } else {
    sentence += '; aún no hay ventas'
  }
  return `${sentence}.`
}

/** Frase de "En qué se va el dinero" según el peso de la categoría principal. */
export function moneyPhrase(slices: CostSliceView[]): string {
  const total = slices.reduce((sum, slice) => sum + slice.value, 0)
  const top = slices[0]
  if (!top || total <= 0) return 'Aún no hay costos registrados.'
  const share = top.value / total
  const what = top.category === 'otros' ? 'otros gastos' : top.label.toLowerCase()
  if (slices.length === 1) return `Todo lo registrado se va en ${what}.`
  if (share >= 0.9) return `Casi todo se va en ${what}.`
  if (share >= 0.65) return `La mayor parte se va en ${what}.`
  if (share > 0.55) return `Más de la mitad se va en ${what}.`
  if (share >= 0.45) return `Casi la mitad se va en ${what}.`
  if (share >= 0.3) return `Cerca de un tercio se va en ${what}.`
  return `El gasto más alto es ${what}, sin que ninguno domine.`
}

export function percentOf(value: number, total: number): number {
  return total > 0 ? Math.round((value / total) * 100) : 0
}

export interface LogEntry {
  id: string
  /** Día civil YYYY-MM-DD. */
  day: string
  kind: 'labor' | 'cosecha' | 'venta'
  kindLabel: string
  text: string
  to?: string
}

export interface LogDay {
  day: string
  label: string
  entries: LogEntry[]
}

/** Agrupa por día, del más reciente al más antiguo, con un máximo de entradas. */
export function groupByDay(entries: LogEntry[], limit = 8, today: string = new Date().toISOString().slice(0, 10)): LogDay[] {
  const yesterday = new Date(`${today}T12:00:00Z`)
  yesterday.setUTCDate(yesterday.getUTCDate() - 1)
  const yesterdayIso = yesterday.toISOString().slice(0, 10)
  const days = new Map<string, LogEntry[]>()
  for (const entry of [...entries].sort((a, b) => b.day.localeCompare(a.day)).slice(0, limit)) {
    days.set(entry.day, [...(days.get(entry.day) ?? []), entry])
  }
  return [...days.entries()].map(([day, rows]) => ({
    day,
    label: day === today ? 'Hoy' : day === yesterdayIso ? 'Ayer' : (formatDate(day) ?? day),
    entries: rows,
  }))
}
