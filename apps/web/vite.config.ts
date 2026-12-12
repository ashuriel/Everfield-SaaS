import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// API de desarrollo (perfil "integration" de src/Everfield.Api). Solo la usa el
// proxy del servidor de Vite: el código del navegador llama siempre a /api/v1.
const API_TARGET = 'https://localhost:7230'

const DEV_PORT = 5173
const E2E_PORT = 5180

// Certificado de desarrollo de .NET exportado en PEM (ver README):
// dotnet dev-certs https --export-path .cert/localhost.pem --format Pem --no-password
const certFile = fileURLToPath(new URL('./.cert/localhost.pem', import.meta.url))
const keyFile = fileURLToPath(new URL('./.cert/localhost.key', import.meta.url))

function loadHttpsCertificate() {
  if (!existsSync(certFile) || !existsSync(keyFile)) {
    return undefined
  }
  return { cert: readFileSync(certFile), key: readFileSync(keyFile) }
}

export default defineConfig(({ command, mode }) => {
  // El modo e2e corre por HTTP con la simulación completa (VITE_API_MOCKS=all),
  // de modo que Playwright no depende del certificado ni de la API.
  const isE2e = mode === 'e2e'
  const https = command === 'serve' && !isE2e ? loadHttpsCertificate() : undefined

  if (command === 'serve' && !isE2e && mode !== 'test' && !https) {
    console.warn(
      '\n[everfield] No se encontró .cert/localhost.pem y .cert/localhost.key: el servidor arranca por HTTP.\n' +
        '            Las cookies __Host- de la API exigen HTTPS. Consulta apps/web/README.md para exportar el certificado.\n',
    )
  }

  return {
    plugins: [react()],
    // El service worker de MSW vive en dev-public/ y solo lo sirve el servidor de
    // desarrollo: la compilación de producción copia public/, que no lo contiene.
    publicDir: command === 'serve' ? 'dev-public' : 'public',
    server: {
      port: isE2e ? E2E_PORT : DEV_PORT,
      strictPort: true,
      https,
      proxy: {
        '/api/v1': {
          target: API_TARGET,
          // Node no confía en el almacén de certificados de Windows donde vive
          // el certificado de desarrollo de .NET; el destino es siempre localhost.
          secure: false,
          // Conserva el host del frontend para que las cookies queden ligadas a su origen.
          changeOrigin: false,
        },
      },
    },
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.ts'],
      include: ['src/**/*.test.{ts,tsx}'],
      restoreMocks: true,
    },
  }
})
