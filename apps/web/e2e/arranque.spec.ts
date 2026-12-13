import { expect, test } from '@playwright/test'

test('arranque: sin sesión, la aplicación pide iniciar sesión', async ({ page }) => {
  await page.goto('/')
  await expect(page).toHaveURL(/\/iniciar-sesion/)
  await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible()
})

test('estructura: barra inferior por debajo de 1024 px y barra superior desde 1024 px', async ({ page }, testInfo) => {
  test.skip(process.env.E2E_API === 'real', 'Usa la cuenta simulada.')
  await page.goto('/')
  await page.getByLabel('Usuario').fill('administrador.demo')
  await page.getByLabel('Contraseña').fill('clave-de-simulacion')
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('region', { name: 'Ciclo actual' })).toBeVisible()

  const bottomNav = page.getByRole('navigation', { name: 'Navegación inferior' })
  const tabs = page.getByRole('navigation', { name: 'Navegación principal' })
  if (testInfo.project.name === 'movil') {
    await expect(bottomNav).toBeVisible()
    await expect(tabs).toBeHidden()
  } else {
    await expect(tabs).toBeVisible()
    await expect(bottomNav).toBeHidden()
  }
})
