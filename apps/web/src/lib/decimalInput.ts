/**
 * Cantidades escritas por la persona: punto decimal (es-DO), hasta 4 decimales.
 * Se opera en enteros escalados por 10⁴ para que el reparto de una cosecha cuadre exacto.
 */
const SCALE = 10_000
const PATTERN = /^\d+(\.\d{1,4})?$/

export const DECIMAL_HINT = 'Usa punto para los decimales, por ejemplo 12.5.'

export function parseScaled(value: string | null | undefined): number | null {
  const text = (value ?? '').trim()
  if (!PATTERN.test(text)) return null
  return Math.round(Number(text) * SCALE)
}

export function isDecimalInput(value: string | null | undefined): boolean {
  return parseScaled(value) !== null
}

export function scaledToNumber(scaled: number): number {
  return scaled / SCALE
}

/** Texto del contrato (cadena decimal) desde lo escrito. */
export function toContractDecimal(value: string): string {
  const scaled = parseScaled(value)
  return scaled === null ? value.trim() : (scaled / SCALE).toFixed(4)
}

/** Producto de dos cantidades escritas; null si alguna no es válida. */
export function multiplyInputs(a: string, b: string): number | null {
  const x = parseScaled(a)
  const y = parseScaled(b)
  if (x === null || y === null) return null
  return Math.round((x * y) / SCALE) / SCALE
}
