// @vitest-environment node
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { parse } from 'yaml'
import { describe, expect, it } from 'vitest'
import {
  ACTIVITY_STATUS_LABELS,
  ACTIVITY_TYPE_LABELS,
  BUYER_TYPE_LABELS,
  CYCLE_STATUS_LABELS,
  CYCLE_STATUS_TONES,
  HARVEST_STATUS_LABELS,
  HARVEST_TYPE_LABELS,
  ITEM_TYPE_LABELS,
  MOVEMENT_DIRECTION,
  MOVEMENT_TYPE_LABELS,
  SALE_STATUS_LABELS,
  SOURCE_TYPE_LABELS,
  UNIT_CLASS_LABELS,
  UNIT_CODE_LABELS,
  unitTypeLabel,
} from './labels.ts'

/** Valores de cada enum tal como los declara el contrato borrador (fuente de los tipos generados). */
const contract = parse(readFileSync(resolve(process.cwd(), 'contracts/farm-operations.draft.yaml'), 'utf8')) as {
  components: { schemas: Record<string, { enum?: string[] }> }
}
function enumOf(schema: string): string[] {
  const values = contract.components.schemas[schema]?.enum
  if (!values) throw new Error(`El contrato no declara el enum ${schema}`)
  return values
}

const TABLES: [string, Record<string, unknown>][] = [
  ['CycleStatus', CYCLE_STATUS_LABELS],
  ['CycleStatus', CYCLE_STATUS_TONES],
  ['ProductionUnitClass', UNIT_CLASS_LABELS],
  ['FieldActivityType', ACTIVITY_TYPE_LABELS],
  ['FieldActivityStatus', ACTIVITY_STATUS_LABELS],
  ['HarvestType', HARVEST_TYPE_LABELS],
  ['HarvestStatus', HARVEST_STATUS_LABELS],
  ['InventoryItemType', ITEM_TYPE_LABELS],
  ['InventoryMovementType', MOVEMENT_TYPE_LABELS],
  ['InventoryMovementType', MOVEMENT_DIRECTION],
  ['InventorySourceType', SOURCE_TYPE_LABELS],
  ['BuyerType', BUYER_TYPE_LABELS],
  ['SaleStatus', SALE_STATUS_LABELS],
  ['UnitCode', UNIT_CODE_LABELS],
]

describe('etiquetas del dominio', () => {
  it.each(TABLES)('cada valor de %s tiene etiqueta y no sobra ninguna', (schema, table) => {
    const values = enumOf(schema)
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
    for (const [, table] of TABLES) {
      for (const label of Object.values(table)) {
        if (typeof label === 'string') expect(label).not.toContain('_')
      }
    }
  })

  it('el tipo de unidad libre tiene etiqueta legible', () => {
    expect(unitTypeLabel('parcela')).toBe('Parcela')
    expect(unitTypeLabel('vivero')).toBe('Vivero')
    expect(unitTypeLabel('zona_baja')).toBe('Zona baja')
    expect(unitTypeLabel('')).toBe('Sin tipo')
  })
})
