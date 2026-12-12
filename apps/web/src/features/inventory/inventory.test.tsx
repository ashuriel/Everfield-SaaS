import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { renderApp } from '../../test/renderApp.tsx'
import { setupMockApi, signIn } from '../../test/mockApi.ts'
import { toMovementView } from './api.ts'

setupMockApi('all')

describe('Inventario', () => {
  it('el adaptador rotula el tipo de movimiento y su sentido', () => {
    const view = toMovementView({
      id: 'm', itemId: 'i', movementType: 'despacho_venta', quantity: '2.0000', unit: 'quintal_do', balanceAfter: '10.0000',
      sourceType: 'detalle_venta', sourceId: 's', occurredAt: '2026-12-10T12:00:00Z', actorUserId: 'user-1', actorName: null, reason: null,
    })
    expect(view.movementTypeLabel).toBe('Salida por venta')
    expect(view.direction).toBe('out')
    expect(view.balanceAfter).toBe(10)
  })

  it('lista productos e insumos con su disponible', async () => {
    await signIn('productor.demo')
    renderApp('/o/org-1/inventario')
    const products = await screen.findByRole('list', { name: 'Productos' })
    expect(within(products).getByRole('link', { name: /Plátano barahonero.*12 qq/ })).toHaveAttribute('href', '/o/org-1/inventario/item-platano')
    expect(screen.getByRole('list', { name: 'Insumos' })).toHaveTextContent(/18 sacos/)
  })

  it('vacío explica que las existencias llegan con la cosecha', async () => {
    await signIn('productor.demo')
    localStorage.setItem('everfield.escenario', 'vacio')
    renderApp('/o/org-1/inventario')
    expect(await screen.findByRole('heading', { name: 'El inventario está vacío' })).toBeInTheDocument()
    expect(screen.getByText(/al registrar una cosecha/)).toBeInTheDocument()
  })

  it('el detalle muestra los movimientos con ancla mov-<id>, saldo y origen', async () => {
    await signIn('productor.demo')
    renderApp('/o/org-1/inventario/item-platano')
    const movements = await screen.findByRole('list', { name: 'Movimientos' })
    const first = within(movements).getAllByRole('listitem')[0]!
    expect(first.id).toMatch(/^mov-/)
    expect(first).toHaveTextContent(/Entrada por cosecha.*\+12 qq.*Saldo 12 qq/)
  })
})
