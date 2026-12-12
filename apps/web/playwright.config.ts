import { defineConfig } from '@playwright/test'

/**
 * Pruebas de extremo a extremo (D11).
 *
 * - Modo simulado (por defecto): `npm run dev:e2e` por HTTP en el puerto 5180, con MSW
 *   simulando toda la API. No necesita la API ni el certificado.
 * - Modo real (`E2E_API=real`): `npm run dev` por HTTPS en el puerto 5173; identidad,
 *   organizaciones y membresías van a la API (perfil `integration`) y lo agrícola sigue
 *   simulado. Las credenciales llegan por `E2E_USUARIO` y `E2E_CLAVE`, nunca por archivo.
 *
 * Navegador: `E2E_CANAL` (msedge, chrome…). En Windows se usa Edge por defecto para no
 * descargar Chromium; en otros sistemas, el Chromium de Playwright (`npx playwright install chromium`).
 */
const real = process.env.E2E_API === 'real'
const port = Number(process.env.E2E_PORT ?? (real ? 5173 : 5180))
const baseURL = real ? `https://localhost:${port}` : `http://localhost:${port}`
const channel = process.env.E2E_CANAL ?? (process.platform === 'win32' ? 'msedge' : undefined)

if (real && (!process.env.E2E_USUARIO || !process.env.E2E_CLAVE)) {
  throw new Error('E2E_API=real necesita E2E_USUARIO y E2E_CLAVE en el entorno.')
}

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'list' : [['list'], ['html', { open: 'never' }]],
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL,
    locale: 'es-DO',
    timezoneId: 'America/Santo_Domingo',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    ignoreHTTPSErrors: real,
    channel,
    // El service worker de MSW no se registra con un certificado que el navegador no acepte.
    launchOptions: real ? { args: ['--ignore-certificate-errors'] } : {},
  },
  projects: [
    { name: 'movil', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
    { name: 'escritorio', use: { viewport: { width: 1440, height: 900 } } },
  ],
  webServer: {
    command: real ? 'npm run dev' : `npm run dev:e2e -- --port ${port}`,
    url: baseURL,
    ignoreHTTPSErrors: true,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
})
