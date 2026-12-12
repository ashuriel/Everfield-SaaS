import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { renderApp } from '../../test/renderApp.tsx'
import { setupMockApi, signIn } from '../../test/mockApi.ts'

setupMockApi('all')

describe('Inicio', () => {
  it('muestra el ciclo activo y las cifras del panel con fórmula', async () => {
    await signIn('productor.demo')
    renderApp('/o/org-1')
    const band = await screen.findByRole('region', { name: 'Ciclo actual' })
    expect(within(band).getByText('Plátano 2026')).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Ciclos activos' })).toHaveTextContent('Plátano 2026')
    expect(screen.getByText('13 qq')).toBeInTheDocument()
    expect(screen.getByText('RD$ 3,700.00')).toBeInTheDocument()
    expect(screen.getByText('RD$ 284.62')).toBeInTheDocument()
    expect(screen.getByText('3700 ÷ 13')).toBeInTheDocument()
  })

  it('sin ventas, los ingresos muestran "Datos insuficientes" y no 0', async () => {
    await signIn('productor.demo')
    renderApp('/o/org-1')
    await screen.findByRole('region', { name: 'Ciclo actual' })
    expect(screen.getByText('Aún no hay ventas confirmadas.')).toBeInTheDocument()
    expect(screen.queryByText('RD$ 0.00')).toBeNull()
  })

  it('sin cosecha, el costo por unidad muestra "Datos insuficientes" y "Falta registrar una cosecha"', async () => {
    await signIn('productor.demo')
    renderApp('/o/org-2')
    const band = await screen.findByRole('region', { name: 'Ciclo actual' })
    expect(within(band).getByText('Papa invierno 2026')).toBeInTheDocument()
    expect(screen.getAllByText('Datos insuficientes').length).toBeGreaterThan(0)
    expect(screen.getByText(/Falta registrar una cosecha/)).toBeInTheDocument()
  })

  it('el error del panel ofrece reintentar con el traceId plegado', async () => {
    await signIn('productor.demo')
    localStorage.setItem('everfield.escenario', '500')
    renderApp('/o/org-1')
    // El 5xx se reintenta una vez (D5) antes de mostrar el error.
    expect(await screen.findByRole('button', { name: 'Reintentar' }, { timeout: 4000 })).toBeInTheDocument()
    expect(screen.getByText('Detalle técnico')).toBeInTheDocument()
  })

  it('el escenario vacío explica que no hay ciclo en curso', async () => {
    await signIn('productor.demo')
    localStorage.setItem('everfield.escenario', 'vacio')
    renderApp('/o/org-1')
    expect(await screen.findByRole('heading', { name: 'Todavía no hay un ciclo en curso' })).toBeInTheDocument()
  })
})
