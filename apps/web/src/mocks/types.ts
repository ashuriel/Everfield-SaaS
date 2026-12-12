/** Tipos del contrato que usa la simulación (solo desarrollo y pruebas). */
import type { components as FarmComponents } from '../api/generated/farm-operations.ts'
import type { components as IdentityComponents } from '../api/generated/identity.ts'

type S = FarmComponents['schemas']
type I = IdentityComponents['schemas']

export type Farm = S['Farm']
export type ProductionUnit = S['ProductionUnit']
export type Crop = S['Crop']
export type Cycle = S['Cycle']
export type CycleSummary = S['CycleSummary']
export type FieldActivity = S['FieldActivity']
export type FieldActivityCreateRequest = S['FieldActivityCreateRequest']
export type Harvest = S['Harvest']
export type HarvestCreateRequest = S['HarvestCreateRequest']
export type InventoryItem = S['InventoryItem']
export type InventoryMovement = S['InventoryMovement']
export type Buyer = S['Buyer']
export type Sale = S['Sale']
export type SaleCreateRequest = S['SaleCreateRequest']
export type Dashboard = S['Dashboard']
export type Indicator = S['Indicator']
export type UnitOfMeasure = S['UnitOfMeasure']
export type UnitCode = S['UnitCode']
export type Decimal = S['Decimal']

export type Organization = I['Organization']
export type Membership = I['Membership']
export type MembershipRole = Membership['role']

/** Modo de simulación (VITE_API_MOCKS). */
export type MockMode = 'farm' | 'all'
