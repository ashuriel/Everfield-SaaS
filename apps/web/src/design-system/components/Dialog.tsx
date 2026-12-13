import { useId, useState, type FormEvent, type ReactNode } from 'react'
import { Button } from './Button.tsx'
import styles from './Dialog.module.css'
import { useModalDialog } from './useModalDialog.ts'

export interface DialogReason {
  label: string
  hint?: string
}

export interface DialogProps {
  open: boolean
  title: string
  description?: ReactNode
  confirmLabel: string
  cancelLabel?: string
  /** "danger" usa el botón de peligro de contorno para acciones destructivas. */
  tone?: 'default' | 'danger'
  /** Exige un motivo escrito antes de confirmar (suspender, cancelar, anular). */
  reason?: DialogReason
  loading?: boolean
  onConfirm: (reason?: string) => void
  onCancel: () => void
}

/** Diálogo de confirmación modal; con `reason`, el motivo es obligatorio. */
export function Dialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancelar',
  tone = 'default',
  reason,
  loading = false,
  onConfirm,
  onCancel,
}: DialogProps) {
  const dialogRef = useModalDialog(open)
  const titleId = useId()
  const descriptionId = useId()
  const reasonId = useId()
  const [reasonText, setReasonText] = useState('')
  const [reasonError, setReasonError] = useState<string | null>(null)

  function reset() {
    setReasonText('')
    setReasonError(null)
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (loading) return
    if (reason) {
      const trimmed = reasonText.trim()
      if (!trimmed) {
        setReasonError('Escribe el motivo para continuar.')
        document.getElementById(reasonId)?.focus()
        return
      }
      onConfirm(trimmed)
      return
    }
    onConfirm()
  }

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={(event) => {
        // Escape no cierra mientras la acción está en curso.
        event.preventDefault()
        if (!loading) {
          reset()
          onCancel()
        }
      }}
    >
      <form className={styles.form} onSubmit={handleSubmit} noValidate>
        <h2 id={titleId} className={styles.title}>
          {title}
        </h2>
        {description ? (
          <div id={descriptionId} className={styles.description}>
            {description}
          </div>
        ) : null}
        {reason ? (
          <div className={styles.reason} data-invalid={reasonError ? 'true' : undefined}>
            <label htmlFor={reasonId} className={styles.label}>
              {reason.label}
              <span className={styles.required}>
                {' '}
                <span aria-hidden="true">*</span>
                <span className="visually-hidden">(obligatorio)</span>
              </span>
            </label>
            <textarea
              id={reasonId}
              className={styles.textarea}
              rows={3}
              value={reasonText}
              aria-required="true"
              aria-invalid={reasonError ? true : undefined}
              aria-describedby={reasonError ? `${reasonId}-error` : undefined}
              onChange={(event) => {
                setReasonText(event.target.value)
                if (reasonError) setReasonError(null)
              }}
            />
            {reasonError ? (
              <p id={`${reasonId}-error`} className={styles.error}>
                {reasonError}
              </p>
            ) : reason.hint ? (
              <p className={styles.hint}>{reason.hint}</p>
            ) : null}
          </div>
        ) : null}
        <div className={styles.actions}>
          <Button
            variant="secondary"
            disabled={loading}
            onClick={() => {
              reset()
              onCancel()
            }}
          >
            {cancelLabel}
          </Button>
          <Button type="submit" variant={tone === 'danger' ? 'danger' : 'primary'} loading={loading}>
            {confirmLabel}
          </Button>
        </div>
      </form>
    </dialog>
  )
}
