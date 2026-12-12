import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { screen, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { renderApp } from '../../test/renderApp.tsx'
import { setupMockApi, signIn } from '../../test/mockApi.ts'
import { toCycleView, toFarmView, toProductionUnitView } from './api.ts'

const server = setupMockApi('all')

describe('adaptadores de estructura', () => {
  it('una finca sin área queda en null, nunca en 0', () => {
    const view = toFarmView({
      id: 'f', name: 'Sin área', locality: 'Moca', responsibleUserId: 'user-1', area: null, location: null, active: true,
      productionUnitCount: 0, activeCycleCount: 0,
    })
    expect(view.area).toBeNull()
  })

  it('la unidad lógica de tipo vivero se rotula "Lógica · Vivero"', () => {
    const view = toProductionUnitView({
      id: 'u', farmId: 'f', parentUnitId: null, code: 'vivero', name: 'Vivero', unitClass: 'logica', unitType: 'vivero', area: null,
      active: true, activeCycleCount: 0,
    })
    expect(`${view.unitClassLabel} · ${view.unitTypeLabel}`).toBe('Lógica · Vivero')
  })

  it('el ciclo conserva el policultivo, la fracción y la etiqueta del estado', () => {
    const view = toCycleView({
      id: 'c', code: 'mixto', name: 'Mixto', status: 'en_cosecha', statusReason: null, plannedStartDate: '2026-01-01', plannedEndDate: null,
      notes: null, version: 1,
      units: [
        {
          cycleUnitId: 'cu', productionUnitId: 'pu', productionUnitName: 'Parcela', unitClass: 'fisica', farmId: 'f', farmName: 'Finca',
          crops: [
            { cycleUnitCropId: 'a', cropId: 'c1', cropName: 'Plátano', varietyId: null, varietyName: null, allocatedArea: null, allocatedFraction: '0.6000', establishmentDate: null, expectedHarvestDate: null },
            { cycleUnitCropId: 'b', cropId: 'c2', cropName: 'Yuca', varietyId: null, varietyName: null, allocatedArea: { value: '4.0000', unit: 'tarea_do' }, allocatedFraction: null, establishmentDate: null, expectedHarvestDate: null },
          ],
        },
      ],
      totals: { harvested: null, costs: null, income: null, harvestCount: 0, activityCount: 0 },
    })
    expect(view.statusLabel).toBe('Cosecha')
    expect(view.cropNames).toEqual(['Plátano', 'Yuca'])
    expect(view.units[0]?.crops.map((crop) => crop.allocatedFraction)).toEqual([0.6, null])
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
    expect(screen.getByRole('list', { name: 'Cultivos de Parcela Norte' })).toHaveTextContent('Plátano (Barahonero) · 25 tareas')
    expect(screen.getByText('12 qq')).toBeInTheDocument()
    expect(screen.getByText('RD$ 3,700.00')).toBeInTheDocument()
    expect(await screen.findByText('Fertilización')).toBeInTheDocument()
  })

  it('el policultivo se muestra en la misma unidad, sin conflicto', async () => {
    await signIn('productor.demo')
    server.use(
      http.get('/api/v1/organizations/:organizationId/cycles/:cycleId', () =>
        HttpResponse.json({
          id: 'cycle-mixto', code: 'mixto', name: 'Mixto 2026', status: 'activo', statusReason: null, plannedStartDate: null, plannedEndDate: null,
          notes: null, version: 1,
          units: [
            {
              cycleUnitId: 'cu', productionUnitId: 'pu', productionUnitName: 'Parcela Sur', unitClass: 'fisica', farmId: 'f', farmName: 'Los Pinos',
              crops: [
                { cycleUnitCropId: 'a', cropId: 'c1', cropName: 'Plátano', varietyId: null, varietyName: null, allocatedArea: null, allocatedFraction: '0.5000', establishmentDate: null, expectedHarvestDate: null },
                { cycleUnitCropId: 'b', cropId: 'c2', cropName: 'Aguacate', varietyId: null, varietyName: null, allocatedArea: null, allocatedFraction: '0.5000', establishmentDate: null, expectedHarvestDate: null },
              ],
            },
          ],
          totals: { harvested: null, costs: null, income: null, harvestCount: 0, activityCount: 0 },
        }),
      ),
    )
    renderApp('/o/org-1/ciclos/cycle-mixto')
    const crops = await screen.findByRole('list', { name: 'Cultivos de Parcela Sur' })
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
