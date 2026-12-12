#!/usr/bin/env node
/**
 * Comprueba el contrato borrador contracts/farm-operations.draft.yaml:
 *  1. Toda operación declara las respuestas 401, 403 y 404.
 *  2. Los enums del contrato coinciden exactamente con las restricciones CHECK
 *     del DDL de referencia (solo lectura de ../../docs/db/sql).
 *
 * Uso: npm run contract:check
 */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from 'yaml'

const here = dirname(fileURLToPath(import.meta.url))
const webRoot = resolve(here, '..')
const sqlDir = resolve(webRoot, '../../docs/db/sql')
const contractPath = process.env.CONTRACT_PATH ?? resolve(webRoot, 'contracts/farm-operations.draft.yaml')

const contract = parse(readFileSync(contractPath, 'utf8'))
const ddl = {
  d2: readFileSync(resolve(sqlDir, '02_dominio2_fincas_ciclos_operaciones.sql'), 'utf8'),
  d3: readFileSync(resolve(sqlDir, '03_dominio3_cosecha_inventario_ventas.sql'), 'utf8'),
  seeds: readFileSync(resolve(sqlDir, '05_catalogos_semilla.sql'), 'utf8'),
}

const problems = []

// 1. Respuestas obligatorias por operación
const METHODS = ['get', 'post', 'put', 'patch', 'delete']
let operations = 0
for (const [path, item] of Object.entries(contract.paths ?? {})) {
  for (const method of METHODS) {
    const operation = item[method]
    if (!operation) continue
    operations += 1
    for (const status of ['401', '403', '404']) {
      if (!operation.responses?.[status]) {
        problems.push(`${method.toUpperCase()} ${path}: falta la respuesta ${status}`)
      }
    }
  }
}

// 2. Enums frente al DDL
function tableBlock(sql, table) {
  const match = new RegExp(`CREATE TABLE (?:public\\.)?${table}\\s*\\(([\\s\\S]*?)\\n\\);`).exec(sql)
  if (!match) throw new Error(`No se encontró la tabla ${table} en el DDL`)
  return match[1]
}

function quoted(list) {
  return [...list.matchAll(/'([^']+)'/g)].map((m) => m[1])
}

function checkValues(sql, table, column) {
  const block = tableBlock(sql, table)
  const inList = new RegExp(`\\b${column}\\s+IN\\s*\\(([^)]*)\\)`).exec(block)
  if (inList) return quoted(inList[1])
  const equals = new RegExp(`\\b${column}\\s*=\\s*'([^']+)'`).exec(block)
  if (equals) return [equals[1]]
  throw new Error(`No se encontró la restricción CHECK de ${table}.${column}`)
}

function unitCodes(sql) {
  const insert = /INSERT INTO estandares_medida[\s\S]*?VALUES([\s\S]*?);/.exec(sql)
  if (!insert) throw new Error('No se encontraron las filas de estandares_medida en 05_catalogos_semilla.sql')
  return [...insert[1].matchAll(/\(\s*'[^']+'\s*,\s*'([^']+)'/g)].map((m) => m[1])
}

const MAPPINGS = [
  ['CycleStatus', () => checkValues(ddl.d2, 'ciclos_produccion', 'estado'), 'ciclos_produccion.estado'],
  ['ProductionUnitClass', () => checkValues(ddl.d2, 'unidades_productivas', 'clase_unidad'), 'unidades_productivas.clase_unidad'],
  ['FieldActivityType', () => checkValues(ddl.d2, 'labores_campo', 'tipo_labor'), 'labores_campo.tipo_labor'],
  ['FieldActivityStatus', () => checkValues(ddl.d2, 'labores_campo', 'estado'), 'labores_campo.estado'],
  ['UnitDimension', () => checkValues(ddl.d2, 'estandares_medida', 'dimension'), 'estandares_medida.dimension'],
  ['HarvestType', () => checkValues(ddl.d3, 'cosechas', 'tipo_cosecha'), 'cosechas.tipo_cosecha'],
  ['HarvestStatus', () => checkValues(ddl.d3, 'cosechas', 'estado'), 'cosechas.estado'],
  ['InventoryItemType', () => checkValues(ddl.d3, 'articulos_catalogo', 'tipo_articulo'), 'articulos_catalogo.tipo_articulo'],
  ['InventoryMovementType', () => checkValues(ddl.d3, 'movimientos_inventario', 'tipo_movimiento'), 'movimientos_inventario.tipo_movimiento'],
  ['InventorySourceType', () => checkValues(ddl.d3, 'movimientos_inventario', 'tipo_origen'), 'movimientos_inventario.tipo_origen'],
  ['BuyerType', () => checkValues(ddl.d3, 'compradores', 'tipo_comprador'), 'compradores.tipo_comprador'],
  [
    'BuyerIdentificationType',
    () => checkValues(ddl.d3, 'compradores', 'tipo_identificacion_operativa'),
    'compradores.tipo_identificacion_operativa',
  ],
  ['SaleStatus', () => checkValues(ddl.d3, 'ventas', 'estado'), 'ventas.estado'],
  ['SaleDocumentClass', () => checkValues(ddl.d3, 'ventas', 'clasificacion_documento'), 'ventas.clasificacion_documento'],
  ['UnitCode', () => unitCodes(ddl.seeds), 'estandares_medida.codigo (semillas)'],
]

const schemas = contract.components?.schemas ?? {}
for (const [schemaName, read, source] of MAPPINGS) {
  const contractValues = schemas[schemaName]?.enum
  if (!Array.isArray(contractValues)) {
    problems.push(`${schemaName}: no existe en el contrato o no es un enum`)
    continue
  }
  const ddlValues = read()
  const missing = ddlValues.filter((value) => !contractValues.includes(value))
  const extra = contractValues.filter((value) => !ddlValues.includes(value))
  if (missing.length || extra.length) {
    problems.push(
      `${schemaName} ≠ ${source}` +
        (missing.length ? `; faltan en el contrato: ${missing.join(', ')}` : '') +
        (extra.length ? `; sobran en el contrato: ${extra.join(', ')}` : ''),
    )
  } else {
    console.log(`✓ ${schemaName} = ${source} (${ddlValues.length} valores)`)
  }
}

if (problems.length) {
  console.error(`\n✗ El contrato tiene ${problems.length} problema(s):`)
  for (const problem of problems) console.error(`  - ${problem}`)
  process.exit(1)
}

console.log(`\n✓ ${operations} operaciones declaran 401, 403 y 404; los enums coinciden con el DDL.`)
