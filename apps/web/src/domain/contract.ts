/**
 * Uniones de valores tomadas de los contratos generados. Es el único punto del
 * dominio que conoce los tipos generados; las pantallas usan estos alias.
 */
import type { components as Farm } from '../api/generated/farm-operations.ts'
import type { components as Identity } from '../api/generated/identity.ts'
import type { UnitCode as FormatUnitCode } from '../lib/format.ts'

type Schemas = Farm['schemas']

export type CycleStatus = Schemas['CycleStatus']
export type ProductionUnitClass = Schemas['ProductionUnitClass']
export type FieldActivityType = Schemas['FieldActivityType']
export type FieldActivityStatus = Schemas['FieldActivityStatus']
export type HarvestType = Schemas['HarvestType']
export type HarvestStatus = Schemas['HarvestStatus']
export type InventoryItemType = Schemas['InventoryItemType']
export type InventoryMovementType = Schemas['InventoryMovementType']
export type InventorySourceType = Schemas['InventorySourceType']
export type BuyerType = Schemas['BuyerType']
export type SaleStatus = Schemas['SaleStatus']
export type UnitCode = Schemas['UnitCode']
export type IndicatorKey = Schemas['IndicatorKey']
export type IndicatorCompleteness = Schemas['IndicatorCompleteness']
export type MembershipRole = Identity['schemas']['Membership']['role']

/** Igualdad exacta de dos uniones, comprobada al compilar. */
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false

/**
 * lib/format mantiene su propia lista de códigos de unidad para no depender del
 * contrato. Si el contrato y esa lista divergen, esta línea deja de compilar.
 */
export const UNIT_CODES_MATCH_CONTRACT: Same<FormatUnitCode, UnitCode> = true
