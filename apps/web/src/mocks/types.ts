/** Tipos de los contratos que usa la simulación (solo pruebas y escenarios forzados). */
import type { components as AgricultureComponents } from '../api/generated/agriculture.ts'
import type { components as IdentityComponents } from '../api/generated/identity.ts'

type A = AgricultureComponents['schemas']
type I = IdentityComponents['schemas']

export type Farm = A['Farm']
export type ProductionUnit = A['ProductionUnit']
export type Crop = A['Crop']
export type CyclePlan = A['CyclePlan']
export type CycleResponse = A['CycleResponse']
export type CycleEvent = A['CycleEvent']
export type InventoryItem = A['InventoryItem']
export type StockLocation = A['StockLocation']
export type StockBalance = A['StockBalance']
export type StockMovement = A['StockMovement']
export type HarvestData = A['HarvestData']
export type Harvest = A['Harvest']
export type Buyer = A['Buyer']
export type SaleData = A['SaleData']
export type Sale = A['Sale']
export type ActivityData = A['ActivityData']
export type FieldActivity = A['FieldActivity']
export type CostData = A['CostData']
export type Indicator = A['Indicator']
export type Measurement = A['Measurement']
export type AgriculturalReport = A['AgriculturalReport']
export type TradeEvent = A['TradeEvent']

export interface Resource<T> {
  id: string
  version: number
  data: T
}

export interface Trade<T> {
  id: string
  version: number
  state: string
  data: T
  history: TradeEvent[]
}

export type Organization = I['Organization']
export type Membership = I['Membership']
export type MembershipRole = Membership['role']

/**
 * Modo de simulación (VITE_API_MOCKS):
 * - `all`: toda la API simulada (Vitest y Playwright).
 * - `scenarios`: la API real, salvo los escenarios forzados (403, 412, sin conexión…).
 */
export type MockMode = 'all' | 'scenarios'
