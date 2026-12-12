import { useState } from 'react'
import { SCENARIO_LABELS, SCENARIOS, currentScenario, setStoredScenario, type Scenario } from './scenarios.ts'
import type { MockMode } from './types.ts'
import styles from './DevPanel.module.css'

/**
 * Panel de desarrollo plegable para forzar escenarios. Solo se monta en desarrollo
 * con la simulación activa (main.tsx).
 */
export function DevPanel({ mode }: { mode: MockMode }) {
  const [scenario, setScenario] = useState<Scenario | ''>(currentScenario() ?? '')
  const fromUrl = new URL(window.location.href).searchParams.has('escenario')

  function apply() {
    setStoredScenario(scenario || null)
    const url = new URL(window.location.href)
    url.searchParams.delete('escenario')
    window.location.assign(url.toString())
  }

  return (
    <details className={styles.panel} data-dev-panel>
      <summary className={styles.summary}>
        Simulación · {mode === 'all' ? 'todo' : 'escenarios'}
        {currentScenario() ? ` · ${SCENARIO_LABELS[currentScenario()!]}` : ''}
      </summary>
      <div className={styles.body}>
        <label htmlFor="dev-escenario" className={styles.label}>
          Escenario forzado
        </label>
        <select
          id="dev-escenario"
          className={styles.select}
          value={scenario}
          onChange={(event) => setScenario(event.target.value as Scenario | '')}
        >
          <option value="">Ninguno</option>
          {SCENARIOS.map((value) => (
            <option key={value} value={value}>
              {SCENARIO_LABELS[value]}
            </option>
          ))}
        </select>
        {fromUrl ? <p className={styles.hint}>El parámetro ?escenario= de la URL tiene prioridad.</p> : null}
        <div className={styles.actions}>
          <button type="button" className={styles.button} onClick={apply}>
            Aplicar y recargar
          </button>
          <button type="button" className={styles.button} onClick={() => window.location.reload()}>
            Reiniciar datos
          </button>
        </div>
      </div>
    </details>
  )
}
