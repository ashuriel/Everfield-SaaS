/** Servidor MSW para Vitest (msw/node) con los mismos handlers que el navegador. */
import { setupServer } from 'msw/node'
import { resetFarmDb } from './farmDb.ts'
import { createHandlers } from './handlers.ts'
import { resetCsrfTokens } from './http.ts'
import { resetIdentityDb } from './identityDb.ts'
import type { MockMode } from './types.ts'

export function createMockServer(mode: MockMode) {
  return setupServer(...createHandlers(mode))
}

/** Reinicia los datos simulados entre pruebas. */
export function resetMockData(): void {
  resetFarmDb()
  resetIdentityDb()
  resetCsrfTokens()
  globalThis.localStorage?.removeItem('everfield.escenario')
}
