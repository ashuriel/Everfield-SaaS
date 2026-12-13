import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { screen, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { renderApp } from '../../test/renderApp.tsx'
import { setupMockApi, signIn } from '../../test/mockApi.ts'
import { toCycleView, toFarmView, toProductionUnitView, type Catalog } from './api.ts'

const server = setupMockApi('all')

const catalog: Catalog = {
  measurements: [
    { id: 'um-tarea', code: 'tarea_do', name: 'Tarea dominicana', dimension: 'area' },
    { id: 'um-qq', code: 'quintal_do', name: 'Quintal dominicano', dimension: 'masa' },
  ],
  farms: [{ id: 'f', version: 1, data: { name: 'Sin área', locality: 'Moca', responsibleUserId: 'user-1', area: null } }],
  units: [{ id: 'pu', farmId: 'f', version: 1, data: { code: 'vivero', name: 'Vivero', unitClass: 'logica', type: 'vivero' } }],
  crops: [
    { id: 'c1', version: 1, data: { code: 'platano', name: 'Plátano', productionUnitId: 'um-qq' } },
    { id: 'c2', version: 1, data: { code: 'yuca', name: 'Yuca', productionUnitId: 'um-qq' } },
  ],
}

describe('adaptadores de estructura (agriculture.v1.json)', () => {
  it('una finca sin área queda en null, nunca en 0', () => {
    expect(toFarmView(catalog, catalog.farms[0]!, []).area).toBeNull()
  })

  it('la unidad lógica de tipo vivero se rotula "Lógica · Vivero"', () => {
    const view = toProductionUnitView(catalog, catalog.units[0]!, new Map())
    expect(`${view.unitClassLabel} · ${view.unitTypeLabel}`).toBe('Lógica · Vivero')
  })

  it('el ciclo conserva el policultivo, la fracción, el área por id de unidad y el estado', () => {
    const view = toCycleView(
      catalog,
      {
        id: 'c', version: 4, state: 'en_cosecha', allowedTransitions: ['cosechado'],
        data: {
          code: 'mixto', name: 'Mixto', plannedStart: '2026-01-01',
          units: [
            {
              unitId: 'pu',
              crops: [
                { cropId: 'c1', fraction: '0.6', establishmentDate: '2026-01-01', method: 'trasplante' },
                { cropId: 'c2', area: { value: '4', unitId: 'um-tarea' }, establishmentDate: '2026-01-01', method: 'siembra_directa' },
              ],
            },
          ],
        },
      },
      { events: [], harvestCount: 0, activityCount: 0, totals: [{ code: 'produced', value: null, unit: '', formula: '', sourceIds: [], missing: 'sin_cosecha_confirmada' }] },
    )
    expect(view.statusLabel).toBe('Cosecha')
    expect(view.cropNames).toEqual(['Plátano', 'Yuca'])
    expect(view.units[0]?.crops.map((crop) => crop.allocatedFraction)).toEqual([0.6, null])
    expect(view.units[0]?.crops[1]?.allocatedArea).toEqual({ value: 4, unit: 'tarea_do' })
    expect(view.totals.harvested).toBeNull()
  })
})

describe('pantallas de finca y ciclos', () => {
  it('lista fincas con área y ciclos con estado', async () => {
    await signIn('productor.demo')
    renderApp('/o/org-1/finca')
    const farms = await screen.findByRole('list', { name: 'Fincas' })
    expect(within(farms).getByRole('link', { name: /Los Pinos.*Jarabacoa.*40 tareas/ })).toHaveAttribute('href', '/o/org-1/fincas/farm-los-pinos')
    const cycles = await screen.findByRole('list', { name: 'Ciclos' })
    expect(within(cycles).getByRole('link', { name: /Plátano 2026.*Activo/ })).toBeInTheDocument()
  })

  it('el detalle de finca muestra las unidades con clase, tipo y "Sin área registrada"', async () => {
    await signIn('productor.demo')
    renderApp('/o/org-1/fincas/farm-los-pinos')
    const units = await screen.findByRole('list', { name: 'Unidades productivas' })
    const rows = within(units).getAllByRole('listitem')
    expect(rows[0]).toHaveTextContent(/Parcela Norte.*Física · Parcela.*25 tareas/)
    expect(rows[1]).toHaveTextContent(/Vivero.*Lógica · Vivero.*Sin área registrada/)
  })

  it('el detalle del ciclo muestra estado, unidad con cultivo y totales con unidad', async () => {
    await signIn('productor.demo')
    renderApp('/o/org-1/ciclos/cycle-platano-2026')
    expect(await screen.findByRole('heading', { name: 'Plátano 2026' })).toBeInTheDocument()
    expect(screen.getByText('Activo')).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Cultivos de Parcela Norte' })).toHaveTextContent('Plátano · 25 tareas')
    expect(screen.getAllByText('13 qq').length).toBeGreaterThan(0)
    expect(screen.getByText('RD$ 3,700.00')).toBeInTheDocument()
    expect(await screen.findByText('Fertilización')).toBeInTheDocument()
  })

  it('el policultivo se muestra en la misma unidad, sin conflicto', async () => {
    await signIn('productor.demo')
    server.use(
      http.get('/api/v1/organizations/:organizationId/cycles/:cycleId', () =>
        HttpResponse.json({
          id: 'cycle-mixto', version: 3, state: 'activo', allowedTransitions: [],
          data: {
            code: 'mixto', name: 'Mixto 2026', expectsHarvest: true,
            units: [
              {
                unitId: 'pu-parcela-norte',
                crops: [
                  { cropId: 'crop-platano', fraction: 0.5, establishmentDate: '2026-03-01', method: 'trasplante' },
                  { cropId: 'crop-aguacate', fraction: 0.5, establishmentDate: '2026-03-01', method: 'trasplante' },
                ],
              },
            ],
          },
        }),
      ),
    )
    server.use(http.get('/api/v1/organizations/:organizationId/cycles/:cycleId/events', () => HttpResponse.json([])))
    renderApp('/o/org-1/ciclos/cycle-mixto')
    const crops = await screen.findByRole('list', { name: 'Cultivos de Parcela Norte' })
    expect(within(crops).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Plátano · 50 % de la unidad',
      'Aguacate · 50 % de la unidad',
    ])
    expect(screen.queryByText(/conflicto/i)).toBeNull()
    expect(screen.getAllByText('Datos insuficientes').length).toBeGreaterThan(0)
  })

  it('con el escenario vacío, las listas explican su contenido', async () => {
    await signIn('productor.demo')
    localStorage.setItem('everfield.escenario', 'vacio')
    renderApp('/o/org-1/finca')
    expect(await screen.findByRole('heading', { name: 'Todavía no hay fincas' })).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'Todavía no hay ciclos' })).toBeInTheDocument()
  })
})

describe('aislamiento de las pantallas', () => {
  it('ninguna pantalla de features importa api/generated (solo los adaptadores api.ts)', () => {
    const root = resolve(process.cwd(), 'src/features')
    const offenders: string[] = []
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir)) {
        const path = join(dir, entry)
        if (statSync(path).isDirectory()) walk(path)
        else if (/\.tsx?$/.test(entry) && entry !== 'api.ts' && !/\.test\.tsx?$/.test(entry) && readFileSync(path, 'utf8').includes('api/generated')) {
          offenders.push(path)
        }
      }
    }
    walk(root)
    expect(offenders).toEqual([])
  })
})
