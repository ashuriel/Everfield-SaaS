import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { REAL_API, chooseOrganization, forceScenario, logIn, mockAccount, openRegister } from './support.ts'

// Estos casos dependen de cuentas y escenarios de la simulación.
test.skip(REAL_API, 'Solo en modo simulado.')

async function seriousViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    // Panel de escenarios: herramienta de desarrollo que no existe en producción.
    .exclude('[data-dev-panel]')
    .analyze()
  return results.violations
    .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical' || violation.id === 'color-contrast')
    .map((violation) => `${violation.id} (${violation.impact}): ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`)
}

test('401 en el inicio de sesión: mensaje, usuario conservado y contraseña vacía', async ({ page }) => {
  await logIn(page, { usuario: 'productor.demo', clave: 'incorrecta' })
  await expect(page.getByText('Usuario o contraseña incorrectos')).toBeVisible()
  await expect(page.getByLabel('Usuario')).toHaveValue('productor.demo')
  await expect(page.getByLabel('Contraseña')).toHaveValue('')
  await expect(page.getByLabel('Contraseña')).toBeFocused()
})

test('sin organizaciones: explicación y cerrar sesión, sin "Crear organización"', async ({ page }) => {
  await logIn(page, mockAccount('sin-organizaciones.demo'))
  await expect(page.getByRole('heading', { name: 'Sin organizaciones' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Cerrar sesión' })).toBeVisible()
  await expect(page.getByText(/Crear organización/)).toHaveCount(0)
})

test('404 de organización ajena: "No encontrado o sin acceso" con "Cambiar de organización"', async ({ page }) => {
  await logIn(page, mockAccount('administrador.demo'))
  await expect(page).toHaveURL(/\/o\/org-2$/)
  await page.goto('/o/org-1')
  await expect(page.getByRole('heading', { name: 'No encontrado o sin acceso' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Cambiar de organización' })).toBeVisible()
})

test('412 en la venta: conserva lo escrito y ofrece revisar o descartar', async ({ page }) => {
  await logIn(page, mockAccount('productor.demo'))
  await chooseOrganization(page, 'Administrador')
  await openRegister(page, 'Venta')
  await expect(page.getByText(/^Disponible: /)).toBeVisible()
  await forceScenario(page, '412')
  await page.getByLabel(/^Cantidad/).fill('3')
  await page.getByLabel(/Precio por unidad/).fill('1500')
  await page.getByRole('button', { name: 'Confirmar venta' }).click()
  await expect(page.getByText('Las existencias cambiaron')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Revisar y reenviar' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Descartar mis cambios' })).toBeVisible()
  await expect(page.getByLabel(/^Cantidad/)).toHaveValue('3')
  await expect(page.getByLabel(/Precio por unidad/)).toHaveValue('1500')
})

test('sin conexión: aviso persistente y el formulario de cosecha se conserva', async ({ page, context }) => {
  await logIn(page, mockAccount('productor.demo'))
  await chooseOrganization(page, 'Administrador')
  await openRegister(page, 'Cosecha')
  await expect(page.getByLabel(/Unidad del ciclo/)).not.toHaveValue('')
  await page.getByLabel(/Cantidad producida/).fill('5')
  await page.getByLabel(/^Comercializable/).fill('5')

  // La escritura falla por red (como un fetch sin conexión) y el formulario se conserva.
  // No se usa setOffline para la solicitud: con el service worker de MSW quedaría colgada
  // en lugar de fallar, algo que no ocurre con la API real.
  await forceScenario(page, 'sin-conexion')
  await page.getByRole('button', { name: 'Confirmar cosecha' }).click()
  await expect(page.getByText('Sin conexión', { exact: true }).first()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Reintentar' })).toBeVisible()
  await expect(page.getByLabel(/Cantidad producida/)).toHaveValue('5')
  await expect(page.getByLabel(/^Comercializable/)).toHaveValue('5')

  // El navegador pasa a sin conexión: aviso persistente que desaparece al volver la red.
  await context.setOffline(true)
  await expect(page.getByText(/Sin conexión\. Lo que escribas se conserva/)).toBeVisible()
  await expect(page.getByLabel(/Cantidad producida/)).toHaveValue('5')
  await context.setOffline(false)
  await expect(page.getByText(/Sin conexión\. Lo que escribas se conserva/)).toBeHidden()
})

test.describe('accesibilidad (axe)', () => {
  test('inicio de sesión', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible()
    expect(await seriousViolations(page)).toEqual([])
  })

  test('inicio', async ({ page }) => {
    await logIn(page, mockAccount('productor.demo'))
    await chooseOrganization(page, 'Administrador')
    await expect(page.getByRole('region', { name: 'Ciclo actual' })).toBeVisible()
    expect(await seriousViolations(page)).toEqual([])
  })

  test('miembros', async ({ page }) => {
    await logIn(page, mockAccount('productor.demo'))
    await chooseOrganization(page, 'Administrador')
    await page.getByRole('link', { name: 'Tu cuenta' }).click()
    await page.getByRole('link', { name: 'Miembros' }).click()
    await expect(page.getByRole('list', { name: 'Membresías' })).toBeVisible()
    expect(await seriousViolations(page)).toEqual([])
  })
})
