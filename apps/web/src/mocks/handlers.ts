import { farmHandlers } from './farmHandlers.ts'
import { identityHandlers } from './identityHandlers.ts'
import { scenarioHandler } from './scenarios.ts'
import type { MockMode } from './types.ts'

/**
 * Handlers por modo (D9):
 * - `farm`: solo operaciones agrícolas; identidad, organizaciones y membresías van a la API real.
 * - `all`: todo simulado, sin backend.
 * El handler de escenarios va primero y deja pasar la solicitud si no hay escenario activo.
 */
export function createHandlers(mode: MockMode) {
  return [scenarioHandler(mode), ...farmHandlers(mode), ...(mode === 'all' ? identityHandlers() : [])]
}
