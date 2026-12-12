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
    // Las rutas sin handler (identidad en modo farm, recursos de Vite) siguen a la red.
    onUnhandledFrame: 'bypass',
    quiet: true,
    serviceWorker: { url: '/mockServiceWorker.js' },
  })
  console.info(
    `[everfield] Simulación MSW activa (modo ${mode}): ${
      mode === 'all' ? 'todo simulado' : 'operaciones agrícolas simuladas; identidad y membresías contra la API real'
    }.`,
  )
}
