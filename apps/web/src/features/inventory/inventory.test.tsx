import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { renderApp } from '../../test/renderApp.tsx'
import { setupMockApi, signIn } from '../../test/mockApi.ts'
import { availableFrom, toMovementView } from './api.ts'

setupMockApi('all')

const measurements = [{ id: 'um-qq', code: 'quintal_do' as const, name: 'Quintal dominicano', dimension: 'masa' }]

describe('Inventario', () => {
  it('el adaptador deduce el sentido del delta con signo y enlaza la venta por su detalle', () => {
    const view = toMovementView(
      { measurements },
      {
        id: 'm', balanceId: 'bal-1', type: 'despacho_venta', delta: '-2', unitId: 'um-qq', before: '12', after: '10',
        actorId: 'user-1', at: '2026-12-10T12:00:00Z', reason: 'Venta confirmada', originId: 'detail-1',
      },
      { harvestByLot: new Map(), saleByDetail: new Map([['detail-1', 'sale-1']]), farmIds: new Set() },
    )
    expect(view.movementTypeLabel).toBe('Salida por venta')
    expect(view.direction).toBe('out')
    expect(view.quantity).toEqual({ value: 2, unit: 'quintal_do' })
    expect(view.balanceAfter).toBe(10)
    expect(view.sourceId).toBe('sale-1')
  })

  it('lee el disponible del 409 como Quantity, número o cadena', () => {
    expect(availableFrom({ available: { value: '3.5', unitId: 'um-qq' } })).toBe(3.5)
    expect(availableFrom({ available: 2 })).toBe(2)
    expect(availableFrom({ available: '1.2500' })).toBe(1.25)
    expect(availableFrom({})).toBeNull()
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
