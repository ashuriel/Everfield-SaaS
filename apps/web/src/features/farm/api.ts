/**
 * Adaptador de estructura agrícola sobre docs/openapi/agriculture.v1.json:
 * unidades de medida, fincas, unidades productivas, cultivos y ciclos.
 *
 * La API identifica las unidades de medida por UUID (propias de cada organización) y
 * devuelve los catálogos como recursos `{ id, version, data }`. El catálogo compartido
 * (`catalogQuery`) reúne lo que las pantallas necesitan para mostrar nombres y unidades.
 */
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { agricultureClient, unwrap } from '../../api/client.ts'
import type { components } from '../../api/generated/agriculture.ts'
import { queryKeys } from '../../api/queryClient.ts'
import { CYCLE_STATUSES, PRODUCTION_UNIT_CLASSES, known, type UnitCode } from '../../domain/contract.ts'
import { CYCLE_STATUS_LABELS, UNIT_CLASS_LABELS, unitTypeLabel } from '../../domain/labels.ts'
import type { CropView, CycleSummaryView, CycleView, FarmView, ProductionUnitView, QuantityView } from '../../domain/models.ts'
import { toNumber } from '../../lib/format.ts'

export type S = components['schemas']

const ORG = '/api/v1/organizations/{organizationId}' as const

export interface MeasurementView {
  id: string
  code: UnitCode
  name: string
  dimension: string
}

export interface Catalog {
  measurements: MeasurementView[]
  farms: { id: string; version: number; data: S['Farm'] }[]
  units: { id: string; farmId: string; version: number; data: S['ProductionUnit'] }[]
  crops: { id: string; version: number; data: S['Crop'] }[]
}

/** Recursos con `data` presente (el contrato lo declara nullable). */
function present<T>(rows: { id: string; version: number | string; data: T | null }[]) {
  return rows.flatMap((row) => (row.data ? [{ id: row.id, version: Number(row.version), data: row.data }] : []))
}

export function toMeasurementView(dto: S['Measurement']): MeasurementView {
  // Los códigos de la API coinciden con lib/format; un código nuevo se muestra tal cual.
  return { id: dto.id, code: dto.code as UnitCode, name: dto.name, dimension: dto.dimension }
}

export function unitCodeOf(catalog: Pick<Catalog, 'measurements'>, unitId: string): UnitCode {
  return catalog.measurements.find((measure) => measure.id === unitId)?.code ?? (unitId as UnitCode)
}

export function unitIdOf(catalog: Pick<Catalog, 'measurements'>, code: UnitCode): string | null {
  return catalog.measurements.find((measure) => measure.code === code)?.id ?? null
}

export function toQuantity(catalog: Pick<Catalog, 'measurements'>, dto: S['Quantity'] | null | undefined): QuantityView | null {
  return dto ? { value: toNumber(dto.value), unit: unitCodeOf(catalog, dto.unitId) } : null
}

async function fetchCatalog(organizationId: string): Promise<Catalog> {
  const api = agricultureClient()
  const path = { organizationId }
  const [measurements, farms, crops] = await Promise.all([
    api.GET(`${ORG}/measurement-units`, { params: { path } }).then(unwrap),
    api.GET(`${ORG}/farms`, { params: { path } }).then(unwrap),
    api.GET(`${ORG}/crops`, { params: { path } }).then(unwrap),
  ])
  const farmRows = present(farms)
  const units = await Promise.all(
    farmRows.map(async (farm) => {
      const rows = unwrap(await api.GET(`${ORG}/farms/{farmId}/production-units`, { params: { path: { organizationId, farmId: farm.id } } }))
      return present(rows).map((row) => ({ ...row, farmId: farm.id }))
    }),
  )
  return { measurements: measurements.map(toMeasurementView), farms: farmRows, units: units.flat(), crops: present(crops) }
}

/** Catálogo compartido por las consultas de la organización (se invalida con `['org', id]`). */
export function catalogQuery(organizationId: string) {
  return { queryKey: queryKeys.scoped(organizationId, 'catalog'), queryFn: () => fetchCatalog(organizationId) }
}

export function loadCatalog(queryClient: QueryClient, organizationId: string): Promise<Catalog> {
  return queryClient.fetchQuery(catalogQuery(organizationId))
}

export function useCatalog(organizationId: string) {
  return useQuery(catalogQuery(organizationId))
}

export async function fetchCycles(organizationId: string): Promise<S['CycleResponse'][]> {
  return unwrap(await agricultureClient().GET(`${ORG}/cycles`, { params: { path: { organizationId } } }))
}

const OPEN_STATES = new Set(['activo', 'en_cosecha'])

function activeCyclesByUnit(cycles: S['CycleResponse'][]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const cycle of cycles) {
    if (!OPEN_STATES.has(cycle.state)) continue
    for (const unit of cycle.data.units) counts.set(unit.unitId, (counts.get(unit.unitId) ?? 0) + 1)
  }
  return counts
}

export function toFarmView(catalog: Catalog, farm: Catalog['farms'][number], cycles: S['CycleResponse'][]): FarmView {
  const unitIds = new Set(catalog.units.filter((unit) => unit.farmId === farm.id).map((unit) => unit.id))
  return {
    id: farm.id,
    name: farm.data.name,
    locality: farm.data.locality,
    area: toQuantity(catalog, farm.data.area),
    productionUnitCount: unitIds.size,
    activeCycleCount: cycles.filter((cycle) => OPEN_STATES.has(cycle.state) && cycle.data.units.some((unit) => unitIds.has(unit.unitId))).length,
  }
}

export function toProductionUnitView(catalog: Catalog, unit: Catalog['units'][number], activeCycles: Map<string, number>): ProductionUnitView {
  const unitClass = known(PRODUCTION_UNIT_CLASSES, unit.data.unitClass, 'fisica')
  return {
    id: unit.id,
    farmId: unit.farmId,
    parentUnitId: unit.data.parentId ?? null,
    code: unit.data.code,
    name: unit.data.name,
    unitClass,
    unitClassLabel: UNIT_CLASS_LABELS[unitClass],
    unitType: unit.data.type,
    unitTypeLabel: unitTypeLabel(unit.data.type),
    area: toQuantity(catalog, unit.data.area),
    activeCycleCount: activeCycles.get(unit.id) ?? 0,
  }
}

export function toCropView(catalog: Catalog, crop: Catalog['crops'][number]): CropView {
  return { id: crop.id, code: crop.data.code, name: crop.data.name, productionUnit: unitCodeOf(catalog, crop.data.productionUnitId), varieties: [] }
}

function cropName(catalog: Catalog, cropId: string): string {
  return catalog.crops.find((crop) => crop.id === cropId)?.data.name ?? 'Cultivo sin nombre'
}

export function toCycleSummaryView(catalog: Catalog, dto: S['CycleResponse']): CycleSummaryView {
  const status = known(CYCLE_STATUSES, dto.state, 'borrador')
  return {
    id: dto.id,
    code: dto.data.code,
    name: dto.data.name,
    status,
    statusLabel: CYCLE_STATUS_LABELS[status],
    plannedStartDate: dto.data.plannedStart ?? null,
    plannedEndDate: dto.data.plannedEnd ?? null,
    cropNames: [...new Set(dto.data.units.flatMap((unit) => unit.crops.map((crop) => cropName(catalog, crop.cropId))))],
    unitCount: dto.data.units.length,
  }
}

export interface CycleExtras {
  events: S['CycleEvent'][]
  harvestCount: number
  activityCount: number
  totals: S['Indicator'][]
}

/** Primer indicador con valor del código pedido (la API agrupa por unidad o moneda). */
export function firstIndicator(totals: S['Indicator'][], code: string, filter: (indicator: S['Indicator']) => boolean = () => true) {
  const matches = totals.filter((indicator) => indicator.code === code && filter(indicator))
  return matches.find((indicator) => toNumber(indicator.value) !== null) ?? matches[0] ?? null
}

export function toCycleView(catalog: Catalog, dto: S['CycleResponse'], extras: CycleExtras): CycleView {
  const summary = toCycleSummaryView(catalog, dto)
  const lastReason = [...extras.events].reverse().find((event) => event.target === dto.state)?.reason ?? null
  const produced = firstIndicator(extras.totals, 'produced')
  const producedValue = toNumber(produced?.value)
  return {
    ...summary,
    statusReason: lastReason,
    notes: dto.data.notes ?? null,
    version: Number(dto.version),
    units: dto.data.units.map((link) => {
      const unit = catalog.units.find((row) => row.id === link.unitId)
      const farm = catalog.farms.find((row) => row.id === unit?.farmId)
      const unitClass = known(PRODUCTION_UNIT_CLASSES, unit?.data.unitClass, 'fisica')
      return {
        // La API identifica la unidad del ciclo por la unidad productiva.
        cycleUnitId: link.unitId,
        productionUnitId: link.unitId,
        productionUnitName: unit?.data.name ?? 'Unidad sin acceso',
        farmName: farm?.data.name ?? 'Finca sin acceso',
        unitClassLabel: UNIT_CLASS_LABELS[unitClass],
        crops: link.crops.map((planting, index) => ({
          cycleUnitCropId: `${link.unitId}:${planting.cropId}:${planting.varietyId ?? index}`,
          cropId: planting.cropId,
          cropName: cropName(catalog, planting.cropId),
          varietyName: null,
          allocatedArea: toQuantity(catalog, planting.area),
          allocatedFraction: toNumber(planting.fraction),
          expectedHarvestDate: planting.estimatedHarvestDate ?? null,
        })),
      }
    }),
    totals: {
      harvested: producedValue === null ? null : { value: producedValue, unit: produced!.unit as UnitCode },
      costs: toNumber(firstIndicator(extras.totals, 'cost')?.value),
      income: toNumber(firstIndicator(extras.totals, 'income')?.value),
      harvestCount: extras.harvestCount,
      activityCount: extras.activityCount,
    },
  }
}

/** Ciclos que admiten registros (el más reciente primero, por inicio previsto). */
export function openCycles(cycles: CycleSummaryView[]): CycleSummaryView[] {
  return cycles
    .filter((cycle) => cycle.status === 'activo' || cycle.status === 'en_cosecha')
    .sort((a, b) => (b.plannedStartDate ?? '').localeCompare(a.plannedStartDate ?? ''))
}

export function useFarms(organizationId: string) {
  const queryClient = useQueryClient()
  return useQuery({
    queryKey: queryKeys.scoped(organizationId, 'farms'),
    queryFn: async () => {
      const [catalog, cycles] = await Promise.all([loadCatalog(queryClient, organizationId), fetchCycles(organizationId)])
      return catalog.farms.map((farm) => toFarmView(catalog, farm, cycles))
    },
  })
}

export function useFarm(organizationId: string, farmId: string) {
  const queryClient = useQueryClient()
  return useQuery({
    queryKey: queryKeys.scoped(organizationId, 'farms', farmId),
    queryFn: async () => {
      const [catalog, cycles, farm] = await Promise.all([
        loadCatalog(queryClient, organizationId),
        fetchCycles(organizationId),
        agricultureClient().GET(`${ORG}/farms/{farmId}`, { params: { path: { organizationId, farmId } } }).then(unwrap),
      ])
      const row = present([farm])[0]
      if (!row) throw new Error('La finca no tiene datos.')
      return toFarmView(catalog, row, cycles)
    },
  })
}

export function useProductionUnits(organizationId: string, farmId: string) {
  const queryClient = useQueryClient()
  return useQuery({
    queryKey: queryKeys.scoped(organizationId, 'farms', farmId, 'production-units'),
    queryFn: async () => {
      const [catalog, cycles] = await Promise.all([loadCatalog(queryClient, organizationId), fetchCycles(organizationId)])
      const active = activeCyclesByUnit(cycles)
      return catalog.units.filter((unit) => unit.farmId === farmId).map((unit) => toProductionUnitView(catalog, unit, active))
    },
  })
}

export function useCrops(organizationId: string) {
  const queryClient = useQueryClient()
  return useQuery({
    queryKey: queryKeys.scoped(organizationId, 'crops'),
    queryFn: async () => {
      const catalog = await loadCatalog(queryClient, organizationId)
      return catalog.crops.map((crop) => toCropView(catalog, crop))
    },
  })
}

export function useCycles(organizationId: string) {
  const queryClient = useQueryClient()
  return useQuery({
    queryKey: queryKeys.scoped(organizationId, 'cycles'),
    queryFn: async () => {
      const [catalog, cycles] = await Promise.all([loadCatalog(queryClient, organizationId), fetchCycles(organizationId)])
      return cycles.map((cycle) => toCycleSummaryView(catalog, cycle))
    },
  })
}

export function useCycle(organizationId: string, cycleId: string | undefined) {
  const queryClient = useQueryClient()
  return useQuery({
    queryKey: queryKeys.scoped(organizationId, 'cycles', cycleId),
    enabled: Boolean(cycleId),
    queryFn: async () => {
      const api = agricultureClient()
      const path = { organizationId, cycleId: cycleId! }
      const [catalog, cycle, events, harvests, activities, dashboard] = await Promise.all([
        loadCatalog(queryClient, organizationId),
        api.GET(`${ORG}/cycles/{cycleId}`, { params: { path } }).then(unwrap),
        api.GET(`${ORG}/cycles/{cycleId}/events`, { params: { path } }).then(unwrap),
        api.GET(`${ORG}/harvests`, { params: { path: { organizationId }, query: { cycleId } } }).then(unwrap),
        api.GET(`${ORG}/activities`, { params: { path: { organizationId }, query: { cycleId } } }).then(unwrap),
        api.GET(`${ORG}/dashboard`, { params: { path: { organizationId }, query: { cycleId } } }).then(unwrap),
      ])
      return toCycleView(catalog, cycle, {
        events,
        harvestCount: harvests.filter((harvest) => harvest.state === 'confirmado').length,
        activityCount: activities.length,
        totals: dashboard.totals,
      })
    },
  })
}
