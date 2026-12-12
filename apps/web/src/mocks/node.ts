/** Servidor MSW para Vitest (msw/node) con los mismos handlers que el navegador. */
import { setupServer } from 'msw/node'
import { EMPTY_DATA_KEY, resetAgriDb } from './agriDb.ts'
import { createHandlers } from './handlers.ts'
import { resetCsrfTokens } from './http.ts'
import { resetIdentityDb } from './identityDb.ts'
import type { MockMode } from './types.ts'

export function createMockServer(mode: MockMode) {
  return setupServer(...createHandlers(mode))
}

/** Reinicia los datos simulados entre pruebas. */
export function resetMockData(): void {
  resetAgriDb()
  resetIdentityDb()
  resetCsrfTokens()
  globalThis.localStorage?.removeItem('everfield.escenario')
  globalThis.localStorage?.removeItem(EMPTY_DATA_KEY)
}
