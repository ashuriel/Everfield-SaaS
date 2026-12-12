import { afterAll, afterEach, beforeAll } from 'vitest'
import { createMockServer, resetMockData } from '../mocks/node.ts'
import type { MockMode } from '../mocks/types.ts'

/** Servidor MSW para pruebas de pantallas; reinicia datos, caché de pestaña y escenarios. */
export function setupMockApi(mode: MockMode = 'all') {
  const server = createMockServer(mode)
  beforeAll(() => server.listen({ onUnhandledFrame: 'error' }))
  afterEach(() => {
    server.resetHandlers()
    resetMockData()
    sessionStorage.clear()
    localStorage.clear()
    window.history.replaceState(null, '', '/')
  })
  afterAll(() => server.close())
  return server
}

/** Inicia sesión directamente contra la simulación (sin pasar por la pantalla). */
export async function signIn(username: string): Promise<void> {
  const { token } = (await (await fetch('/api/v1/identity/csrf')).json()) as { token: string }
  const response = await fetch('/api/v1/identity/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': token },
    body: JSON.stringify({ username, password: 'clave-de-simulacion' }),
  })
  if (response.status !== 204) throw new Error(`No se pudo iniciar sesión simulada: ${response.status}`)
}
