import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { http, HttpResponse } from 'msw'
import { renderApp } from '../../test/renderApp.tsx'
import { setupMockApi, signIn } from '../../test/mockApi.ts'

const server = setupMockApi('all')

async function openForm() {
  await signIn('productor.demo')
  renderApp('/o/org-1/registrar/labor')
  await screen.findByRole('form', { name: 'Nueva labor' })
  await waitFor(() => expect(screen.getByLabelText(/Unidad del ciclo/)).toHaveValue('pu-parcela-norte'))
}

describe('Nueva labor', () => {
  it('confirma una labor sin insumos cuando el panel, cosechas e inventario no están disponibles', async () => {
    server.use(...['dashboard', 'harvests', 'inventory/items', 'inventory/balances', 'farms/:farmId/activity-inputs']
      .map((path) => http.get(`*/api/v1/organizations/org-1/${path}`, () => new HttpResponse(null, { status: 404 }))))
    const user = userEvent.setup()
    await openForm()
    await user.selectOptions(screen.getByLabelText(/Tipo de labor/), 'riego')
    await user.click(screen.getByRole('button', { name: 'Guardar labor' }))
    expect(await screen.findByRole('heading', { name: 'Labor registrada' })).toBeInTheDocument()
  })
  it('labor rápida: solo con el tipo se guarda y ofrece "Registrar otra"', async () => {
    const user = userEvent.setup()
    await openForm()
    await user.selectOptions(screen.getByLabelText(/Tipo de labor/), 'riego')
    await user.click(screen.getByRole('button', { name: 'Guardar labor' }))
    expect(await screen.findByRole('heading', { name: 'Labor registrada' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Registrar otra' }))
    expect(await screen.findByRole('form', { name: 'Nueva labor' })).toBeInTheDocument()
    expect(screen.getByLabelText(/Tipo de labor/)).toHaveValue('')
  })

  it('sin tipo no se envía y marca el campo', async () => {
    const user = userEvent.setup()
    await openForm()
    await user.click(screen.getByRole('button', { name: 'Guardar labor' }))
    expect(await screen.findByText('Elige el tipo de labor.')).toBeInTheDocument()
  })

  it('un insumo insuficiente muestra el disponible junto al campo y no registra la labor', async () => {
    const user = userEvent.setup()
    await openForm()
    await user.selectOptions(screen.getByLabelText(/Tipo de labor/), 'fertilizacion')
    await user.click(screen.getByRole('button', { name: 'Añadir insumo' }))
    await user.type(screen.getByLabelText(/Cantidad del insumo 1/), '100')
    await user.click(screen.getByRole('button', { name: 'Guardar labor' }))
    const quantity = screen.getByLabelText(/Cantidad del insumo 1/)
    await waitFor(() => expect(quantity).toHaveAttribute('aria-invalid', 'true'))
    expect(quantity).toHaveAccessibleDescription('Solo hay 18 sacos disponibles.')
    expect(screen.queryByRole('heading', { name: 'Labor registrada' })).toBeNull()
  })
})
