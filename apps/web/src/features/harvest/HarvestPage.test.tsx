import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http } from 'msw'
import { describe, expect, it } from 'vitest'
import { renderApp } from '../../test/renderApp.tsx'
import { setupMockApi, signIn } from '../../test/mockApi.ts'

const server = setupMockApi('all')

async function openForm() {
  await signIn('productor.demo')
  const view = renderApp('/o/org-1/registrar/cosecha')
  await screen.findByRole('form', { name: 'Nueva cosecha' })
  await waitFor(() => expect(screen.getByLabelText(/Unidad del ciclo/)).toHaveValue('cu-parcela-norte-2026'))
  return view
}

function countPosts() {
  const counter = { posts: 0 }
  server.events.on('request:start', ({ request }) => {
    if (request.method === 'POST' && request.url.endsWith('/harvests')) counter.posts += 1
  })
  return counter
}

describe('Nueva cosecha', () => {
  it('preselecciona ciclo, unidad, fecha de hoy y la unidad del cultivo', async () => {
    await openForm()
    expect(screen.getByLabelText(/^Ciclo/)).toHaveValue('cycle-platano-2026')
    expect(screen.getByLabelText(/Fecha de cosecha/)).not.toHaveValue('')
    expect(screen.getByLabelText(/Cantidad producida \(quintales\)/)).toBeInTheDocument()
  })

  it('con la suma descuadrada muestra la diferencia y no envía nada', async () => {
    const user = userEvent.setup()
    const counter = countPosts()
    await openForm()
    await user.type(screen.getByLabelText(/Cantidad producida/), '10')
    await user.type(screen.getByLabelText(/^Comercializable/), '8')
    expect(screen.getByText('Faltan 2 qq por repartir.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Confirmar cosecha' }))
    expect(await screen.findByText(/El reparto debe sumar lo producido/)).toBeInTheDocument()
    expect(counter.posts).toBe(0)
  })

  it('la merma sin motivo marca el campo', async () => {
    const user = userEvent.setup()
    const counter = countPosts()
    await openForm()
    await user.type(screen.getByLabelText(/Cantidad producida/), '10')
    await user.type(screen.getByLabelText(/^Comercializable/), '9')
    const waste = screen.getByLabelText(/^Merma/)
    await user.clear(waste)
    await user.type(waste, '1')
    await user.click(screen.getByRole('button', { name: 'Confirmar cosecha' }))
    const reason = await screen.findByLabelText(/Motivo de la merma/)
    await waitFor(() => expect(reason).toHaveAttribute('aria-invalid', 'true'))
    expect(reason).toHaveAccessibleDescription('Indica el motivo de la merma.')
    expect(counter.posts).toBe(0)
  })

  it('una cosecha válida muestra "Entró al inventario" con enlace a la entrada por cosecha, que es el primer movimiento', async () => {
    const user = userEvent.setup()
    const { router } = await openForm()
    await user.type(screen.getByLabelText(/Cantidad producida/), '10')
    await user.type(screen.getByLabelText(/^Comercializable/), '8.5')
    const waste = screen.getByLabelText(/^Merma/)
    await user.clear(waste)
    await user.type(waste, '1.5')
    await user.type(await screen.findByLabelText(/Motivo de la merma/), 'Golpes en el transporte')
    await user.click(screen.getByRole('button', { name: 'Confirmar cosecha' }))

    expect(await screen.findByRole('heading', { name: 'Entró al inventario' })).toBeInTheDocument()
    expect(screen.getByText('8.5 qq comercializables entraron al inventario.')).toBeInTheDocument()
    expect(Object.keys(sessionStorage).some((key) => key.endsWith('.cosecha'))).toBe(false)

    await user.click(screen.getByRole('link', { name: 'Ver la entrada por cosecha' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/o/org-1/inventario/item-platano'))
    const movements = await screen.findByRole('list', { name: 'Movimientos' })
    const first = within(movements).getAllByRole('listitem')[0]!
    expect(first).toHaveTextContent('Entrada por cosecha')
    expect(first).toHaveTextContent('+8.5 qq')
    expect(within(first).getByRole('link', { name: /Cosecha del/ })).toHaveAttribute('href', '/o/org-1/ciclos/cycle-platano-2026')
  })

  it('el borrador de la pestaña se restaura al volver', async () => {
    const user = userEvent.setup()
    const first = await openForm()
    await user.type(screen.getByLabelText(/Cantidad producida/), '7')
    first.unmount()
    renderApp('/o/org-1/registrar/cosecha')
    expect(await screen.findByLabelText(/Cantidad producida/)).toHaveValue('7')
  })

  it('sin conexión conserva lo escrito y ofrece reintentar', async () => {
    const user = userEvent.setup()
    server.use(http.post('/api/v1/organizations/:organizationId/harvests', () => Response.error()))
    await openForm()
    await user.type(screen.getByLabelText(/Cantidad producida/), '5')
    await user.type(screen.getByLabelText(/^Comercializable/), '5')
    await user.click(screen.getByRole('button', { name: 'Confirmar cosecha' }))
    expect(await screen.findByText('Sin conexión')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument()
    expect(screen.getByLabelText(/Cantidad producida/)).toHaveValue('5')
  })
})
