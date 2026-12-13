import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import './design-system/index.css'

/**
 * Simulación con MSW (D9). Todo el código de src/mocks queda detrás de
 * `import.meta.env.DEV`: en producción Vite elimina estas importaciones.
 */
async function enableMocks(): Promise<void> {
  if (!import.meta.env.DEV) return
  const mode = import.meta.env.VITE_API_MOCKS ?? 'scenarios'
  if (mode === 'off') return
  const [{ startMocks }, { mountDevPanel }] = await Promise.all([
    import('./mocks/browser.ts'),
    import('./mocks/mountDevPanel.tsx'),
  ])
  await startMocks(mode)
  mountDevPanel(mode)
}

const root = document.getElementById('root')
if (!root) {
  throw new Error('No se encontró el elemento #root en index.html.')
}

enableMocks()
  .catch((error: unknown) => {
    console.error('[everfield] No se pudo iniciar la simulación MSW.', error)
  })
  .finally(() => {
    createRoot(root).render(
      <StrictMode>
        <App />
      </StrictMode>,
    )
  })
