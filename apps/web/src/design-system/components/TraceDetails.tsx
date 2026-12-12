import styles from './TraceDetails.module.css'

export interface TraceDetailsProps {
  traceId?: string
  technicalDetail?: string
}

/** Detalle técnico plegado (cerrado por defecto) con el identificador de traza. */
export function TraceDetails({ traceId, technicalDetail }: TraceDetailsProps) {
  return (
    <details className={styles.details}>
      <summary className={styles.summary}>Detalle técnico</summary>
      <dl className={styles.list}>
        {traceId ? (
          <>
            <dt>Identificador de traza</dt>
            <dd>
              <code>{traceId}</code>
            </dd>
          </>
        ) : null}
        {technicalDetail ? (
          <>
            <dt>Mensaje del servidor</dt>
            <dd>{technicalDetail}</dd>
          </>
        ) : null}
      </dl>
    </details>
  )
}
