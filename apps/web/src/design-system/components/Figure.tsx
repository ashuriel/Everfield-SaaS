import { formatMoney, formatNumber, formatQuantity, toNumber, type NumericInput } from '../../lib/format.ts'
import styles from './Figure.module.css'

export type FigureFormat = 'number' | 'money' | 'quantity'

export interface FigureProps {
  label: string
  value: NumericInput
  format?: FigureFormat
  /** Código de unidad del DDL para el formato cantidad. */
  unit?: string
  /** Fórmula legible del indicador, por ejemplo "14,880 ÷ 12". */
  formula?: string
  /** Por qué el valor es desconocido, por ejemplo "Falta registrar una cosecha". */
  missingReason?: string
  /** Rótulo adicional, por ejemplo "parcial". */
  qualifier?: string
  /** Cifra destacada sobre la banda vaina (estandarte). */
  onDark?: boolean
  /** Cifra destacada en rojo (solo el margen). */
  accent?: boolean
  size?: 'l' | 'm'
}

function formatValue(value: NumericInput, format: FigureFormat, unit?: string): string | null {
  switch (format) {
    case 'money':
      return formatMoney(value)
    case 'quantity':
      return unit ? formatQuantity(value, unit) : formatNumber(value)
    default:
      return formatNumber(value)
  }
}

/** Cifra con etiqueta, unidad y fórmula. Un valor desconocido nunca se muestra como 0. */
export function Figure({
  label,
  value,
  format = 'number',
  unit,
  formula,
  missingReason,
  qualifier,
  onDark = false,
  accent = false,
  size = 'l',
}: FigureProps) {
  const formatted = formatValue(value, format, unit)
  const known = formatted !== null

  return (
    <div className={[styles.figure, onDark ? styles.onDark : '', accent ? styles.accent : '', styles[size]].filter(Boolean).join(' ')}>
      <p className={styles.label}>
        {label}
        {qualifier ? <span className={styles.qualifier}> · {qualifier}</span> : null}
      </p>
      {known ? (
        <data className={styles.value} value={String(toNumber(value))}>
          {formatted}
        </data>
      ) : (
        <p className={styles.missing}>
          <span className={styles.missingTitle}>Datos insuficientes</span>
          {missingReason ? <span className={styles.missingReason}>{missingReason}</span> : null}
        </p>
      )}
      {known && formula ? <p className={styles.formula}>{formula}</p> : null}
    </div>
  )
}
