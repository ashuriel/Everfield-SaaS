/**
 * Arranque de MSW en el navegador. main.tsx lo importa solo detrás de
 * `import.meta.env.DEV`, así que nunca forma parte de la compilación de producción.
 */
import { setupWorker } from 'msw/browser'
import { createHandlers } from './handlers.ts'
import type { MockMode } from './types.ts'

export async function startMocks(mode: MockMode): Promise<void> {
  const worker = setupWorker(...createHandlers(mode))
  await worker.start({
    // Las rutas sin handler (la API real en modo scenarios, recursos de Vite) siguen a la red.
    onUnhandledFrame: 'bypass',
    quiet: true,
    serviceWorker: { url: '/mockServiceWorker.js' },
  })
  console.info(
    `[everfield] Simulación MSW activa (modo ${mode}): ${
      mode === 'all' ? 'todo simulado' : 'API real; solo los escenarios forzados se simulan'
    }.`,
  )
}
