import isotipoUrl from '../assets/isotipo.svg'
import styles from './Isotipo.module.css'

/**
 * Isotipo de Everfield (D18). Todo el logo pasa por aquí y lee `src/assets/isotipo.svg`
 * (también es el favicon, en `index.html`): para cambiar la marca basta con reemplazar
 * ese archivo. El dibujo tiene detalles en carbón (#1E1A17), así que sobre fondos
 * oscuros (`onDark`) se apoya en un disco claro para que no desaparezcan.
 */
export function Isotipo({ size = 32, label, onDark = false }: { size?: number; label?: string; onDark?: boolean }) {
  const img = <img src={isotipoUrl} width={size} height={size} alt={label ?? ''} className={styles.img} />
  return onDark ? (
    <span className={styles.disc} style={{ padding: Math.round(size * 0.08) }}>
      {img}
    </span>
  ) : (
    img
  )
}
