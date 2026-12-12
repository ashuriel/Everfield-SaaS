/**
 * Vocabulario del dominio. `agriculture.v1.json` publica estos campos como texto
 * (`type: string`); los valores salen de las descripciones del contrato y de las
 * validaciones de la API (perfil integration). Es el único punto del dominio que
 * conoce los tipos generados; las pantallas usan estos alias.
 */
import type { components as Identity } from '../api/generated/identity.ts'
import type { UnitCode as FormatUnitCode } from '../lib/format.ts'

export const CYCLE_STATUSES = [
  'borrador',
  'planificado',
  'programado',
  'activo',
  'en_cosecha',
  'cosechado',
  'suspendido',
  'cerrado',
  'archivado',
  'cancelado',
] as const
export type CycleStatus = (typeof CYCLE_STATUSES)[number]

export const PRODUCTION_UNIT_CLASSES = ['fisica', 'logica'] as const
export type ProductionUnitClass = (typeof PRODUCTION_UNIT_CLASSES)[number]

/** `type` de la unidad productiva según la descripción de createProductionUnit. */
export const PRODUCTION_UNIT_TYPES = ['parcela', 'invernadero', 'vivero', 'hidroponia', 'centro_costos'] as const

export const FIELD_ACTIVITY_TYPES = [
  'siembra',
  'riego',
  'fertilizacion',
  'proteccion_cultivo',
  'inspeccion',
  'mantenimiento',
  'cosecha',
  'general',
] as const
export type FieldActivityType = (typeof FIELD_ACTIVITY_TYPES)[number]

export const FIELD_ACTIVITY_STATUSES = ['planificado', 'en_progreso', 'completado', 'confirmado', 'cancelado'] as const
export type FieldActivityStatus = (typeof FIELD_ACTIVITY_STATUSES)[number]

export const HARVEST_TYPES = ['parcial', 'final'] as const
export type HarvestType = (typeof HARVEST_TYPES)[number]

export const HARVEST_STATUSES = ['borrador', 'confirmado', 'anulado'] as const
export type HarvestStatus = (typeof HARVEST_STATUSES)[number]

/** Destino obligatorio del rechazo o la merma de un lote. */
export const HARVEST_DISPOSITIONS = ['descartado', 'compost', 'alimento_animal', 'reprocesado', 'autoconsumo', 'otro'] as const
export type HarvestDisposition = (typeof HARVEST_DISPOSITIONS)[number]

export const INVENTORY_ITEM_TYPES = ['insumo', 'producto_agricola', 'doble_proposito'] as const
export type InventoryItemType = (typeof INVENTORY_ITEM_TYPES)[number]

export const INVENTORY_MOVEMENT_TYPES = [
  'entrada',
  'entrada_cosecha',
  'consumo',
  'despacho_venta',
  'merma',
  'ajuste_entrada',
  'ajuste_salida',
  'transferencia_entrada',
  'transferencia_salida',
  'reversion',
] as const
export type InventoryMovementType = (typeof INVENTORY_MOVEMENT_TYPES)[number]

/** Origen de un movimiento, deducido de su tipo (la API devuelve solo `originId`). */
export type InventorySourceType = 'lote_cosecha' | 'labor_campo' | 'detalle_venta' | 'saldo_inicial' | 'movimiento_manual' | 'reversion'

export const BUYER_TYPES = ['individual', 'mayorista', 'minorista', 'cooperativa', 'agroindustria', 'exportador', 'otro'] as const
export type BuyerType = (typeof BUYER_TYPES)[number]

export const SALE_STATUSES = ['borrador', 'confirmado', 'cancelado'] as const
export type SaleStatus = (typeof SALE_STATUSES)[number]

export type UnitCode = FormatUnitCode

/** Cifras del Inicio. Se calculan a partir de los indicadores de getAgriculturalDashboard. */
export type IndicatorKey = 'production' | 'onHand' | 'costs' | 'income' | 'costPerUnit' | 'partialMargin'
export type IndicatorCompleteness = 'complete' | 'partial' | 'insufficient'

/** Pasos de GET /setup (missingSteps). */
export const SETUP_STEPS = ['farm', 'productionUnit', 'crop'] as const
export type SetupStep = (typeof SETUP_STEPS)[number]

export type MembershipRole = Identity['schemas']['Membership']['role']

/** Estrecha un texto de la API a una unión conocida; si no la reconoce, devuelve `fallback`. */
export function known<T extends string>(values: readonly T[], value: string | null | undefined, fallback: T): T {
  return (values as readonly string[]).includes(value ?? '') ? (value as T) : fallback
}
