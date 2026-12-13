/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** MSW en desarrollo y pruebas: scenarios (por defecto, API real), all (pruebas) u off. */
  readonly VITE_API_MOCKS?: 'scenarios' | 'all' | 'off'
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
