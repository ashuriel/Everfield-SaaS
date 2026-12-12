/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Simulación con MSW en desarrollo y pruebas: farm (por defecto), all u off. */
  readonly VITE_API_MOCKS?: 'farm' | 'all' | 'off'
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
