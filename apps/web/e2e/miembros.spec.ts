import { expect, test } from '@playwright/test'
import { chooseOrganization, logIn, mainAccount } from './support.ts'

/*
 * Miembros. Con E2E_API=real escribe en la API de integración: añade user-2 y lo deja
 * desactivado, así que solo se puede repetir tras reiniciar la API (datos en memoria).
 */
test('miembros: añadir, cambiar el rol y desactivar en la organización admin; sin acceso en la member', async ({ page }) => {
  await logIn(page, mainAccount())
  await chooseOrganization(page, 'Administrador')

  await page.getByRole('link', { name: 'Tu cuenta' }).click()
  await page.getByRole('link', { name: 'Miembros' }).click()
  const list = page.getByRole('list', { name: 'Membresías' })
  await expect(list).toBeVisible()

  // Añadir user-2 como Miembro.
  await page.getByRole('button', { name: 'Añadir miembro' }).click()
  await expect(page.getByText(/No se envían invitaciones por correo/)).toBeVisible()
  await page.getByLabel(/Identificador de usuario/).fill('user-2')
  await page.getByLabel(/^Rol/).selectOption({ label: 'Miembro' })
  await page.getByRole('button', { name: 'Añadir miembro' }).click()
  await expect(page.getByText('user-2 se añadió como Miembro.')).toBeVisible()
  const row = list.getByRole('listitem').filter({ hasText: 'user-2' })
  await expect(row).toContainText('Miembro')
  await expect(row).toContainText('Activa')

  // Cambiar el rol.
  await page.getByRole('button', { name: 'Cambiar rol de user-2' }).click()
  const roleDialog = page.getByRole('dialog', { name: 'Cambiar rol' })
  await expect(roleDialog).toContainText('user-2 pasará de Miembro a Administrador.')
  await roleDialog.getByRole('button', { name: 'Cambiar rol' }).click()
  await expect(page.getByText('user-2 ahora es Administrador.')).toBeVisible()
  await expect(row).toContainText('Administrador')

  // Desactivar.
  await page.getByRole('button', { name: 'Desactivar a user-2' }).click()
  const deactivate = page.getByRole('dialog', { name: /Desactivar/ })
  await deactivate.getByRole('button', { name: 'Desactivar' }).click()
  await expect(row).toContainText('Desactivada')
  await expect(row.getByRole('button', { name: /Cambiar rol/ })).toHaveCount(0)

  // Organización member: sin "Miembros" en Cuenta y 403 por enlace directo.
  await page.getByRole('link', { name: 'Tu cuenta' }).click()
  await page.getByRole('link', { name: 'Cambiar de organización', exact: true }).click()
  const memberOrg = await chooseOrganization(page, 'Miembro')
  await page.getByRole('link', { name: 'Tu cuenta' }).click()
  await expect(page.getByText('Tu rol: Miembro')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Miembros' })).toHaveCount(0)

  await page.goto(`/o/${memberOrg}/miembros`)
  await expect(page.getByRole('heading', { name: 'Sin permiso para esta acción' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Reintentar' })).toHaveCount(0)
})
