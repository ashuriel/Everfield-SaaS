import { screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { DashboardView } from '../../domain/models.ts'
import { renderApp } from '../../test/renderApp.tsx'
import { setupMockApi, signIn } from '../../test/mockApi.ts'
import { cycleSummary, greeting, groupByDay, moneyPhrase } from './summary.ts'

setupMockApi('all')
afterEach(() => {
  globalThis.__VIEWPORT_WIDTH__ = undefined
})

const slice = (category: string, label: string, value: number) => ({ category, label, value })

describe('textos del Inicio', () => {
  it('saluda según la hora de República Dominicana', () => {
    expect(greeting(new Date('2026-12-12T13:00:00Z'))).toBe('Buenos días') // 9:00 en Santo Domingo
    expect(greeting(new Date('2026-12-12T19:00:00Z'))).toBe('Buenas tardes') // 15:00
    expect(greeting(new Date('2026-12-13T02:00:00Z'))).toBe('Buenas noches') // 22:00
  })

  it('describe en qué se va el dinero según el peso de la categoría principal', () => {
    expect(moneyPhrase([])).toBe('Aún no hay costos registrados.')
    expect(moneyPhrase([slice('insumo', 'Insumos', 2000), slice('mano_obra', 'Mano de obra', 1200), slice('maquinaria', 'Maquinaria', 500)])).toBe(
      'Casi la mitad se va en insumos.',
    )
    expect(moneyPhrase([slice('mano_obra', 'Mano de obra', 900), slice('insumo', 'Insumos', 100)])).toBe('Casi todo se va en mano de obra.')
  })

  it('el resumen no inventa cifras: dice lo que falta', () => {
    const view = {
      activeCycle: { id: 'c', name: 'Yuca 2026', statusLabel: 'Activo', plannedStartDate: null },
      indicators: {},
    } as unknown as DashboardView
    expect(cycleSummary(view)).toBe('Yuca 2026 lleva todavía sin cosecha registrada y sin costos registrados; aún no hay ventas.')
  })

  it('agrupa la bitácora por día con Hoy y Ayer', () => {
    const days = groupByDay(
      [
        { id: 'a', day: '2026-12-12', kind: 'labor', kindLabel: 'Labor', text: 'Riego' },
        { id: 'b', day: '2026-12-11', kind: 'venta', kindLabel: 'Venta', text: 'Venta' },
        { id: 'c', day: '2026-12-12', kind: 'cosecha', kindLabel: 'Cosecha', text: 'Cosecha' },
      ],
      8,
      '2026-12-12',
    )
    expect(days.map((day) => [day.label, day.entries.length])).toEqual([
      ['Hoy', 2],
      ['Ayer', 1],
    ])
  })
})

describe('Inicio en escritorio (1440 px)', () => {
  it('muestra la banda con saludo, la cuenta del ciclo, el dinero, los ciclos, los pendientes y la bitácora', async () => {
    globalThis.__VIEWPORT_WIDTH__ = 1440
    await signIn('productor.demo')
    renderApp('/o/org-1')
    const band = await screen.findByRole('region', { name: 'Ciclo actual' })
    expect(within(band).getByText(/Así va Los Pinos/)).toBeInTheDocument()
    expect(within(band).getByText(/Plátano 2026 lleva 13 qq cosechados/)).toBeInTheDocument()
    expect(within(band).getByRole('link', { name: /Exportar resumen/ })).toHaveAttribute(
      'href',
      '/api/v1/organizations/org-1/reports/cycles/export?format=xlsx',
    )
    const account = screen.getByRole('region', { name: 'La cuenta del ciclo' })
    expect(account).toHaveTextContent('RD$ 3,700.00')
    expect(within(account).getAllByText('Datos insuficientes').length).toBeGreaterThan(0)
    expect(screen.getByText('Casi la mitad se va en insumos.')).toBeInTheDocument()
    expect(within(screen.getByRole('list', { name: 'Costos por categoría' })).getAllByRole('listitem')).toHaveLength(3)
    expect(within(screen.getByRole('table')).getByRole('rowheader', { name: 'Plátano 2026' })).toBeInTheDocument()
    const pending = screen.getByRole('list', { name: 'Pendientes' })
    expect(pending).toHaveTextContent('Quedan 12 qq de producto sin vender.')
    expect(pending).toHaveTextContent('Aguacate no tiene producto de inventario')
    expect(await screen.findByRole('region', { name: 'Bitácora de la finca' })).toHaveTextContent(/Cosecha/)
  })
})
