import type { CSSProperties, ReactNode } from 'react'
import { Link } from 'react-router'
import styles from './TableList.module.css'

export interface TableListColumn {
  label: string
  /** Ancho de la columna en `grid-template-columns` (por defecto 1fr). */
  width?: string
  align?: 'start' | 'end'
}

export interface TableListRow {
  id: string
  to?: string
  /** id del elemento, para anclas como `#venta-<id>`. */
  anchorId?: string
  cells: ReactNode[]
}

/**
 * Lista con aspecto de tabla para escritorio (D17). Conserva la semántica de lista
 * (`ul` con nombre y una fila enlazada por elemento) que usan la navegación por
 * teclado y las pruebas, y añade a cada celda su encabezado como texto oculto para
 * lectores de pantalla. La fila de encabezados es solo visual.
 */
export function TableList({ label, columns, rows }: { label: string; columns: TableListColumn[]; rows: TableListRow[] }) {
  const template = { '--columns': columns.map((column) => column.width ?? 'minmax(0, 1fr)').join(' ') } as CSSProperties
  const cells = (row: TableListRow) =>
    row.cells.map((cell, index) => {
      const column = columns[index]
      return (
        <span key={index} className={styles.cell} data-align={column?.align ?? 'start'}>
          {index > 0 && column ? <span className="visually-hidden">{column.label}: </span> : null}
          {cell}
        </span>
      )
    })
  return (
    <div className={styles.table} style={template}>
      <div className={styles.head} aria-hidden="true">
        {columns.map((column) => (
          <span key={column.label} className={styles.cell} data-align={column.align ?? 'start'}>
            {column.label}
          </span>
        ))}
      </div>
      <ul className={styles.body} aria-label={label}>
        {rows.map((row) => (
          <li key={row.id} id={row.anchorId} className={styles.item}>
            {row.to ? (
              <Link to={row.to} className={styles.row}>
                {cells(row)}
              </Link>
            ) : (
              <div className={styles.row}>{cells(row)}</div>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
