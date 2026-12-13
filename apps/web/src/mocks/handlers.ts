import { agriHandlers } from './agriHandlers.ts'
import { identityHandlers } from './identityHandlers.ts'
import { scenarioHandler } from './scenarios.ts'
import type { MockMode } from './types.ts'

/**
 * Handlers por modo (D9):
 * - `all`: toda la API simulada, sin backend (Vitest y Playwright).
 * - `scenarios`: solo escenarios forzados delante de la API real (desarrollo).
 * El handler de escenarios va primero y deja pasar la solicitud si no hay escenario activo.
 */
export function createHandlers(mode: MockMode) {
  return [scenarioHandler(), ...(mode === 'all' ? [...agriHandlers(), ...identityHandlers()] : [])]
}
