import type { ReactNode } from 'react'
import { Icon, type IconName } from '../icons/Icon.tsx'
import { TraceDetails } from './TraceDetails.tsx'
import styles from './Notice.module.css'

export type NoticeTone = 'info' | 'success' | 'warning' | 'error'

const TONE_ICON: Record<NoticeTone, IconName> = {
  info: 'info',
  success: 'exito',
  warning: 'alerta',
  error: 'alerta',
}

export interface NoticeProps {
  tone: NoticeTone
  title: string
  children?: ReactNode
  /** Identificador de traza del Problem Details; se muestra plegado. */
  traceId?: string
  /** Detalle técnico del servidor (en inglés), solo dentro del bloque plegado. */
  technicalDetail?: string
  action?: ReactNode
}

/** Mensaje en línea. Los errores se anuncian de inmediato; el resto, con cortesía. */
export function Notice({ tone, title, children, traceId, technicalDetail, action }: NoticeProps) {
  return (
    <div className={`${styles.notice} ${styles[tone]}`} role={tone === 'error' ? 'alert' : 'status'}>
      <Icon name={TONE_ICON[tone]} className={styles.icon} />
      <div className={styles.body}>
        <p className={styles.title}>{title}</p>
        {children ? <div className={styles.content}>{children}</div> : null}
        {traceId || technicalDetail ? <TraceDetails traceId={traceId} technicalDetail={technicalDetail} /> : null}
        {action ? <div className={styles.action}>{action}</div> : null}
      </div>
    </div>
  )
}
