// @vitest-environment node
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  BUYER_TYPES,
  CYCLE_STATUSES,
  FIELD_ACTIVITY_STATUSES,
  FIELD_ACTIVITY_TYPES,
  HARVEST_DISPOSITIONS,
  HARVEST_STATUSES,
  HARVEST_TYPES,
  INVENTORY_ITEM_TYPES,
  INVENTORY_MOVEMENT_TYPES,
  PRODUCTION_UNIT_CLASSES,
  SALE_STATUSES,
} from './contract.ts'
import {
  ACTIVITY_STATUS_LABELS,
  ACTIVITY_TYPE_LABELS,
  BUYER_TYPE_LABELS,
  CYCLE_STATUS_LABELS,
  CYCLE_STATUS_TONES,
  HARVEST_DISPOSITION_LABELS,
  HARVEST_STATUS_LABELS,
  HARVEST_TYPE_LABELS,
  ITEM_TYPE_LABELS,
  MOVEMENT_TYPE_LABELS,
  ROLE_LABELS,
  SALE_STATUS_LABELS,
  SOURCE_TYPE_LABELS,
  UNIT_CLASS_LABELS,
  UNIT_CODE_LABELS,
  unitTypeLabel,
} from './labels.ts'
import { UNIT_CODES } from '../lib/format.ts'

/**
 * La API agrícola publica estados y tipos como cadenas, sin enums: los valores viven en
 * domain/contract.ts (tomados de las descripciones y reglas de docs/openapi/agriculture.v1.json).
 */
const TABLES: [string, readonly string[], Record<string, unknown>][] = [
  ['CycleStatus', CYCLE_STATUSES, CYCLE_STATUS_LABELS],
  ['CycleStatus', CYCLE_STATUSES, CYCLE_STATUS_TONES],
  ['ProductionUnitClass', PRODUCTION_UNIT_CLASSES, UNIT_CLASS_LABELS],
  ['FieldActivityType', FIELD_ACTIVITY_TYPES, ACTIVITY_TYPE_LABELS],
  ['FieldActivityStatus', FIELD_ACTIVITY_STATUSES, ACTIVITY_STATUS_LABELS],
  ['HarvestType', HARVEST_TYPES, HARVEST_TYPE_LABELS],
  ['HarvestStatus', HARVEST_STATUSES, HARVEST_STATUS_LABELS],
  ['HarvestDisposition', HARVEST_DISPOSITIONS, HARVEST_DISPOSITION_LABELS],
  ['InventoryItemType', INVENTORY_ITEM_TYPES, ITEM_TYPE_LABELS],
  ['InventoryMovementType', INVENTORY_MOVEMENT_TYPES, MOVEMENT_TYPE_LABELS],
  ['InventorySourceType', ['lote_cosecha', 'labor_campo', 'detalle_venta', 'saldo_inicial', 'movimiento_manual', 'reversion'], SOURCE_TYPE_LABELS],
  ['BuyerType', BUYER_TYPES, BUYER_TYPE_LABELS],
  ['SaleStatus', SALE_STATUSES, SALE_STATUS_LABELS],
  ['UnitCode', UNIT_CODES, UNIT_CODE_LABELS],
  ['MembershipRole', ['admin', 'member', 'farm_manager'], ROLE_LABELS],
]

const agriculture = readFileSync(resolve(process.cwd(), '../../docs/openapi/agriculture.v1.json'), 'utf8')

describe('etiquetas del dominio', () => {
  it.each(TABLES)('cada valor de %s tiene etiqueta y no sobra ninguna', (schema, values, table) => {
    expect(Object.keys(table).sort()).toEqual([...values].sort())
    for (const value of values) {
      expect(table[value], `${schema}.${value}`).toBeTruthy()
    }
  })

  it('usa «Cosecha» para en_cosecha y «Completado» para cerrado', () => {
    expect(CYCLE_STATUS_LABELS.en_cosecha).toBe('Cosecha')
    expect(CYCLE_STATUS_LABELS.cerrado).toBe('Completado')
    expect(CYCLE_STATUS_LABELS.cosechado).toBe('Cosechado')
  })

  it('ninguna etiqueta muestra el literal del DDL con guion bajo', () => {
    for (const [, , table] of TABLES) {
      for (const label of Object.values(table)) {
        if (typeof label === 'string') expect(label).not.toContain('_')
      }
    }
  })

  it('los estados de ciclo coinciden con los que publica la API agrícola', () => {
    const sentence = /Estados posibles: ([^.]+)\./.exec(agriculture)?.[1] ?? ''
    const published = sentence.split(/, | y /).map((value) => value.trim())
    expect([...published].sort()).toEqual([...CYCLE_STATUSES].sort())
  })

  it('el rol farm_manager se muestra como «Encargado de finca»', () => {
    expect(ROLE_LABELS.farm_manager).toBe('Encargado de finca')
  })

  it('el tipo de unidad libre tiene etiqueta legible', () => {
    expect(unitTypeLabel('parcela')).toBe('Parcela')
    expect(unitTypeLabel('vivero')).toBe('Vivero')
    expect(unitTypeLabel('zona_baja')).toBe('Zona baja')
    expect(unitTypeLabel('')).toBe('Sin tipo')
  })
})
