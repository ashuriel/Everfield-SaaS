import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { DevPanel } from './DevPanel.tsx'
import type { MockMode } from './types.ts'

/** Monta el panel de desarrollo en un nodo propio, fuera del árbol de la aplicación. */
export function mountDevPanel(mode: MockMode): void {
  const host = document.createElement('div')
  host.id = 'everfield-dev-panel'
  document.body.append(host)
  createRoot(host).render(
    <StrictMode>
      <DevPanel mode={mode} />
    </StrictMode>,
  )
}
