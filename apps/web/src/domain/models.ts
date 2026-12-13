/**
 * Modelos de vista de las pantallas (D12). Los adaptadores de features/<dominio>/api.ts
 * convierten los DTO del contrato a estas formas; las pantallas solo conocen esto.
 *
 * Convenciones:
 * - Cantidades y montos llegan como número o null. null significa "no se puede
 *   calcular" y se acompaña de un motivo; nunca se sustituye por 0.
 * - Fechas civiles como texto YYYY-MM-DD.
 */
import type {
  CycleStatus,
  FieldActivityStatus,
  FieldActivityType,
  HarvestType,
  IndicatorCompleteness,
  IndicatorKey,
  InventoryItemType,
  InventoryMovementType,
  InventorySourceType,
  MembershipRole,
  ProductionUnitClass,
  SaleStatus,
  UnitCode,
} from './contract.ts'

export interface QuantityView {
  value: number | null
  unit: UnitCode
}

export interface OrganizationView {
  id: string
  name: string
  role: MembershipRole
  roleLabel: string
}

export interface MembershipView {
  id: string
  userId: string
  role: MembershipRole
  roleLabel: string
  active: boolean
}

export interface FarmView {
  id: string
  name: string
  locality: string
  area: QuantityView | null
  productionUnitCount: number
  activeCycleCount: number
}

export interface ProductionUnitView {
  id: string
  farmId: string
  parentUnitId: string | null
  code: string
  name: string
  unitClass: ProductionUnitClass
  unitClassLabel: string
  unitType: string
  unitTypeLabel: string
  area: QuantityView | null
  activeCycleCount: number
}

export interface CropView {
  id: string
  code: string
  name: string
  productionUnit: UnitCode
  varieties: { id: string; name: string }[]
}

export interface CycleSummaryView {
  id: string
  code: string
  name: string
  status: CycleStatus
  statusLabel: string
  plannedStartDate: string | null
  plannedEndDate: string | null
  cropNames: string[]
  unitCount: number
}

export interface CycleUnitView {
  cycleUnitId: string
  productionUnitId: string
  productionUnitName: string
  farmName: string
  unitClassLabel: string
  crops: {
    cycleUnitCropId: string
    cropId: string
    cropName: string
    varietyName: string | null
    allocatedArea: QuantityView | null
    /** Proporción de la unidad (0 < f ≤ 1) cuando no hay área asignada. */
    allocatedFraction: number | null
    expectedHarvestDate: string | null
  }[]
}

export interface CycleView extends CycleSummaryView {
  statusReason: string | null
  notes: string | null
  version: number
  units: CycleUnitView[]
  totals: {
    harvested: QuantityView | null
    costs: number | null
    income: number | null
    harvestCount: number
    activityCount: number
  }
}

export interface FieldActivityView {
  id: string
  activityType: FieldActivityType
  activityTypeLabel: string
  status: FieldActivityStatus
  statusLabel: string
  performedOn: string
  notes: string | null
  inputs: { itemId: string; itemName: string; quantity: QuantityView }[]
}

export interface HarvestView {
  id: string
  inventoryItemId: string | null
  inventoryMovementId: string | null
  cycleId: string
  harvestType: HarvestType
  harvestTypeLabel: string
  harvestedOn: string
  produced: QuantityView
  marketable: number | null
  rejected: number | null
  waste: number | null
  rejectedReason: string | null
  wasteReason: string | null
}

export interface InventoryItemView {
  id: string
  cropId: string | null
  sku: string
  name: string
  itemType: InventoryItemType
  itemTypeLabel: string
  onHand: QuantityView
  /** ETag del saldo para If-Match en la venta. */
  version: number
}

export interface InventoryMovementView {
  id: string
  sourceType: InventorySourceType
  sourceLabel: string
  sourceId: string | null
  movementType: InventoryMovementType
  movementTypeLabel: string
  direction: 'in' | 'out' | 'either'
  quantity: QuantityView
  balanceAfter: number | null
  occurredAt: string
  actorName: string | null
  reason: string | null
}

export interface BuyerView {
  id: string
  name: string
  buyerTypeLabel: string
}

export interface SaleView {
  id: string
  code: string
  status: SaleStatus
  statusLabel: string
  soldOn: string
  buyerName: string
  lines: { itemId: string; itemName: string; quantity: QuantityView; unitPrice: number | null; lineTotal: number | null }[]
  total: number | null
}

export interface IndicatorView {
  key: IndicatorKey
  value: number | null
  unit: string
  formula: string | null
  completeness: IndicatorCompleteness
  missingReason: string | null
}

export interface CostSliceView {
  /** Categoría de costo de la API (insumo, mano_obra…) o `otros` para el resto agrupado. */
  category: string
  label: string
  value: number
}

export interface DashboardView {
  periodStart: string | null
  periodEnd: string
  activeCycle: { id: string; name: string; statusLabel: string; plannedStartDate: string | null } | null
  indicators: Partial<Record<IndicatorKey, IndicatorView>>
  /** Costos por categoría en DOP, de mayor a menor (indicador costByCategory). */
  costBreakdown: CostSliceView[]
  /** Pasos de `setup.missingSteps` que faltan (farm, productionUnit, crop). */
  setupMissing: string[]
  /** Cultivos sin producto de inventario: su cosecha no puede entrar al inventario. */
  cropsWithoutProduct: string[]
  /** Ciclos activos o en cosecha sin costos registrados. */
  cyclesWithoutCosts: { id: string; name: string }[]
}
