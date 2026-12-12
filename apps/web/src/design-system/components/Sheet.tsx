import { useId, type ReactNode } from 'react'
import { Icon } from '../icons/Icon.tsx'
import styles from './Sheet.module.css'
import { useModalDialog } from './useModalDialog.ts'

export interface SheetProps {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
}

/**
 * Hoja inferior en móvil y panel lateral desde 1024 px (acción "Registrar").
 * Escape o el botón cerrar la cierran y el foco vuelve al disparador.
 */
export function Sheet({ open, onClose, title, children }: SheetProps) {
  const dialogRef = useModalDialog(open)
  const titleId = useId()

  return (
    <dialog
      ref={dialogRef}
      className={styles.sheet}
      aria-labelledby={titleId}
      onClose={() => {
        if (open) onClose()
      }}
      onClick={(event) => {
        // Clic en el fondo (fuera del contenido) cierra la hoja.
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className={styles.panel}>
        <header className={styles.header}>
          <h2 id={titleId} className={styles.title}>
            {title}
          </h2>
          <button type="button" className={styles.close} onClick={onClose}>
            <Icon name="cerrar" label="Cerrar" />
          </button>
        </header>
        <div className={styles.content}>{open ? children : null}</div>
      </div>
    </dialog>
  )
}
