import styles from './Logo.module.css'

/** Marca Everfield: estrella de flamboyán y nombre (Figma B). */
export function Logo({ onDark = false }: { onDark?: boolean }) {
  return (
    <span className={`${styles.logo} ${onDark ? styles.onDark : ''}`}>
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">
        <path
          d="M12 2.5l2.6 6.3 6.9.6-5.2 4.5 1.6 6.7L12 17l-5.9 3.6 1.6-6.7-5.2-4.5 6.9-.6z"
          fill="var(--color-action-primary)"
          stroke="var(--color-chart-3)"
          strokeWidth="1"
          strokeLinejoin="round"
        />
      </svg>
      <span className={styles.name}>Everfield</span>
    </span>
  )
}
