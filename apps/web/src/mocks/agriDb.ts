/**
 * Datos y reglas de la simulación agrícola con la forma de docs/openapi/agriculture.v1.json.
 * Solo para Vitest y Playwright (modo `all`). Reproduce las reglas de la API en memoria
 * que usa el frontend: recursos `{ id, version, data }`, unidades de medida por id,
 * borrador + confirmación de cosechas y ventas, ETag/If-Match, Idempotency-Key y
 * Problem Details. Simplificación: un farm_manager ve todas las fincas.
 *
 * Datos sembrados (mismos nombres que la demostración anterior):
 * - org-1 "Finca Los Pinos": finca, dos unidades, plátano y aguacate, ciclo activo con una
 *   cosecha confirmada (13 qq, 12 comercializables), fertilizante, un costo y dos compradores.
 * - org-2 "Cooperativa del Valle": ciclo de papa en cosecha sin cosechas y un costo.
 * - `localStorage["everfield.datos"] = "vacio"` crea organizaciones vacías, como la API real.
 */
import type {
  ActivityData,
  AgriculturalReport,
  Buyer,
  CostData,
  Crop,
  CycleEvent,
  CyclePlan,
  CycleResponse,
  Farm,
  FieldActivity,
  Harvest,
  HarvestData,
  Indicator,
  InventoryItem,
  Measurement,
  ProductionUnit,
  Resource,
  Sale,
  SaleData,
  StockBalance,
  StockLocation,
  StockMovement,
  Trade,
} from './types.ts'

export type Outcome =
  | { ok: true; status: number; body: unknown; etag?: string }
  | { ok: false; status: number; problem: Record<string, unknown> }

export const EMPTY_DATA_KEY = 'everfield.datos'

interface CycleRow {
  id: string
  version: number
  data: CyclePlan
  events: CycleEvent[]
}

interface CostRow {
  id: string
  state: string
  data: CostData
}

interface Balance extends Omit<StockBalance, 'available'> {
  available: number
}

export interface Tenant {
  measurements: Measurement[]
  farms: Resource<Farm>[]
  units: (Resource<ProductionUnit> & { farmId: string })[]
  crops: Resource<Crop>[]
  cycles: CycleRow[]
  items: Resource<InventoryItem>[]
  locations: Resource<StockLocation>[]
  balances: Balance[]
  movements: StockMovement[]
  harvests: Trade<Harvest>[]
  buyers: Resource<Buyer>[]
  sales: Trade<Sale>[]
  activities: FieldActivity[]
  costs: CostRow[]
  receipts: Map<string, Outcome>
  confirmations: Map<string, string>
  initialSupplies: { itemId: string; amount: number }[]
}

// ---------------------------------------------------------------------------
// Utilidades

const MEASURES: [code: string, name: string, dimension: string, numerator: number | null, denominator: number | null][] = [
  ['m2', 'Metro cuadrado', 'area', 1, 1],
  ['ha', 'Hectárea', 'area', 10000, 1],
  ['tarea_do', 'Tarea dominicana', 'area', 62886, 100],
  ['kg', 'Kilogramo', 'masa', 1, 1],
  ['lb', 'Libra', 'masa', 45359237, 100000000],
  ['quintal_do', 'Quintal dominicano', 'masa', 45359237, 1000000],
  ['l', 'Litro', 'volumen', 1, 1],
  ['unidad', 'Unidad', 'conteo', 1, 1],
  ['saco', 'Saco', 'conteo', null, null],
]

export const um = (code: string) => `um-${code}`

let counter = 0
export function newUuid(prefix: string): string {
  counter += 1
  return `${prefix}-${Date.now().toString(36)}${counter.toString(36)}`
}

const now = () => new Date().toISOString()
const num = (value: unknown): number | null => {
  const parsed = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN
  return Number.isFinite(parsed) ? parsed : null
}
const round4 = (value: number) => Math.round(value * 10_000) / 10_000
const blank = (value: unknown) => typeof value !== 'string' || !value.trim()
const validCode = (value: unknown) => typeof value === 'string' && /^[a-z0-9_]+$/.test(value)

export const ok = (status: number, body: unknown, etag?: string): Outcome => ({ ok: true, status, body, etag })
export const fail = (status: number, problem: Record<string, unknown> = {}): Outcome => ({ ok: false, status, problem })
export const invalid = (field: string, message: string): Outcome => fail(400, { errors: { [field]: [message] } })
const conflict = (detail = 'El registro cambió. Consulta la versión actual.') => fail(409, { detail })
const codeConflict = () => conflict('Ya existe un registro con ese código.')
const missing = () => fail(404)

function measure(t: Tenant, id: string | null | undefined) {
  return t.measurements.find((row) => row.id === id) ?? null
}

function measureCode(t: Tenant, id: string): string {
  return measure(t, id)?.code ?? id
}

// ---------------------------------------------------------------------------
// Semillas

function baseTenant(): Tenant {
  return {
    measurements: MEASURES.map(([code, name, dimension, numerator, denominator]) => ({ id: um(code), code, name, dimension, numerator, denominator })),
    farms: [],
    units: [],
    crops: [],
    cycles: [],
    items: [],
    locations: [],
    balances: [],
    movements: [],
    harvests: [],
    buyers: [],
    sales: [],
    activities: [],
    costs: [],
    receipts: new Map(),
    confirmations: new Map(),
    initialSupplies: [],
  }
}

/** Organización recién creada en la API: unidades de medida y tres insumos de prueba. */
function emptyTenant(): Tenant {
  const t = baseTenant()
  const supplies: [string, string, string, number][] = [
    ['demo_abono', 'Abono de prueba', 'kg', 100],
    ['demo_agua', 'Agua de prueba', 'l', 500],
    ['demo_bandeja', 'Bandeja de prueba', 'unidad', 20],
  ]
  for (const [sku, name, unit, amount] of supplies) {
    const id = `item-${sku}`
    t.items.push({ id, version: 1, data: { sku, name, type: 'insumo', category: 'demo', unitId: um(unit), active: true } })
    t.initialSupplies.push({ itemId: id, amount })
  }
  return t
}

function activeEvents(actor: string, at: string, final = 'activo'): CycleEvent[] {
  const events: CycleEvent[] = [
    { version: 1, previous: null, target: 'borrador', actorId: actor, reason: null, at },
    { version: 2, previous: 'borrador', target: 'planificado', actorId: actor, reason: null, at },
    { version: 3, previous: 'planificado', target: 'activo', actorId: actor, reason: null, at },
  ]
  if (final === 'en_cosecha') events.push({ version: 4, previous: 'activo', target: 'en_cosecha', actorId: actor, reason: null, at })
  return events
}

function orgOne(): Tenant {
  const t = baseTenant()
  const tareas = (value: number) => ({ value, unitId: um('tarea_do') })
  t.farms.push({ id: 'farm-los-pinos', version: 1, data: { name: 'Los Pinos', locality: 'Jarabacoa', responsibleUserId: 'user-1', area: tareas(40), active: true } })
  t.units.push(
    { id: 'pu-parcela-norte', farmId: 'farm-los-pinos', version: 1, data: { code: 'parcela_norte', name: 'Parcela Norte', unitClass: 'fisica', type: 'parcela', area: tareas(25), active: true } },
    { id: 'pu-vivero', farmId: 'farm-los-pinos', version: 1, data: { code: 'vivero', name: 'Vivero', unitClass: 'logica', type: 'vivero', area: null, active: true } },
  )
  t.crops.push(
    { id: 'crop-platano', version: 1, data: { code: 'platano', name: 'Plátano', productionUnitId: um('quintal_do'), active: true } },
    { id: 'crop-aguacate', version: 1, data: { code: 'aguacate', name: 'Aguacate', productionUnitId: um('unidad'), active: true } },
  )
  t.cycles.push({
    id: 'cycle-platano-2026',
    version: 3,
    data: {
      code: 'platano_2026',
      name: 'Plátano 2026',
      expectsHarvest: true,
      plannedStart: '2026-03-01',
      plannedEnd: null,
      notes: null,
      units: [
        {
          unitId: 'pu-parcela-norte',
          crops: [{ cropId: 'crop-platano', area: tareas(25), establishmentDate: '2026-03-01', method: 'trasplante', estimatedHarvestDate: '2026-11-30' }],
        },
      ],
    },
    events: activeEvents('user-1', '2026-03-01T13:00:00Z'),
  })
  t.items.push(
    { id: 'item-platano', version: 1, data: { sku: 'prod_platano', name: 'Plátano barahonero', type: 'producto_agricola', category: 'cosecha', unitId: um('quintal_do'), cropId: 'crop-platano', active: true } },
    { id: 'item-fertilizante', version: 1, data: { sku: 'fert_151515', name: 'Fertilizante 15-15-15', type: 'insumo', category: 'fertilizante', unitId: um('saco'), active: true } },
  )
  t.locations.push({ id: 'loc-los-pinos', version: 1, data: { farmId: 'farm-los-pinos', code: 'principal_los_pinos', name: 'Principal', active: true } })
  t.balances.push(
    { id: 'bal-platano-1', itemId: 'item-platano', locationId: 'loc-los-pinos', farmId: 'farm-los-pinos', unitId: um('quintal_do'), lotId: 'lot-1', lotCode: 'cos_20261120_a', cycleId: 'cycle-platano-2026', available: 12 },
    { id: 'bal-fertilizante', itemId: 'item-fertilizante', locationId: 'loc-los-pinos', farmId: 'farm-los-pinos', unitId: um('saco'), lotId: null, lotCode: null, cycleId: null, available: 18 },
  )
  t.movements.push(
    { id: 'mov-fert-inicial', balanceId: 'bal-fertilizante', type: 'entrada', delta: 20, unitId: um('saco'), before: 0, after: 20, actorId: 'user-1', at: '2026-03-01T13:00:00Z', reason: 'Saldo inicial', originId: 'farm-los-pinos' },
    { id: 'mov-consumo-1', balanceId: 'bal-fertilizante', type: 'consumo', delta: -2, unitId: um('saco'), before: 20, after: 18, actorId: 'user-1', at: '2026-04-10T13:00:00Z', reason: 'Confirmación de labor', originId: 'activity-1' },
    { id: 'mov-cosecha-1', balanceId: 'bal-platano-1', type: 'entrada_cosecha', delta: 12, unitId: um('quintal_do'), before: 0, after: 12, actorId: 'user-1', at: '2026-11-20T15:00:00Z', reason: 'Cosecha confirmada', originId: 'lot-1' },
  )
  t.harvests.push({
    id: 'harvest-1',
    version: 2,
    state: 'confirmado',
    data: {
      farmId: 'farm-los-pinos',
      harvestData: {
        cycleId: 'cycle-platano-2026',
        unitId: 'pu-parcela-norte',
        cropId: 'crop-platano',
        type: 'parcial',
        date: '2026-11-20T15:00:00Z',
        responsibleUserId: 'user-1',
        total: { value: 13, unitId: um('quintal_do') },
        lots: [{ code: 'cos_20261120_a', itemId: 'item-platano', locationId: 'loc-los-pinos', produced: 13, marketable: 12, rejected: 0, waste: 1, reason: 'Golpes', disposition: 'descartado' }],
      },
      lines: [{ lotId: 'lot-1', balanceId: 'bal-platano-1', movementId: 'mov-cosecha-1' }],
    },
    history: [
      { state: 'borrador', actorId: 'user-1', at: '2026-11-20T15:00:00Z', reason: null },
      { state: 'confirmado', actorId: 'user-1', at: '2026-11-20T15:00:00Z', reason: null },
    ],
  })
  t.activities.push({
    id: 'activity-1',
    version: 2,
    data: {
      unitId: 'pu-parcela-norte',
      cycleId: 'cycle-platano-2026',
      type: 'fertilizacion',
      responsibleUserId: 'user-1',
      state: 'confirmado',
      actualStart: '2026-04-10T13:00:00Z',
      inputs: [{ id: 'in-1', itemId: 'bal-fertilizante', quantity: { value: 2, unitId: um('saco') } }],
      workers: [],
      notes: null,
    },
    history: [
      { version: 1, actorId: 'user-1', state: 'completado', at: '2026-04-10T13:00:00Z' },
      { version: 2, actorId: 'user-1', state: 'confirmado', at: '2026-04-10T13:00:00Z' },
    ],
    consumptions: [{ inputId: 'in-1', movementId: 'mov-consumo-1', itemId: 'bal-fertilizante', quantity: { value: 2, unitId: um('saco') } }],
  })
  // RD$ 3,700 en tres categorías (las de OperationalCosts del backend).
  const cost = (id: string, category: string, amount: number) =>
    t.costs.push({ id, state: 'confirmado', data: { category, amount, currency: 'DOP', date: '2026-04-10T13:00:00Z', responsibleUserId: 'user-1', source: 'factura', cycleId: 'cycle-platano-2026' } })
  cost('cost-1', 'insumo', 2000)
  cost('cost-1b', 'mano_obra', 1200)
  cost('cost-1c', 'maquinaria', 500)
  t.buyers.push(
    { id: 'buyer-mercado', version: 1, data: { code: 'mercado_jarabacoa', name: 'Mercado de Jarabacoa', type: 'minorista', active: true } },
    { id: 'buyer-valle', version: 1, data: { code: 'comercial_valle', name: 'Comercial El Valle', type: 'mayorista', active: true } },
  )
  return t
}

function orgTwo(): Tenant {
  const t = baseTenant()
  t.farms.push({ id: 'farm-el-valle', version: 1, data: { name: 'El Valle', locality: 'Constanza', responsibleUserId: 'user-3', area: null, active: true } })
  t.units.push({ id: 'pu-lote-a', farmId: 'farm-el-valle', version: 1, data: { code: 'lote_a', name: 'Lote A', unitClass: 'fisica', type: 'parcela', area: null, active: true } })
  t.crops.push({ id: 'crop-papa', version: 1, data: { code: 'papa', name: 'Papa', productionUnitId: um('quintal_do'), active: true } })
  t.cycles.push({
    id: 'cycle-papa-2026',
    version: 4,
    data: {
      code: 'papa_invierno_2026',
      name: 'Papa invierno 2026',
      expectsHarvest: true,
      plannedStart: '2026-09-01',
      units: [{ unitId: 'pu-lote-a', crops: [{ cropId: 'crop-papa', fraction: 1, establishmentDate: '2026-09-01', method: 'siembra_directa', estimatedHarvestDate: '2026-12-20' }] }],
    },
    events: activeEvents('user-3', '2026-09-01T13:00:00Z', 'en_cosecha'),
  })
  t.items.push({ id: 'item-papa', version: 1, data: { sku: 'prod_papa', name: 'Papa', type: 'producto_agricola', category: 'cosecha', unitId: um('quintal_do'), cropId: 'crop-papa', active: true } })
  t.locations.push({ id: 'loc-el-valle', version: 1, data: { farmId: 'farm-el-valle', code: 'principal_el_valle', name: 'Principal', active: true } })
  t.costs.push({ id: 'cost-2', state: 'confirmado', data: { category: 'mano_obra', amount: 2000, currency: 'DOP', date: '2026-09-15T13:00:00Z', responsibleUserId: 'user-3', source: 'nomina', cycleId: 'cycle-papa-2026' } })
  t.buyers.push({ id: 'buyer-coop', version: 1, data: { code: 'coop_constanza', name: 'Cooperativa de Constanza', type: 'cooperativa', active: true } })
  return t
}

let tenants = new Map<string, Tenant>()

function wantsEmpty(): boolean {
  try {
    return globalThis.localStorage?.getItem(EMPTY_DATA_KEY) === 'vacio'
  } catch {
    return false
  }
}

export function tenant(organizationId: string): Tenant {
  let t = tenants.get(organizationId)
  if (!t) {
    t = wantsEmpty() ? emptyTenant() : organizationId === 'org-1' ? orgOne() : organizationId === 'org-2' ? orgTwo() : emptyTenant()
    tenants.set(organizationId, t)
  }
  return t
}

export function resetAgriDb(options: { empty?: string[] } = {}): void {
  tenants = new Map()
  for (const organizationId of options.empty ?? []) tenants.set(organizationId, emptyTenant())
}

// ---------------------------------------------------------------------------
// Idempotencia y concurrencia

export function idempotent(t: Tenant, operation: string, key: string | null, run: () => Outcome): Outcome {
  if (!key || key.length < 8 || key.length > 255 || /[\s,]/.test(key)) {
    return invalid('Idempotency-Key', 'Envía una clave única de 8 a 255 caracteres, por ejemplo un UUID.')
  }
  const stored = t.receipts.get(`${operation}:${key}`)
  if (stored) return stored
  const result = run()
  if (result.ok) t.receipts.set(`${operation}:${key}`, result)
  return result
}

/** If-Match obligatorio: 428 si falta y 412 si no coincide con la versión. */
export function checkVersion(ifMatch: string | null, version: number): Outcome | null {
  if (!ifMatch) return fail(428, { detail: 'Se requiere If-Match.' })
  return ifMatch === `"${version}"` ? null : fail(412, { detail: 'La versión cambió. Vuelve a consultar el recurso.' })
}

// ---------------------------------------------------------------------------
// Estructura

export function setupProgress(t: Tenant) {
  const farms = new Set(t.farms.filter((farm) => farm.data.active !== false).map((farm) => farm.id))
  const missingSteps: string[] = []
  if (farms.size === 0) missingSteps.push('farm')
  if (!t.units.some((unit) => farms.has(unit.farmId) && unit.data.active !== false)) missingSteps.push('productionUnit')
  if (!t.crops.some((crop) => crop.data.active !== false)) missingSteps.push('crop')
  return { status: missingSteps.length ? 'borrador' : 'completado', missingSteps, canRegisterActivities: missingSteps.length === 0 }
}

function validArea(t: Tenant, area: { value?: unknown; unitId?: string } | null | undefined): boolean {
  if (!area) return true
  return (num(area.value) ?? 0) > 0 && measure(t, area.unitId)?.dimension === 'area'
}

function seedStock(t: Tenant, farmId: string, actor: string) {
  const locationId = newUuid('loc')
  t.locations.push({ id: locationId, version: 1, data: { farmId, code: `demo_${farmId}`, name: 'Principal', active: true } })
  for (const supply of t.initialSupplies) {
    const item = t.items.find((row) => row.id === supply.itemId)
    if (!item) continue
    const balance: Balance = { id: newUuid('bal'), itemId: item.id, locationId, farmId, unitId: item.data.unitId, lotId: null, lotCode: null, cycleId: null, available: supply.amount }
    t.balances.push(balance)
    t.movements.push({ id: newUuid('mov'), balanceId: balance.id, type: 'entrada', delta: supply.amount, unitId: item.data.unitId, before: 0, after: supply.amount, actorId: actor, at: now(), reason: 'Saldo inicial de prueba', originId: farmId })
  }
}

export function createFarm(t: Tenant, body: Partial<Farm> | null, actor: string): Outcome {
  if (!body || blank(body.name)) return invalid('name', 'Indica el nombre de la finca.')
  if (blank(body.locality)) return invalid('locality', 'Indica la localidad.')
  if (blank(body.responsibleUserId)) return invalid('responsibleUserId', 'Selecciona un miembro activo de la organización.')
  if (!validArea(t, body.area)) return invalid('area', 'Indica una superficie positiva con su unidad de área.')
  const row: Resource<Farm> = {
    id: newUuid('farm'),
    version: 1,
    data: { name: body.name!.trim(), locality: body.locality!.trim(), responsibleUserId: body.responsibleUserId!, area: body.area ?? null, active: true },
  }
  t.farms.push(row)
  seedStock(t, row.id, actor)
  return ok(201, row)
}

export function createUnit(t: Tenant, farmId: string, body: Partial<ProductionUnit> | null): Outcome {
  if (!t.farms.some((farm) => farm.id === farmId)) return missing()
  if (!body || blank(body.name)) return invalid('name', 'Indica el nombre de la unidad.')
  if (!validCode(body.code)) return invalid('code', 'Usa minúsculas, números y guion bajo.')
  if (body.unitClass !== 'fisica' && body.unitClass !== 'logica') return invalid('unitClass', 'Usa fisica o logica.')
  if (blank(body.type)) return invalid('type', 'Indica el tipo de unidad.')
  if (!validArea(t, body.area)) return invalid('area', 'Indica una superficie positiva con su unidad de área.')
  if (t.units.some((unit) => unit.farmId === farmId && unit.data.code === body.code)) return codeConflict()
  const row = {
    id: newUuid('pu'),
    farmId,
    version: 1,
    data: { code: body.code!, name: body.name!.trim(), unitClass: body.unitClass, type: body.type!.trim(), parentId: null, area: body.area ?? null, active: true },
  }
  t.units.push(row)
  const { farmId: _farm, ...resource } = row
  void _farm
  return ok(201, resource)
}

export function createCrop(t: Tenant, body: Partial<Crop> | null): Outcome {
  if (!body || blank(body.name)) return invalid('name', 'Indica el nombre del cultivo.')
  if (!validCode(body.code)) return invalid('code', 'Usa minúsculas, números y guion bajo.')
  const unit = measure(t, body.productionUnitId)
  if (!unit) return missing()
  if (unit.dimension === 'area') return invalid('productionUnitId', 'Usa una unidad de producción.')
  if (t.crops.some((crop) => crop.data.code === body.code)) return codeConflict()
  const row: Resource<Crop> = { id: newUuid('crop'), version: 1, data: { code: body.code!, name: body.name!.trim(), productionUnitId: body.productionUnitId!, active: true } }
  t.crops.push(row)
  return ok(201, row)
}

const OPEN = new Set(['activo', 'en_cosecha'])

export function cycleState(cycle: CycleRow): string {
  return cycle.events[cycle.events.length - 1]!.target
}

function destinations(cycle: CycleRow): string[] {
  const state = cycleState(cycle)
  const harvest = cycle.data.expectsHarvest !== false
  switch (state) {
    case 'borrador':
      return ['planificado', 'cancelado']
    case 'planificado':
      return ['borrador', 'programado', 'activo', 'cancelado']
    case 'programado':
      return ['planificado', 'activo', 'cancelado']
    case 'activo':
      return harvest ? ['en_cosecha', 'cosechado', 'suspendido', 'cancelado'] : ['suspendido', 'cerrado', 'cancelado']
    case 'en_cosecha':
      return ['cosechado', 'suspendido', 'cancelado']
    case 'cosechado':
      return ['cerrado']
    case 'suspendido':
      return harvest ? ['activo', 'en_cosecha', 'cancelado'] : ['activo', 'cancelado']
    case 'cerrado':
      return ['archivado', 'activo']
    default:
      return []
  }
}

export function cycleResponse(cycle: CycleRow): CycleResponse {
  return { id: cycle.id, version: cycle.version, data: cycle.data, state: cycleState(cycle), allowedTransitions: destinations(cycle) }
}

export function createCycle(t: Tenant, body: Partial<CyclePlan> | null, actor: string): Outcome {
  if (!body || blank(body.name)) return invalid('name', 'Indica el nombre del ciclo.')
  if (!validCode(body.code)) return invalid('code', 'Usa minúsculas, números y guion bajo.')
  if (!Array.isArray(body.units) || body.units.length === 0) return invalid('units', 'Selecciona al menos una unidad.')
  for (const link of body.units) {
    if (!t.units.some((unit) => unit.id === link.unitId)) return missing()
    for (const planting of link.crops ?? []) if (!t.crops.some((crop) => crop.id === planting.cropId)) return missing()
  }
  if (t.cycles.some((cycle) => cycle.data.code === body.code)) return conflict('No se pudo guardar el ciclo con ese código.')
  const row: CycleRow = {
    id: newUuid('cycle'),
    version: 1,
    data: { code: body.code!, name: body.name!.trim(), units: body.units, expectsHarvest: body.expectsHarvest ?? true, plannedStart: body.plannedStart ?? null, plannedEnd: body.plannedEnd ?? null, notes: body.notes ?? null },
    events: [{ version: 1, previous: null, target: 'borrador', actorId: actor, reason: null, at: now() }],
  }
  t.cycles.push(row)
  return ok(201, cycleResponse(row))
}

export function transitionCycle(t: Tenant, cycleId: string, body: { version?: unknown; target?: string; reason?: string | null } | null, actor: string): Outcome {
  const cycle = t.cycles.find((row) => row.id === cycleId)
  if (!cycle) return missing()
  if (num(body?.version) !== cycle.version) return conflict()
  const target = body?.target ?? ''
  if (!destinations(cycle).includes(target)) return conflict('El estado actual no permite esa transición.')
  if ((target === 'suspendido' || target === 'cancelado') && blank(body?.reason)) return invalid('reason', 'Indica un motivo nuevo para este cambio.')
  if (target === 'activo' || target === 'en_cosecha') {
    for (const [i, link] of cycle.data.units.entries()) {
      if (link.crops.length === 0) return invalid(`units[${i}].crops`, 'Indica los cultivos de la unidad.')
      for (const [j, planting] of link.crops.entries()) {
        const key = `units[${i}].crops[${j}]`
        if (!planting.establishmentDate) return invalid(`${key}.establishmentDate`, 'Indica la fecha de establecimiento.')
        if (blank(planting.method)) return invalid(`${key}.method`, 'Indica el método de establecimiento.')
        if (cycle.data.expectsHarvest !== false && !planting.estimatedHarvestDate) return invalid(`${key}.estimatedHarvestDate`, 'Indica una fecha de cosecha válida.')
      }
    }
  }
  cycle.version += 1
  cycle.events.push({ version: cycle.version, previous: cycleState(cycle), target, actorId: actor, reason: body?.reason?.trim() || null, at: now() })
  return ok(200, cycleResponse(cycle))
}

// ---------------------------------------------------------------------------
// Inventario

function itemOf(t: Tenant, id: string) {
  return t.items.find((row) => row.id === id) ?? null
}

export function publicBalance(balance: Balance): StockBalance {
  return { ...balance, available: round4(balance.available) }
}

export function createItem(t: Tenant, body: Partial<InventoryItem> | null): Outcome {
  if (!body || blank(body.sku) || blank(body.name) || blank(body.category) || !['insumo', 'producto_agricola', 'doble_proposito'].includes(body.type ?? '')) {
    return invalid('item', 'Indica SKU, nombre, categoría y tipo válido.')
  }
  if (t.items.some((row) => row.data.sku.trim().toLowerCase() === body.sku!.trim().toLowerCase())) return codeConflict()
  const unit = measure(t, body.unitId)
  if (!unit || unit.dimension === 'area') return invalid('unitId', 'Selecciona una unidad de inventario válida.')
  if (body.cropId && !t.crops.some((crop) => crop.id === body.cropId)) return missing()
  const row: Resource<InventoryItem> = {
    id: newUuid('item'),
    version: 1,
    data: { sku: body.sku!, name: body.name!, type: body.type!, category: body.category!, unitId: body.unitId!, cropId: body.cropId ?? null, active: true },
  }
  t.items.push(row)
  return ok(201, row, '"1"')
}

function destination(t: Tenant, pending: Balance[], itemId: string, locationId: string, lotId: string | null, lotCode: string | null, cycleId: string | null): Balance {
  const matches = (b: Balance) => b.itemId === itemId && b.locationId === locationId && b.lotId === lotId
  const found = pending.find(matches) ?? t.balances.find(matches)
  if (found) return found
  const location = t.locations.find((row) => row.id === locationId)!
  const created: Balance = { id: newUuid('bal'), itemId, locationId, farmId: location.data.farmId, unitId: itemOf(t, itemId)!.data.unitId, lotId, lotCode, cycleId, available: 0 }
  pending.push(created)
  return created
}

/** Lote de movimientos: o se aplican todos o ninguno (409 sin efectos). */
class StockBatch {
  readonly movements: StockMovement[] = []
  private readonly next = new Map<string, number>()
  private readonly created: Balance[] = []
  private readonly t: Tenant
  private readonly actor: string
  constructor(t: Tenant, actor: string) {
    this.t = t
    this.actor = actor
  }

  destination(itemId: string, locationId: string, lotId: string | null, lotCode: string | null, cycleId: string | null) {
    return destination(this.t, this.created, itemId, locationId, lotId, lotCode, cycleId)
  }

  move(balance: Balance, delta: number, type: string, reason: string, originId: string): Outcome | null {
    const before = this.next.get(balance.id) ?? balance.available
    const after = round4(before + delta)
    if (after < 0) {
      return fail(409, {
        detail: 'Existencias insuficientes para la operación.',
        itemId: balance.id,
        balanceId: balance.id,
        available: { value: round4(balance.available), unitId: balance.unitId },
        shortage: { value: round4(-after), unitId: balance.unitId },
      })
    }
    this.next.set(balance.id, after)
    this.movements.push({ id: newUuid('mov'), balanceId: balance.id, type, delta: round4(delta), unitId: balance.unitId, before, after, actorId: this.actor, at: now(), reason, originId })
    return null
  }

  commit() {
    for (const balance of this.created) if (!this.t.balances.includes(balance)) this.t.balances.push(balance)
    for (const [id, available] of this.next) {
      const balance = this.t.balances.find((row) => row.id === id) ?? this.created.find((row) => row.id === id)
      if (balance) balance.available = available
    }
    this.t.movements.push(...this.movements)
  }
}

// ---------------------------------------------------------------------------
// Cosechas

function record<T>(previous: Trade<T> | null, data: T, state: string, actor: string, reason: string | null = null): Trade<T> {
  return {
    id: previous?.id ?? newUuid(state === 'borrador' ? 'draft' : 'trade'),
    version: (previous?.version ?? 0) + 1,
    state,
    data,
    history: [...(previous?.history ?? []), { state, actorId: actor, at: now(), reason }],
  }
}

function validateHarvest(t: Tenant, input: Partial<HarvestData> | null): Outcome | HarvestData {
  if (!input) return invalid('harvest', 'Indica los datos de la cosecha.')
  const unit = t.units.find((row) => row.id === input.unitId)
  const cycle = t.cycles.find((row) => row.id === input.cycleId)
  if (!unit || !cycle || !cycle.data.units.some((link) => link.unitId === input.unitId)) return missing()
  if (!OPEN.has(cycleState(cycle))) return conflict('La unidad y el ciclo deben estar habilitados para cosechar.')
  if (!['parcial', 'final'].includes(input.type ?? '') || blank(input.responsibleUserId) || !input.date || input.date > now()) {
    return invalid('harvest', 'Indica tipo, fecha de cosecha y responsable activo.')
  }
  const plantings = cycle.data.units.find((link) => link.unitId === input.unitId)!.crops
  const choices = plantings.filter((planting) => !input.cropId || planting.cropId === input.cropId)
  if (choices.length !== 1) return invalid('cropId', 'Selecciona el cultivo y, si corresponde, la variedad de la asignación.')
  const cropId = choices[0]!.cropId
  const total = num(input.total?.value)
  if (!total || total <= 0 || !Array.isArray(input.lots) || input.lots.length === 0) return invalid('total', 'Indica la producción, una unidad compatible y los lotes.')
  let produced = 0
  for (const [i, lot] of input.lots.entries()) {
    const field = `lots[${i}]`
    const p = num(lot.produced)
    const m = num(lot.marketable)
    const r = num(lot.rejected ?? 0)
    const w = num(lot.waste ?? 0)
    if (blank(lot.code) || p === null || p <= 0 || m === null || r === null || w === null || m < 0 || r < 0 || w < 0 || round4(m + r + w) !== round4(p)) {
      return invalid(field, 'Indica un código único y cantidades que sumen lo producido.')
    }
    if ((r > 0 || w > 0) && (blank(lot.reason) || !['descartado', 'compost', 'alimento_animal', 'reprocesado', 'autoconsumo', 'otro'].includes(lot.disposition ?? ''))) {
      return invalid(field, 'Indica la causa y disposición del rechazo o merma.')
    }
    const item = itemOf(t, lot.itemId)
    const location = t.locations.find((row) => row.id === lot.locationId)
    if (!item || !location || location.data.farmId !== unit.farmId) return missing()
    if (item.data.type === 'insumo' || item.data.cropId !== cropId) return invalid(field, 'El producto debe corresponder al cultivo y la ubicación debe estar activa.')
    produced += p
  }
  if (round4(produced) !== round4(total)) return invalid('total', 'La suma de lotes difiere de la producción.')
  return { ...(input as HarvestData), cropId }
}

export function createHarvest(t: Tenant, body: Partial<HarvestData> | null, actor: string): Outcome {
  const valid = validateHarvest(t, body)
  if ('ok' in valid) return valid
  const unit = t.units.find((row) => row.id === valid.unitId)!
  const row = record<Harvest>(null, { farmId: unit.farmId, harvestData: valid, lines: valid.lots.map(() => ({ lotId: newUuid('lot'), balanceId: null, movementId: null })) }, 'borrador', actor)
  t.harvests.push(row)
  return ok(201, row, `"${row.version}"`)
}

export function confirmHarvest(t: Tenant, id: string, ifMatch: string | null, actor: string): Outcome {
  const index = t.harvests.findIndex((row) => row.id === id)
  const row = t.harvests[index]
  if (!row) return missing()
  const version = checkVersion(ifMatch, row.version)
  if (version) return version
  if (row.state !== 'borrador') return conflict('La cosecha no está en borrador.')
  const input = row.data.harvestData
  const batch = new StockBatch(t, actor)
  const lines = row.data.lines.map((line, i) => {
    const lot = input.lots[i]!
    const marketable = num(lot.marketable) ?? 0
    if (marketable === 0) return line
    const balance = batch.destination(lot.itemId, lot.locationId, line.lotId, lot.code, input.cycleId)
    batch.move(balance, marketable, 'entrada_cosecha', 'Cosecha confirmada', line.lotId)
    return { ...line, balanceId: balance.id, movementId: batch.movements[batch.movements.length - 1]!.id }
  })
  batch.commit()
  const confirmed = record(row, { ...row.data, lines }, 'confirmado', actor)
  t.harvests[index] = confirmed
  return ok(200, confirmed, `"${confirmed.version}"`)
}

// ---------------------------------------------------------------------------
// Ventas

export function createBuyer(t: Tenant, body: Partial<Buyer> | null): Outcome {
  const types = ['individual', 'mayorista', 'minorista', 'cooperativa', 'agroindustria', 'exportador', 'otro']
  if (!body || blank(body.name) || blank(body.code) || !types.includes(body.type ?? 'individual')) return invalid('buyer', 'Indica código, nombre y tipo de comprador válidos.')
  if (t.buyers.some((row) => row.data.code.toLowerCase() === body.code!.toLowerCase())) return codeConflict()
  const row: Resource<Buyer> = { id: newUuid('buyer'), version: 1, data: { code: body.code!, name: body.name!, type: body.type ?? 'individual', active: true } }
  t.buyers.push(row)
  return ok(201, row, '"1"')
}

export function createSale(t: Tenant, body: Partial<SaleData> | null, actor: string): Outcome {
  if (!body) return invalid('sale', 'Indica responsable, moneda, fecha y al menos una línea.')
  const buyer = t.buyers.find((row) => row.id === body.buyerId)
  if (!buyer) return missing()
  if (buyer.data.active === false) return conflict('El comprador está inactivo.')
  if (blank(body.responsibleUserId) || !/^[A-Z]{3}$/.test(body.currency ?? '') || !body.date || body.date > now() || !Array.isArray(body.lines) || body.lines.length === 0) {
    return invalid('sale', 'Indica responsable, moneda, fecha y al menos una línea.')
  }
  let subtotal = 0
  const details = []
  for (const [i, line] of body.lines.entries()) {
    const quantity = num(line.quantity)
    const price = num(line.unitPrice)
    const discount = num(line.discount ?? 0) ?? 0
    if (!quantity || quantity <= 0 || price === null || price < 0) return invalid(`lines[${i}]`, 'Indica saldo, cantidad, precio y descuento válidos.')
    const balance = t.balances.find((row) => row.id === line.balanceId)
    if (!balance) return missing()
    const item = itemOf(t, balance.itemId)!
    if (item.data.type === 'insumo') return conflict('El saldo debe corresponder a un producto y una ubicación activos.')
    const amount = round4(quantity * price) - discount
    subtotal += amount
    details.push({ id: newUuid('detail'), itemId: balance.itemId, unitId: balance.unitId, lotId: balance.lotId, cycleId: balance.cycleId, subtotal: amount, movementId: null })
  }
  const discount = num(body.discount ?? 0) ?? 0
  const row = record<Sale>(null, { saleData: body as SaleData, details, total: round4(subtotal - discount), documentType: 'interno_no_fiscal' }, 'borrador', actor)
  t.sales.push(row)
  return ok(201, row, `"${row.version}"`)
}

export function confirmSale(t: Tenant, id: string, ifMatch: string | null, actor: string): Outcome {
  const index = t.sales.findIndex((row) => row.id === id)
  const row = t.sales[index]
  if (!row) return missing()
  const version = checkVersion(ifMatch, row.version)
  if (version) return version
  if (row.state !== 'borrador') return conflict('La venta no está en borrador.')
  const batch = new StockBatch(t, actor)
  const details = []
  for (const [i, line] of row.data.saleData.lines.entries()) {
    const balance = t.balances.find((b) => b.id === line.balanceId)!
    const failure = batch.move(balance, -(num(line.quantity) ?? 0), 'despacho_venta', 'Venta confirmada', row.data.details[i]!.id)
    if (failure) return failure
    details.push({ ...row.data.details[i]!, movementId: batch.movements[batch.movements.length - 1]!.id })
  }
  batch.commit()
  const confirmed = record(row, { ...row.data, details }, 'confirmado', actor)
  t.sales[index] = confirmed
  return ok(200, confirmed, `"${confirmed.version}"`)
}

// ---------------------------------------------------------------------------
// Labores

export function activitySupplies(t: Tenant, farmId: string) {
  return t.balances
    .filter((balance) => balance.farmId === farmId && ['insumo', 'doble_proposito'].includes(itemOf(t, balance.itemId)?.data.type ?? ''))
    .map((balance) => ({ id: balance.id, name: itemOf(t, balance.itemId)!.data.name, unitId: balance.unitId, available: round4(balance.available) }))
}

function validateActivity(t: Tenant, draft: Partial<ActivityData> | null): Outcome | null {
  if (!draft) return invalid('data', 'Indica los datos de la labor.')
  const unit = t.units.find((row) => row.id === draft.unitId)
  if (!unit) return missing()
  if (!['planificado', 'en_progreso', 'completado', 'cancelado'].includes(draft.state ?? '')) return invalid('state', 'La confirmación requiere una operación separada.')
  if (draft.state === 'cancelado') return null
  if (!setupProgress(t).canRegisterActivities) return conflict('Completa la configuración de finca, unidad y cultivo antes de registrar labores.')
  if (draft.cycleId) {
    const cycle = t.cycles.find((row) => row.id === draft.cycleId)
    if (!cycle || !cycle.data.units.some((link) => link.unitId === draft.unitId)) return missing()
    if (!OPEN.has(cycleState(cycle))) return conflict('El estado del ciclo no permite registrar esta labor.')
  }
  if (!['siembra', 'riego', 'fertilizacion', 'proteccion_cultivo', 'inspeccion', 'mantenimiento', 'cosecha', 'general'].includes(draft.type ?? '')) {
    return invalid('type', 'Selecciona un tipo de labor válido.')
  }
  if (blank(draft.responsibleUserId)) return invalid('responsibleUserId', 'Selecciona un responsable activo de la organización.')
  if (!draft.actualStart && !draft.plannedStart) return invalid('actualStart', 'Indica la fecha de la labor y el inicio real si ya se ejecutó.')
  const supplies = activitySupplies(t, unit.farmId)
  for (const [i, input] of (draft.inputs ?? []).entries()) {
    if ((num(input.quantity?.value) ?? 0) <= 0) return invalid(`inputs[${i}]`, 'Indica una cantidad positiva con hasta cuatro decimales.')
    if (!supplies.some((supply) => supply.id === input.itemId)) return missing()
  }
  return null
}

export function createActivity(t: Tenant, draft: Partial<ActivityData> | null, actor: string): Outcome {
  const error = validateActivity(t, draft)
  if (error) return error
  if (draft!.state === 'cancelado') return invalid('state', 'Solo se puede cancelar una labor existente.')
  const data = { ...(draft as ActivityData), inputs: (draft!.inputs ?? []).map((input) => ({ ...input, id: input.id ?? newUuid('in') })), workers: draft!.workers ?? [] }
  const row: FieldActivity = { id: newUuid('activity'), version: 1, data, history: [{ version: 1, actorId: actor, state: data.state, at: now() }], consumptions: [] }
  t.activities.push(row)
  return ok(201, row)
}

export function updateActivity(t: Tenant, id: string, body: { version?: unknown; data?: Partial<ActivityData> | null } | null, actor: string): Outcome {
  const index = t.activities.findIndex((row) => row.id === id)
  const row = t.activities[index]
  if (!row) return missing()
  if (num(body?.version) !== Number(row.version)) return conflict()
  if (row.data.state === 'confirmado' || row.data.state === 'cancelado') return conflict('La labor ya está confirmada o cancelada.')
  const error = validateActivity(t, body?.data ?? null)
  if (error) return error
  const version = Number(row.version) + 1
  const updated: FieldActivity = { ...row, version, data: body!.data as ActivityData, history: [...row.history, { version, actorId: actor, state: body!.data!.state!, at: now() }] }
  t.activities[index] = updated
  return ok(200, updated)
}

export function confirmActivity(t: Tenant, id: string, body: { version?: unknown; idempotencyKey?: string } | null, actor: string): Outcome {
  const index = t.activities.findIndex((row) => row.id === id)
  const row = t.activities[index]
  if (!row) return missing()
  if (!body?.idempotencyKey) return invalid('idempotencyKey', 'Indica una clave UUID para la confirmación.')
  const seen = t.confirmations.get(body.idempotencyKey)
  if (seen) return seen === id ? ok(200, row) : conflict('La clave ya pertenece a otra solicitud.')
  if (num(body.version) !== Number(row.version)) return conflict()
  if (row.data.state !== 'completado') return conflict('Primero completa la labor.')
  const batch = new StockBatch(t, actor)
  const consumptions = []
  for (const input of row.data.inputs ?? []) {
    const balance = t.balances.find((b) => b.id === input.itemId)
    if (!balance) return missing()
    const failure = batch.move(balance, -(num(input.quantity.value) ?? 0), 'consumo', 'Confirmación de labor', id)
    if (failure) return failure
    consumptions.push({ inputId: input.id!, movementId: batch.movements[batch.movements.length - 1]!.id, itemId: input.itemId, quantity: { value: num(input.quantity.value) ?? 0, unitId: balance.unitId } })
  }
  batch.commit()
  const version = Number(row.version) + 1
  const confirmed: FieldActivity = { ...row, version, data: { ...row.data, state: 'confirmado' }, history: [...row.history, { version, actorId: actor, state: 'confirmado', at: now() }], consumptions }
  t.activities[index] = confirmed
  t.confirmations.set(body.idempotencyKey, id)
  return ok(200, confirmed)
}

// ---------------------------------------------------------------------------
// Panel

export function dashboard(t: Tenant, organizationId: string, cycleId: string | null, admin: boolean): AgriculturalReport {
  const totals: Indicator[] = []
  const cycles = t.cycles.filter((cycle) => !cycleId || cycle.id === cycleId)
  const active = cycles.filter((cycle) => OPEN.has(cycleState(cycle)))
  totals.push({ code: 'activeCycles', value: active.length, unit: 'registros', formula: 'Ciclos activos o en cosecha al cierre', sourceIds: active.map((c) => c.id) })

  const harvests = t.harvests.filter((h) => h.state === 'confirmado' && (!cycleId || h.data.harvestData.cycleId === cycleId))
  if (harvests.length === 0) totals.push({ code: 'produced', value: null, unit: '', formula: 'Producción neta', sourceIds: [], missing: 'sin_cosecha_confirmada' })
  const byMeasure = new Map<string, typeof harvests>()
  for (const harvest of harvests) {
    const code = measureCode(t, harvest.data.harvestData.total.unitId)
    byMeasure.set(code, [...(byMeasure.get(code) ?? []), harvest])
  }
  for (const [code, rows] of byMeasure) {
    const lots = rows.flatMap((row) => row.data.harvestData.lots)
    const sum = (pick: (lot: (typeof lots)[number]) => unknown) => round4(lots.reduce((total, lot) => total + (num(pick(lot)) ?? 0), 0))
    const ids = rows.map((row) => row.id)
    totals.push({ code: 'produced', value: sum((lot) => lot.produced), unit: code, formula: 'Producción confirmada menos anulaciones', sourceIds: ids })
    totals.push({ code: 'marketable', value: sum((lot) => lot.marketable), unit: code, formula: 'Comercializable neto', sourceIds: ids })
  }

  const balances = t.balances.filter((b) => !cycleId || b.cycleId === cycleId)
  const byItem = new Map<string, Balance[]>()
  for (const balance of balances) byItem.set(balance.itemId, [...(byItem.get(balance.itemId) ?? []), balance])
  for (const [itemId, rows] of byItem) {
    totals.push({ code: 'closing', value: round4(rows.reduce((sum, row) => sum + row.available, 0)), unit: measureCode(t, rows[0]!.unitId), formula: 'Saldo inicial + entradas − salidas', sourceIds: rows.map((r) => r.id), itemId })
  }

  const costs = t.costs.filter((cost) => cost.state === 'confirmado' && (!cycleId || cost.data.cycleId === cycleId))
  totals.push(
    costs.length
      ? { code: 'cost', value: round4(costs.reduce((sum, cost) => sum + (num(cost.data.amount) ?? 0), 0)), unit: 'DOP', formula: 'Cargos menos reversiones', sourceIds: costs.map((c) => c.id) }
      : { code: 'cost', value: null, unit: 'DOP', formula: 'Cargos menos reversiones', sourceIds: [], missing: 'sin_costos_confirmados' },
  )
  const byCategory = new Map<string, typeof costs>()
  for (const row of costs) byCategory.set(row.data.category, [...(byCategory.get(row.data.category) ?? []), row])
  for (const [category, rows] of byCategory) {
    totals.push({ code: 'costByCategory', value: round4(rows.reduce((sum, row) => sum + (num(row.data.amount) ?? 0), 0)), unit: 'DOP', formula: 'Cargos menos reversiones', sourceIds: rows.map((r) => r.id), category })
  }
  for (const cycle of cycles) {
    const cycleCosts = t.costs.filter((cost) => cost.state === 'confirmado' && cost.data.cycleId === cycle.id)
    const cycleHarvests = t.harvests.filter((h) => h.state === 'confirmado' && h.data.harvestData.cycleId === cycle.id)
    const units = [...new Set(cycleHarvests.map((h) => measureCode(t, h.data.harvestData.total.unitId)))]
    const marketable = cycleHarvests.flatMap((h) => h.data.harvestData.lots).reduce((sum, lot) => sum + (num(lot.marketable) ?? 0), 0)
    const net = cycleCosts.reduce((sum, cost) => sum + (num(cost.data.amount) ?? 0), 0)
    const reason = cycleCosts.length === 0 ? 'sin_costos_confirmados' : units.length === 0 ? 'sin_cosecha_confirmada' : units.length > 1 ? 'requiere_conversion_unidades_mixtas' : marketable <= 0 ? 'sin_cantidad_comercializable' : null
    totals.push({
      code: 'costPerMarketableUnit',
      value: reason ? null : round4(net / marketable),
      unit: units.length === 1 ? `DOP/${units[0]}` : 'DOP',
      formula: 'Costo por unidad comercializable = costo neto del ciclo / cantidad comercializable',
      sourceIds: [...cycleCosts.map((c) => c.id), ...cycleHarvests.map((h) => h.id)],
      missing: reason,
      cycleId: cycle.id,
    })
  }
  if (admin) {
    const sales = t.sales.filter((sale) => sale.state === 'confirmado')
    const amounts = sales.flatMap((sale) => sale.data.details.filter((detail) => !cycleId || detail.cycleId === cycleId).map((detail) => num(detail.subtotal) ?? 0))
    totals.push(
      amounts.length
        ? { code: 'income', value: round4(amounts.reduce((sum, value) => sum + value, 0)), unit: 'DOP', formula: 'Ventas menos descuentos y cancelaciones', sourceIds: sales.map((s) => s.id) }
        : { code: 'income', value: null, unit: 'DOP', formula: 'Ventas menos descuentos y cancelaciones', sourceIds: [], missing: 'sin_ventas' },
    )
  }
  const today = new Date().toISOString().slice(0, 10)
  return {
    schemaVersion: '1.0',
    reportType: 'dashboard',
    organizationId,
    generatedAt: now(),
    timeZone: 'America/Santo_Domingo',
    filters: { from: null, to: today, farmId: null, unitId: null, cycleId, itemId: null, buyerId: null, currency: null },
    rows: [],
    totals,
    warnings: [],
    setup: setupProgress(t),
  }
}
