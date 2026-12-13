import { expect, type Page } from '@playwright/test'

/** Modo de la API en esta ejecución (ver playwright.config.ts). */
export const REAL_API = process.env.E2E_API === 'real'

/** En simulación, cualquier contraseña distinta de "incorrecta" entra (apps/web/README.md). */
const MOCK_PASSWORD = 'clave-de-simulacion'

export interface Credentials {
  usuario: string
  clave: string
}

/** Cuenta con una organización `admin` y otra `member` (productor.demo en ambos modos). */
export function mainAccount(): Credentials {
  return REAL_API
    ? { usuario: process.env.E2E_USUARIO!, clave: process.env.E2E_CLAVE! }
    : { usuario: 'productor.demo', clave: MOCK_PASSWORD }
}

export function mockAccount(usuario: string): Credentials {
  return { usuario, clave: MOCK_PASSWORD }
}

export async function logIn(page: Page, { usuario, clave }: Credentials, path = '/') {
  await page.goto(path)
  await expect(page).toHaveURL(/\/iniciar-sesion/)
  await page.getByLabel('Usuario').fill(usuario)
  await page.getByLabel('Contraseña').fill(clave)
  await page.getByRole('button', { name: 'Entrar' }).click()
}

/** Elige en el selector la organización con el rol indicado y devuelve su ID. */
export async function chooseOrganization(page: Page, role: 'Administrador' | 'Miembro'): Promise<string> {
  await page.getByRole('list', { name: 'Organizaciones' }).getByRole('button', { name: new RegExp(`Rol: ${role}`) }).click()
  await expect(page).toHaveURL(/\/o\/[^/]+$/)
  return new URL(page.url()).pathname.split('/')[2]!
}

/** "Registrar" visible en cada tamaño: barra inferior en móvil, barra superior en escritorio. */
export async function openRegister(page: Page, what: 'Labor' | 'Cosecha' | 'Venta') {
  await page.getByRole('button', { name: 'Registrar', exact: true }).filter({ visible: true }).click()
  await page.getByRole('dialog', { name: '¿Qué quieres registrar?' }).getByRole('link', { name: new RegExp(what) }).click()
}

/** Enlace de sección visible: pestañas en escritorio, barra inferior en móvil. */
export async function goToSection(page: Page, name: 'Inicio' | 'Finca' | 'Finca y ciclos' | 'Inventario' | 'Ventas') {
  await page.getByRole('link', { name, exact: true }).filter({ visible: true }).first().click()
}

/** Fuerza un escenario de la simulación (D9) para las solicitudes siguientes. */
export async function forceScenario(page: Page, scenario: string | null) {
  await page.evaluate((value) => {
    if (value) localStorage.setItem('everfield.escenario', value)
    else localStorage.removeItem('everfield.escenario')
  }, scenario)
}
