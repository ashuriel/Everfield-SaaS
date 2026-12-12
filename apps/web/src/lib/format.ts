/**
 * Formato de cifras, montos, fechas y cantidades en español de República Dominicana.
 *
 * Regla del proyecto: un valor desconocido nunca se muestra como 0. Por eso todas
 * las funciones devuelven `null` cuando el valor no se conoce, y quien muestra el
 * dato (por ejemplo Figure) decide el texto "Datos insuficientes".
 */

export const LOCALE = 'es-DO'

/** Valor numérico tal como llega de la API: número, cadena decimal o desconocido. */
export type NumericInput = number | string | null | undefined

/** Códigos de `estandares_medida.codigo` (docs/db/sql/05_catalogos_semilla.sql). */
export const UNIT_CODES = ['m2', 'ha', 'tarea_do', 'kg', 'lb', 'quintal_do', 'l', 'unidad', 'saco'] as const
export type UnitCode = (typeof UNIT_CODES)[number]

interface UnitLabel {
  /** Forma para exactamente 1. */
  one: string
  /** Forma para cualquier otra cantidad. */
  other: string
  /** Nombre completo para etiquetas y lectores de pantalla. */
  name: string
}

export const UNIT_LABELS: Record<UnitCode, UnitLabel> = {
  m2: { one: 'm²', other: 'm²', name: 'metros cuadrados' },
  ha: { one: 'ha', other: 'ha', name: 'hectáreas' },
  tarea_do: { one: 'tarea', other: 'tareas', name: 'tareas' },
  kg: { one: 'kg', other: 'kg', name: 'kilogramos' },
  lb: { one: 'lb', other: 'lb', name: 'libras' },
  quintal_do: { one: 'qq', other: 'qq', name: 'quintales' },
  l: { one: 'L', other: 'L', name: 'litros' },
  unidad: { one: 'unidad', other: 'unidades', name: 'unidades' },
  saco: { one: 'saco', other: 'sacos', name: 'sacos' },
}

export function isUnitCode(value: string): value is UnitCode {
  return (UNIT_CODES as readonly string[]).includes(value)
}

/** Convierte la entrada en número, o `null` si es desconocida o no es un número finito. */
export function toNumber(value: NumericInput): number | null {
  if (value === null || value === undefined) return null
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  const trimmed = value.trim()
  if (trimmed === '') return null
  const parsed = Number(trimmed)
  return Number.isFinite(parsed) ? parsed : null
}

export function isKnown(value: NumericInput): boolean {
  return toNumber(value) !== null
}

export interface NumberFormatOptions {
  minimumFractionDigits?: number
  maximumFractionDigits?: number
}

export function formatNumber(value: NumericInput, options: NumberFormatOptions = {}): string | null {
  const number = toNumber(value)
  if (number === null) return null
  return new Intl.NumberFormat(LOCALE, {
    minimumFractionDigits: options.minimumFractionDigits ?? 0,
    maximumFractionDigits: options.maximumFractionDigits ?? 2,
  }).format(number)
}

/** Monto en pesos dominicanos: "RD$ 15,200.00". */
export function formatMoney(value: NumericInput): string | null {
  const formatted = formatNumber(value, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return formatted === null ? null : `RD$ ${formatted}`
}

/** Símbolo o palabra de la unidad según la cantidad ("1 tarea", "3 tareas"). */
export function unitLabel(unit: string, quantity?: number | null): string {
  if (!isUnitCode(unit)) return unit
  const label = UNIT_LABELS[unit]
  return quantity === 1 ? label.one : label.other
}

export function unitName(unit: string): string {
  return isUnitCode(unit) ? UNIT_LABELS[unit].name : unit
}

/** Cantidad con su unidad: "12 qq", "40 tareas". */
export function formatQuantity(value: NumericInput, unit: string, options?: NumberFormatOptions): string | null {
  const number = toNumber(value)
  if (number === null) return null
  const formatted = formatNumber(number, options)
  return `${formatted} ${unitLabel(unit, number)}`
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/

function toDate(value: string | Date): Date | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value
  const match = ISO_DATE.exec(value)
  // Una fecha sin hora (YYYY-MM-DD) se interpreta como día civil, sin desplazamiento horario.
  const date = match ? new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))) : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

/** Fecha corta: "10 dic 2026". */
export function formatDate(value: string | Date | null | undefined): string | null {
  if (value === null || value === undefined || value === '') return null
  const date = toDate(value)
  if (!date) return null
  const isCivilDate = typeof value === 'string' && ISO_DATE.test(value)
  return new Intl.DateTimeFormat(LOCALE, {
    dateStyle: 'medium',
    timeZone: isCivilDate ? 'UTC' : undefined,
  }).format(date)
}

/** Fecha de hoy en formato YYYY-MM-DD, en la zona horaria del dispositivo. */
export function todayIsoDate(now: Date = new Date()): string {
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/** Zona horaria de negocio de la API (fechas inclusivas en America/Santo_Domingo). */
export const BUSINESS_TIME_ZONE = 'America/Santo_Domingo'

/** Día civil (YYYY-MM-DD) de un instante de la API, en la zona horaria de negocio. */
export function civilDate(instant: string | null | undefined): string | null {
  if (!instant) return null
  const date = new Date(instant)
  if (Number.isNaN(date.getTime())) return null
  return new Intl.DateTimeFormat('en-CA', { timeZone: BUSINESS_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)
}

/**
 * Instante que se envía a la API para un día elegido en un formulario. La API rechaza
 * fechas futuras: hoy se envía como "ahora" y un día anterior, a mediodía de República Dominicana.
 */
export function businessInstant(day: string, now: Date = new Date()): string {
  return day === todayIsoDate(now) ? now.toISOString() : `${day}T12:00:00-04:00`
}
