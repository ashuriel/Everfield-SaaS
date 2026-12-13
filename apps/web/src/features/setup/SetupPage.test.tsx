import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { http, HttpResponse } from 'msw'
import { EMPTY_DATA_KEY } from '../../mocks/agriDb.ts'
import { renderApp } from '../../test/renderApp.tsx'
import { setupMockApi, signIn } from '../../test/mockApi.ts'

const server = setupMockApi('all')

const card = (title: string) => screen.getByRole('region', { name: title })

describe('Configuración inicial (GET /setup)', () => {
  it('permite crear un cultivo cuando las rutas de inventario, ciclos y compradores no están habilitadas', async () => {
    const user = userEvent.setup()
    let productWrites = 0
    server.use(
      ...['cycles', 'inventory/items', 'buyers'].map((path) =>
        http.get(`*/api/v1/organizations/org-1/${path}`, () => new HttpResponse(null, { status: 404 }))),
      http.post('*/api/v1/organizations/org-1/inventory/items', () => {
        productWrites++
        return new HttpResponse(null, { status: 404 })
      }),
    )
    localStorage.setItem(EMPTY_DATA_KEY, 'vacio')
    await signIn('productor.demo')
    renderApp('/o/org-1/configurar')
    expect(await screen.findByText(/Por ahora no están disponibles/)).toBeInTheDocument()
    await user.type(screen.getByLabelText(/Nombre del cultivo/), 'Yuca')
    await user.click(screen.getByRole('button', { name: 'Crear cultivo' }))
    await waitFor(() => expect(within(card('Cultivo')).getByText('Listo')).toBeInTheDocument())
    expect(productWrites).toBe(0)
  })
  it('una organización vacía muestra lo que falta y crea finca, unidad, cultivo, ciclo y comprador', async () => {
    const user = userEvent.setup()
    localStorage.setItem(EMPTY_DATA_KEY, 'vacio')
    await signIn('productor.demo')
    renderApp('/o/org-1/configurar')

    await screen.findByRole('heading', { name: 'Configuración inicial' })
    expect(within(card('Finca')).getByText('Pendiente')).toBeInTheDocument()
    expect(within(card('Unidad productiva')).getByText('Primero crea la finca.')).toBeInTheDocument()

    await user.type(screen.getByLabelText(/Nombre de la finca/), 'La Esperanza')
    await user.type(screen.getByLabelText(/Localidad/), 'Moca')
    await user.click(screen.getByRole('button', { name: 'Crear finca' }))
    await waitFor(() => expect(within(card('Finca')).getByText('Listo')).toBeInTheDocument())

    await user.type(await screen.findByLabelText(/Nombre de la unidad/), 'Parcela 1')
    await user.click(screen.getByRole('button', { name: 'Crear unidad productiva' }))
    await waitFor(() => expect(within(card('Unidad productiva')).getByText('Listo')).toBeInTheDocument())

    await user.type(await screen.findByLabelText(/Nombre del cultivo/), 'Yuca')
    await user.click(screen.getByRole('button', { name: 'Crear cultivo' }))
    await waitFor(() => expect(within(card('Cultivo')).getByText('Listo')).toBeInTheDocument())

    await user.type(await screen.findByLabelText(/Nombre del ciclo/), 'Yuca 2026')
    // Las fechas vienen con hoy: establecimiento hoy y cosecha estimada posterior.
    await user.clear(screen.getByLabelText(/Fecha estimada de cosecha/))
    await user.type(screen.getByLabelText(/Fecha estimada de cosecha/), '2027-03-01')
    await user.click(screen.getByRole('button', { name: 'Crear y activar ciclo' }))
    await waitFor(() => expect(within(card('Ciclo activo')).getByText('Listo')).toBeInTheDocument())

    await user.type(await screen.findByLabelText(/Nombre del comprador/), 'Colmado Don Pepe')
    await user.click(screen.getByRole('button', { name: 'Crear comprador' }))
    expect(await screen.findByText('Todo listo. Ya puedes registrar labores, cosechas y ventas.')).toBeInTheDocument()
    // El producto de inventario se crea junto con el cultivo: no queda pendiente.
    expect(screen.queryByRole('region', { name: 'Producto de inventario' })).toBeNull()
  })

  it('un cultivo sin producto de inventario se completa con "Crear productos"', async () => {
    const user = userEvent.setup()
    await signIn('productor.demo')
    renderApp('/o/org-1/configurar')
    const product = await screen.findByRole('region', { name: 'Producto de inventario' })
    expect(within(product).getByText(/Falta el producto de: Aguacate/)).toBeInTheDocument()
    await user.click(within(product).getByRole('button', { name: 'Crear productos' }))
    expect(await screen.findByText('Todo listo. Ya puedes registrar labores, cosechas y ventas.')).toBeInTheDocument()
    expect(screen.queryByRole('form')).toBeNull()
  })
})
