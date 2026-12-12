/** Adaptador de fincas, unidades productivas, cultivos y ciclos (contrato borrador). */
import { useQuery } from '@tanstack/react-query'
import { farmClient, unwrap } from '../../api/client.ts'
import type { components } from '../../api/generated/farm-operations.ts'
import { queryKeys } from '../../api/queryClient.ts'
import { CYCLE_STATUS_LABELS, UNIT_CLASS_LABELS, unitTypeLabel } from '../../domain/labels.ts'
import type { CropView, CycleSummaryView, CycleView, FarmView, ProductionUnitView, QuantityView } from '../../domain/models.ts'
import { toNumber } from '../../lib/format.ts'

type S = components['schemas']

export function toQuantity(dto: S['Quantity'] | null | undefined): QuantityView | null {
  return dto ? { value: toNumber(dto.value), unit: dto.unit } : null
}

export function toMoney(dto: S['Money'] | null | undefined): number | null {
  return dto ? toNumber(dto.amount) : null
}

export function toFarmView(dto: S['Farm']): FarmView {
  return {
    id: dto.id,
    name: dto.name,
    locality: dto.locality,
    area: toQuantity(dto.area),
    productionUnitCount: dto.productionUnitCount,
    activeCycleCount: dto.activeCycleCount,
  }
}

export function toProductionUnitView(dto: S['ProductionUnit']): ProductionUnitView {
  return {
    id: dto.id,
    farmId: dto.farmId,
    parentUnitId: dto.parentUnitId,
    code: dto.code,
    name: dto.name,
    unitClass: dto.unitClass,
    unitClassLabel: UNIT_CLASS_LABELS[dto.unitClass],
    unitType: dto.unitType,
    unitTypeLabel: unitTypeLabel(dto.unitType),
    area: toQuantity(dto.area),
    activeCycleCount: dto.activeCycleCount,
  }
}

export function toCropView(dto: S['Crop']): CropView {
  return {
    id: dto.id,
    code: dto.code,
    name: dto.name,
    productionUnit: dto.productionUnit,
    varieties: dto.varieties.map((variety) => ({ id: variety.id, name: variety.name })),
  }
}

export function toCycleSummaryView(dto: S['CycleSummary']): CycleSummaryView {
  return {
    id: dto.id,
    code: dto.code,
    name: dto.name,
    status: dto.status,
    statusLabel: CYCLE_STATUS_LABELS[dto.status],
    plannedStartDate: dto.plannedStartDate,
    plannedEndDate: dto.plannedEndDate,
    cropNames: dto.crops.map((crop) => crop.cropName),
    unitCount: dto.unitCount,
  }
}

export function toCycleView(dto: S['Cycle']): CycleView {
  const cropNames = [...new Set(dto.units.flatMap((unit) => unit.crops.map((crop) => crop.cropName)))]
  return {
    id: dto.id,
    code: dto.code,
    name: dto.name,
    status: dto.status,
    statusLabel: CYCLE_STATUS_LABELS[dto.status],
    statusReason: dto.statusReason,
    plannedStartDate: dto.plannedStartDate,
    plannedEndDate: dto.plannedEndDate,
    cropNames,
    unitCount: dto.units.length,
    notes: dto.notes,
    version: dto.version,
    units: dto.units.map((unit) => ({
      cycleUnitId: unit.cycleUnitId,
      productionUnitId: unit.productionUnitId,
      productionUnitName: unit.productionUnitName,
      farmName: unit.farmName,
      unitClassLabel: UNIT_CLASS_LABELS[unit.unitClass],
      crops: unit.crops.map((crop) => ({
        cycleUnitCropId: crop.cycleUnitCropId,
        cropId: crop.cropId,
        cropName: crop.cropName,
        varietyName: crop.varietyName,
        allocatedArea: toQuantity(crop.allocatedArea),
        allocatedFraction: toNumber(crop.allocatedFraction),
        expectedHarvestDate: crop.expectedHarvestDate,
      })),
    })),
    totals: {
      harvested: toQuantity(dto.totals.harvested),
      costs: toMoney(dto.totals.costs),
      income: toMoney(dto.totals.income),
      harvestCount: dto.totals.harvestCount,
      activityCount: dto.totals.activityCount,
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
  return useQuery({
    queryKey: queryKeys.scoped(organizationId, 'farms'),
    queryFn: async () =>
      unwrap(await farmClient().GET('/organizations/{organizationId}/farms', { params: { path: { organizationId } } })).map(toFarmView),
  })
}

export function useFarm(organizationId: string, farmId: string) {
  return useQuery({
    queryKey: queryKeys.scoped(organizationId, 'farms', farmId),
    queryFn: async () =>
      toFarmView(
        unwrap(await farmClient().GET('/organizations/{organizationId}/farms/{farmId}', { params: { path: { organizationId, farmId } } })),
      ),
  })
}

export function useProductionUnits(organizationId: string, farmId: string) {
  return useQuery({
    queryKey: queryKeys.scoped(organizationId, 'farms', farmId, 'production-units'),
    queryFn: async () =>
      unwrap(
        await farmClient().GET('/organizations/{organizationId}/farms/{farmId}/production-units', {
          params: { path: { organizationId, farmId } },
        }),
      ).map(toProductionUnitView),
  })
}

export function useCrops(organizationId: string) {
  return useQuery({
    queryKey: queryKeys.scoped(organizationId, 'crops'),
    queryFn: async () =>
      unwrap(await farmClient().GET('/organizations/{organizationId}/crops', { params: { path: { organizationId } } })).map(toCropView),
  })
}

export function useCycles(organizationId: string) {
  return useQuery({
    queryKey: queryKeys.scoped(organizationId, 'cycles'),
    queryFn: async () =>
      unwrap(await farmClient().GET('/organizations/{organizationId}/cycles', { params: { path: { organizationId } } })).map(
        toCycleSummaryView,
      ),
  })
}

export function useCycle(organizationId: string, cycleId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.scoped(organizationId, 'cycles', cycleId),
    enabled: Boolean(cycleId),
    queryFn: async () =>
      toCycleView(
        unwrap(
          await farmClient().GET('/organizations/{organizationId}/cycles/{cycleId}', {
            params: { path: { organizationId, cycleId: cycleId! } },
          }),
        ),
      ),
  })
}
