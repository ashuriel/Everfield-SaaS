import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { renderApp } from '../../test/renderApp.tsx'
import { setupMockApi, signIn } from '../../test/mockApi.ts'

const server = setupMockApi('all')

function countSalePosts() {
  const counter = { posts: 0 }
  server.events.on('request:start', ({ request }) => {
    if (request.method === 'POST' && request.url.endsWith('/sales')) counter.posts += 1
  })
  return counter
}

async function openForm() {
  await signIn('productor.demo')
  const view = renderApp('/o/org-1/ventas/nueva')
  await screen.findByRole('form', { name: 'Nueva venta' })
  await screen.findByText('Disponible: 12 qq.')
  return view
}

async function fill(user: ReturnType<typeof userEvent.setup>, quantity: string, price = '1500') {
  await user.type(screen.getByLabelText(/^Cantidad/), quantity)
  await user.type(screen.getByLabelText(/Precio por unidad/), price)
}

describe('Ventas', () => {
  it('sin ventas muestra el estado vacío con "Registrar venta"', async () => {
    await signIn('productor.demo')
    renderApp('/o/org-1/ventas')
    expect(await screen.findByRole('heading', { name: 'Aún no hay ventas' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Registrar venta' })).toHaveAttribute('href', '/o/org-1/ventas/nueva')
  })

  it('muestra disponible, total y la leyenda antes de confirmar', async () => {
    const user = userEvent.setup()
    await openForm()
    await fill(user, '2')
    expect(screen.getByText('RD$ 3,000.00')).toBeInTheDocument()
    expect(screen.getByText(/Comprobante interno, no es factura fiscal/)).toBeInTheDocument()
  })

  it('bloquea una cantidad mayor al disponible sin enviar nada', async () => {
    const user = userEvent.setup()
    const counter = countSalePosts()
    await openForm()
    await fill(user, '13')
    await user.click(screen.getByRole('button', { name: 'Confirmar venta' }))
    expect(await screen.findByText('Solo hay 12 qq disponibles.')).toBeInTheDocument()
    expect(counter.posts).toBe(0)
  })

  it('el doble clic registra una sola venta, que aparece en la lista con la leyenda', async () => {
    const user = userEvent.setup()
    const { router } = await openForm()
    await fill(user, '8')
    await user.dblClick(screen.getByRole('button', { name: 'Confirmar venta' }))
    expect(await screen.findByRole('heading', { name: 'Venta registrada' })).toBeInTheDocument()
    expect(screen.getByText(/RD\$ 12,000.00/)).toBeInTheDocument()
    expect(screen.getByText(/Comprobante interno, no es factura fiscal/)).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: 'Ver ventas' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/o/org-1/ventas'))
    const list = await screen.findByRole('list', { name: 'Ventas' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(1)
    expect(list).toHaveTextContent(/Plátano barahonero.*8 qq.*Mercado de Jarabacoa.*Comprobante interno, no es factura fiscal.*RD\$ 12,000.00/)

    await router.navigate('/o/org-1/inventario/item-platano')
    const movements = await screen.findByRole('list', { name: 'Movimientos' })
    expect(within(movements).getAllByRole('listitem')[0]).toHaveTextContent(/Salida por venta.*−8 qq.*Saldo 4 qq/)
  })

  it('el 412 conserva lo escrito y ofrece "Revisar y reenviar" y "Descartar mis cambios"', async () => {
    const user = userEvent.setup()
    server.use(
      http.post('/api/v1/organizations/:organizationId/sales', () =>
        HttpResponse.json(
          { status: 412, traceId: 't', available: '10.0000', unit: 'quintal_do' },
          { status: 412, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      ),
    )
    await openForm()
    await fill(user, '3')
    await user.click(screen.getByRole('button', { name: 'Confirmar venta' }))
    expect(await screen.findByText('Las existencias cambiaron')).toBeInTheDocument()
    expect(screen.getByText(/Ahora hay 10 qq/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Revisar y reenviar' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Descartar mis cambios' })).toBeInTheDocument()
    expect(screen.getByLabelText(/^Cantidad/)).toHaveValue('3')

    await user.click(screen.getByRole('button', { name: 'Descartar mis cambios' }))
    expect(screen.getByLabelText(/^Cantidad/)).toHaveValue('')
  })

  it('crea el borrador sin If-Match y lo confirma con If-Match de la versión del borrador', async () => {
    const user = userEvent.setup()
    let draftIfMatch: string | null = 'sin-solicitud'
    let ifMatch: string | null = null
    server.events.on('request:start', ({ request }) => {
      if (request.method !== 'POST') return
      if (request.url.endsWith('/sales')) draftIfMatch = request.headers.get('If-Match')
      if (request.url.endsWith('/confirm')) ifMatch = request.headers.get('If-Match')
    })
    await openForm()
    await fill(user, '1')
    await user.click(screen.getByRole('button', { name: 'Confirmar venta' }))
    await screen.findByRole('heading', { name: 'Venta registrada' })
    expect(draftIfMatch).toBeNull()
    expect(ifMatch).toBe('"1"')
  })
})
