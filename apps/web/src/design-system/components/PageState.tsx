import type { ReactNode } from 'react'
import { Icon } from '../icons/Icon.tsx'
import { Button } from './Button.tsx'
import { PAGE_STATE_TEXT, type PageStateKind } from './pageStateText.ts'
import { TraceDetails } from './TraceDetails.tsx'
import styles from './PageState.module.css'

/** Estados que admiten reintentar. "Sin permiso" y "No encontrado" no lo ofrecen. */
const RETRYABLE: ReadonlySet<PageStateKind> = new Set(['error', 'offline'])

export interface PageStateProps {
  kind: PageStateKind
  title?: string
  description?: ReactNode
  /** Acción principal (por ejemplo "Registrar venta" en una lista vacía). */
  action?: ReactNode
  /** Muestra "Reintentar" en los estados que lo admiten. */
  onRetry?: () => void
  retrying?: boolean
  traceId?: string
  technicalDetail?: string
  /** Texto accesible del esqueleto de carga. */
  loadingLabel?: string
}

export function PageState({
  kind,
  title,
  description,
  action,
  onRetry,
  retrying = false,
  traceId,
  technicalDetail,
  loadingLabel = 'Cargando…',
}: PageStateProps) {
  if (kind === 'loading') {
    return (
      <div className={styles.skeleton} role="status" aria-live="polite" aria-busy="true">
        <span className="visually-hidden">{loadingLabel}</span>
        <span className={`${styles.bar} ${styles.wide}`} aria-hidden="true" />
        <span className={styles.bar} aria-hidden="true" />
        <span className={`${styles.bar} ${styles.block}`} aria-hidden="true" />
        <span className={`${styles.bar} ${styles.narrow}`} aria-hidden="true" />
      </div>
    )
  }

  const text = PAGE_STATE_TEXT[kind]
  const canRetry = RETRYABLE.has(kind) && onRetry

  return (
    <section className={`${styles.state} ${styles[kind]}`} role={kind === 'error' || kind === 'offline' ? 'alert' : undefined}>
      <span className={styles.icon}>
        <Icon name={text.icon} size={32} />
      </span>
      <h2 className={styles.title}>{title ?? text.title}</h2>
      <div className={styles.description}>{description ?? text.description}</div>
      {canRetry || action ? (
        <div className={styles.actions}>
          {action}
          {canRetry ? (
            <Button variant={action ? 'secondary' : 'primary'} icon="reintentar" loading={retrying} onClick={onRetry}>
              Reintentar
            </Button>
          ) : null}
        </div>
      ) : null}
      {traceId || technicalDetail ? <TraceDetails traceId={traceId} technicalDetail={technicalDetail} /> : null}
    </section>
  )
}
