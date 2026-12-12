/**
 * Aritmética de cantidades del contrato (cadenas con hasta 4 decimales) sin errores
 * de coma flotante: se opera en enteros escalados por 10⁴.
 */
const SCALE = 10_000

/** Cadena decimal → entero escalado; null si no es un decimal válido. */
export function toScaled(value: unknown): number | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null
  const text = String(value).trim()
  if (!/^-?\d+(\.\d{1,4})?$/.test(text)) return null
  return Math.round(Number(text) * SCALE)
}

/** Entero escalado → cadena con 4 decimales. */
export function fromScaled(scaled: number): string {
  return (scaled / SCALE).toFixed(4)
}

/** Producto de dos decimales escalados, redondeado a 4 decimales. */
export function multiplyScaled(a: number, b: number): number {
  return Math.round((a * b) / SCALE)
}

/** Cociente de dos decimales escalados, redondeado a 4 decimales; null si el divisor es 0. */
export function divideScaled(a: number, b: number): number | null {
  if (b === 0) return null
  return Math.round((a / b) * SCALE)
}

/** Suma cadenas decimales válidas. */
export function sum(values: string[]): string {
  return fromScaled(values.reduce((total, value) => total + (toScaled(value) ?? 0), 0))
}
