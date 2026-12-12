import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { Icon } from '../design-system/icons/Icon.tsx'
import styles from './Page.module.css'

export interface PageHeaderProps {
  title: string
  eyebrow?: string
  description?: ReactNode
  back?: { to: string; label: string }
  actions?: ReactNode
}

export function PageHeader({ title, eyebrow, description, back, actions }: PageHeaderProps) {
  return (
    <header className={styles.header}>
      {back ? (
        <Link to={back.to} className={styles.back}>
          <Icon name="atras" />
          {back.label}
        </Link>
      ) : null}
      <div className={styles.titleRow}>
        <div>
          {eyebrow ? <p className={styles.eyebrow}>{eyebrow}</p> : null}
          <h1 className={styles.title}>{title}</h1>
        </div>
        {actions ? <div className={styles.actions}>{actions}</div> : null}
      </div>
      {description ? <div className={styles.description}>{description}</div> : null}
    </header>
  )
}

export function Card({
  title,
  children,
  action,
  tone,
}: {
  title?: string
  children: ReactNode
  action?: ReactNode
  /** `aviso`: fondo crema, reservado para avisos y pendientes. */
  tone?: 'aviso'
}) {
  return (
    <section className={styles.card} aria-label={title} data-tone={tone}>
      {title || action ? (
        <div className={styles.cardHeader}>
          {title ? <h2 className={styles.cardTitle}>{title}</h2> : <span />}
          {action}
        </div>
      ) : null}
      {children}
    </section>
  )
}

/** Fila de lista con enlace opcional; todo el contenido es el área táctil. */
export function ListRow({ to, children, trailing }: { to?: string; children: ReactNode; trailing?: ReactNode }) {
  const content = (
    <>
      <div className={styles.rowMain}>{children}</div>
      {trailing ? <div className={styles.rowTrailing}>{trailing}</div> : null}
      {to ? <Icon name="chev" /> : null}
    </>
  )
  return <li className={styles.row}>{to ? <Link to={to} className={styles.rowLink}>{content}</Link> : <div className={styles.rowStatic}>{content}</div>}</li>
}

export function List({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <ul className={styles.list} aria-label={label}>
      {children}
    </ul>
  )
}
