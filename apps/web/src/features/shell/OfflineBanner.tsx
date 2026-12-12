import { Icon } from '../../design-system/icons/Icon.tsx'
import { useOnline } from '../../lib/useOnline.ts'
import styles from './OfflineBanner.module.css'

/** Aviso persistente mientras el navegador no tiene conexión (spec web-app-shell). */
export function OfflineBanner() {
  const online = useOnline()
  return (
    <div role="status" aria-live="polite" className={styles.region}>
      {online ? null : (
        <div className={styles.banner}>
          <Icon name="sin-conexion" />
          <span>
            <strong>Sin conexión.</strong> Lo que escribas se conserva; podrás enviarlo cuando vuelva la señal.
          </span>
        </div>
      )}
    </div>
  )
}
