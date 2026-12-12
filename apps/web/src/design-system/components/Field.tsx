import { useId, type InputHTMLAttributes, type ReactNode, type Ref, type SelectHTMLAttributes } from 'react'
import { unitLabel, unitName } from '../../lib/format.ts'
import { Icon } from '../icons/Icon.tsx'
import styles from './Field.module.css'

interface FieldShellProps {
  id: string
  label: string
  hint?: ReactNode
  error?: string
  required?: boolean
  /** Texto adicional de la etiqueta solo para lectores de pantalla (por ejemplo, la unidad). */
  labelSuffix?: string
  children: (describedBy: string | undefined) => ReactNode
}

function FieldShell({ id, label, hint, error, required, labelSuffix, children }: FieldShellProps) {
  const hintId = hint ? `${id}-ayuda` : undefined
  const errorId = error ? `${id}-error` : undefined
  const describedBy = [errorId, hintId].filter(Boolean).join(' ') || undefined

  return (
    <div className={styles.field} data-invalid={error ? 'true' : undefined}>
      <label className={styles.label} htmlFor={id}>
        {label}
        {labelSuffix ? <span className="visually-hidden"> ({labelSuffix})</span> : null}
        {required ? (
          <span className={styles.required}>
            {' '}
            <span aria-hidden="true">*</span>
            <span className="visually-hidden">(obligatorio)</span>
          </span>
        ) : null}
      </label>
      {children(describedBy)}
      {error ? (
        <p id={errorId} className={styles.error}>
          <Icon name="alerta" size={20} />
          <span>{error}</span>
        </p>
      ) : null}
      {hint ? (
        <p id={hintId} className={styles.hint}>
          {hint}
        </p>
      ) : null}
    </div>
  )
}

export type FieldType = 'text' | 'password' | 'date' | 'quantity' | 'email' | 'search'

export interface FieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'size'> {
  label: string
  type?: FieldType
  /** Código de unidad del DDL (`quintal_do`, `tarea_do`…) para el tipo cantidad. */
  unit?: string
  hint?: ReactNode
  error?: string
  ref?: Ref<HTMLInputElement>
}

/** Campo de texto, contraseña, fecha o cantidad con unidad (56 px de alto). */
export function Field({ label, type = 'text', unit, hint, error, id, required, className, ...rest }: FieldProps) {
  const autoId = useId()
  const inputId = id ?? `campo-${autoId}`
  const isQuantity = type === 'quantity'

  return (
    <FieldShell
      id={inputId}
      label={label}
      hint={hint}
      error={error}
      required={required}
      labelSuffix={isQuantity && unit ? unitName(unit) : undefined}
    >
      {(describedBy) => (
        <div className={styles.control}>
          <input
            {...rest}
            id={inputId}
            type={isQuantity ? 'text' : type}
            inputMode={isQuantity ? 'decimal' : rest.inputMode}
            required={required}
            aria-required={required || undefined}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy}
            className={[styles.input, isQuantity && unit ? styles.withUnit : '', className ?? ''].filter(Boolean).join(' ')}
          />
          {isQuantity && unit ? (
            <span className={styles.unit} aria-hidden="true">
              {unitLabel(unit)}
            </span>
          ) : null}
        </div>
      )}
    </FieldShell>
  )
}

export interface SelectOption {
  value: string
  label: string
  disabled?: boolean
}

export interface SelectFieldProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'size'> {
  label: string
  options: SelectOption[]
  placeholder?: string
  hint?: ReactNode
  error?: string
  ref?: Ref<HTMLSelectElement>
}

/** Selector con la misma estructura de etiqueta, ayuda y error que Field. */
export function SelectField({ label, options, placeholder, hint, error, id, required, className, ...rest }: SelectFieldProps) {
  const autoId = useId()
  const selectId = id ?? `selector-${autoId}`

  return (
    <FieldShell id={selectId} label={label} hint={hint} error={error} required={required}>
      {(describedBy) => (
        <div className={styles.control}>
          <select
            {...rest}
            id={selectId}
            required={required}
            aria-required={required || undefined}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy}
            className={[styles.input, styles.select, className ?? ''].filter(Boolean).join(' ')}
          >
            {placeholder !== undefined ? <option value="">{placeholder}</option> : null}
            {options.map((option) => (
              <option key={option.value} value={option.value} disabled={option.disabled}>
                {option.label}
              </option>
            ))}
          </select>
          <span className={styles.chevron} aria-hidden="true">
            <Icon name="chevD" size={20} />
          </span>
        </div>
      )}
    </FieldShell>
  )
}
