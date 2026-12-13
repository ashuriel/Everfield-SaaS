import { expect, test } from '@playwright/test'
import { REAL_API, chooseOrganization, goToSection, logIn, mainAccount, openRegister } from './support.ts'

/*
 * Recorrido de la demostración. Tras iniciar sesión solo se navega dentro de la
 * aplicación: los datos simulados viven en la página y una recarga los reinicia.
 * Con E2E_API=real, las cifras dependen de lo que tenga la organización (después de
 * la configuración inicial), así que solo se comprueban las que no dependen de ella.
 */
const real = REAL_API
test('recorrido: login → organización → inicio → cosecha con merma → inventario → venta', async ({ page }) => {
  await logIn(page, mainAccount())
  await expect(page).toHaveURL(/\/organizaciones/)
  await chooseOrganization(page, 'Administrador')

  // Inicio: ciclo activo y disponible antes de cosechar.
  const band = page.getByRole('region', { name: 'Ciclo actual' })
  await expect(band).toBeVisible()
  if (!real) {
    await expect(band).toContainText('Plátano 2026')
    await expect(band).toContainText('12 qq')
  }

  // Cosecha con merma.
  await openRegister(page, 'Cosecha')
  await expect(page.getByRole('heading', { name: 'Nueva cosecha' })).toBeVisible()
  await expect(page.getByLabel(/Unidad del ciclo/)).not.toHaveValue('')
  await page.getByLabel(/Cantidad producida/).fill('10')
  await page.getByLabel(/^Comercializable/).fill('8.5')
  await page.getByLabel(/^Merma/).fill('1.5')
  await expect(page.getByText('El reparto cuadra con lo producido.')).toBeVisible()
  await page.getByLabel(/Motivo de la merma/).fill('Golpes en el transporte')
  await page.getByRole('button', { name: 'Confirmar cosecha' }).click()
  await expect(page.getByRole('heading', { name: 'Entró al inventario' })).toBeVisible()
  await expect(page.getByText('8.5 qq comercializables entraron al inventario.')).toBeVisible()

  // Inventario: la entrada por cosecha es el primer movimiento.
  await page.getByRole('link', { name: 'Ver la entrada por cosecha' }).click()
  await expect(page).toHaveURL(/\/inventario\/[^/#]+#mov-/)
  const firstIn = page.getByRole('list', { name: 'Movimientos' }).getByRole('listitem').first()
  await expect(firstIn).toContainText('Entrada por cosecha')
  await expect(firstIn).toContainText('+8.5 qq')
  // El saldo del movimiento es el del lote: cada cosecha entra en su propio lote.
  await expect(firstIn).toContainText('Saldo 8.5 qq')
  await expect(firstIn).toBeFocused()

  // Venta: disponible y total antes de confirmar.
  await openRegister(page, 'Venta')
  if (!real) await expect(page.getByText('Disponible: 20.5 qq.')).toBeVisible()
  await page.getByLabel(/^Cantidad/).fill('8')
  await page.getByLabel(/Precio por unidad/).fill('1500')
  await expect(page.getByText('RD$ 12,000.00')).toBeVisible()
  await expect(page.getByText('Comprobante interno, no es factura fiscal')).toBeVisible()
  await page.getByRole('button', { name: 'Confirmar venta' }).click()
  await expect(page.getByRole('heading', { name: 'Venta registrada' })).toBeVisible()

  // Lista de ventas.
  await page.getByRole('link', { name: 'Ver ventas' }).click()
  const sales = page.getByRole('list', { name: 'Ventas' })
  if (!real) await expect(sales.getByRole('listitem')).toHaveCount(1)
  await expect(sales).toContainText('8 qq')
  await expect(sales).toContainText('RD$ 12,000.00')
  await expect(sales).toContainText('Comprobante interno, no es factura fiscal')

  // Inventario descontado.
  if (real) return
  await goToSection(page, 'Inventario')
  const product = page.getByRole('list', { name: 'Productos' }).getByRole('link', { name: /Plátano barahonero/ })
  await expect(product).toContainText('12.5 qq')
  await product.click()
  const firstOut = page.getByRole('list', { name: 'Movimientos' }).getByRole('listitem').first()
  await expect(firstOut).toContainText('Salida por venta')
  await expect(firstOut).toContainText('−8 qq')
  // La venta descuenta del lote con más existencias (12 qq de la cosecha anterior).
  await expect(firstOut).toContainText('Saldo 4 qq')
})
