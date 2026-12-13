import type { ReactNode } from 'react'
import { Icon, type IconName } from '../icons/Icon.tsx'
import styles from './StatusTag.module.css'

export type StatusTone = 'success' | 'warning' | 'error' | 'neutral' | 'earth' | 'brand'

const TONE_ICON: Record<StatusTone, IconName> = {
  success: 'exito',
  warning: 'alerta',
  error: 'conflicto',
  neutral: 'info',
  earth: 'finca',
  brand: 'cosecha',
}

export interface StatusTagProps {
  tone: StatusTone
  /** Texto visible del estado; el estado nunca depende solo del color. */
  children: ReactNode
  icon?: IconName
}

export function StatusTag({ tone, children, icon }: StatusTagProps) {
  return (
    <span className={`${styles.tag} ${styles[tone]}`} data-tone={tone}>
      <Icon name={icon ?? TONE_ICON[tone]} size={16} />
      <span>{children}</span>
    </span>
  )
}
