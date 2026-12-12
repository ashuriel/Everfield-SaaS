import { Isotipo } from '../components/Isotipo.tsx'
import { Surcos } from '../design-system/components/Surcos.tsx'
import styles from './OrganizationLoading.module.css'

export interface OrganizationLoadingProps {
  /** Nombre de la organización, si ya se conoce (de la lista o de la consulta). */
  name: string | null
  locality: string | null
  roleLabel: string | null
  /** Pasos terminados de `total`: sesión, organización y datos iniciales. */
  done: number
  total: number
}

/** Pantalla de carga al entrar a una organización (D15): vaina con surcos e isotipo. */
export function OrganizationLoading({ name, locality, roleLabel, done, total }: OrganizationLoadingProps) {
  const percent = Math.round((Math.min(done, total) / total) * 100)
  const details = [locality, roleLabel].filter(Boolean).join(' · ')
  return (
    <main className={`${styles.screen} surcos-host`}>
      <Surcos tono="oscuro" />
      <div className={styles.content} role="status" aria-live="polite">
        <Isotipo size={64} onDark />
        <p className={styles.title}>{name ? `Entrando a ${name}` : 'Entrando a la organización'}</p>
        <p className={styles.details}>{details || ' '}</p>
        <div
          className={styles.track}
          role="progressbar"
          aria-label="Progreso de la carga"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
        >
          <div className={styles.bar} style={{ width: `${Math.max(percent, 8)}%` }} />
        </div>
      </div>
    </main>
  )
}
