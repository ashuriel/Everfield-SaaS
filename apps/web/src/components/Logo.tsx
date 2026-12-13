import { Isotipo } from './Isotipo.tsx'
import styles from './Logo.module.css'

/** Marca Everfield: isotipo y nombre. El isotipo se cambia en un solo sitio (Isotipo.tsx). */
export function Logo({ onDark = false, size = 32 }: { onDark?: boolean; size?: number }) {
  return (
    <span className={`${styles.logo} ${onDark ? styles.onDark : ''}`}>
      <Isotipo size={size} onDark={onDark} />
      <span className={styles.name}>Everfield</span>
    </span>
  )
}
