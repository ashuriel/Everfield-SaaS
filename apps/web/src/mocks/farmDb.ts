/**
 * Estado en memoria de las operaciones agrícolas simuladas y sus reglas (D9).
 * Se reinicia al recargar la página o con `resetFarmDb()` en las pruebas.
 */
import { divideScaled, fromScaled, multiplyScaled, toScaled } from './decimal.ts'
import { PROBLEM_TYPES, newId } from './http.ts'
import { unitLabel } from '../lib/format.ts'
import { DEMO_USER_NAMES, seedFarmData, type OrganizationSeed } from './seeds.ts'
import type {
  Cycle,
  CycleSummary,
  Dashboard,
  FieldActivity,
  FieldActivityCreateRequest,
  Harvest,
  HarvestCreateRequest,
  Indicator,
  InventoryItem,
  InventoryMovement,
  Sale,
  SaleCreateRequest,
  UnitCode,
} from './types.ts'

interface StoredResponse {
  status: number
  body: unknown
}

interface OrgState extends OrganizationSeed {
  /** Respuestas ya dadas por Idempotency-Key (deduplicación de escrituras). */
  idempotency: Map<string, StoredResponse>
  saleSequence: number
}

let state: Record<string, OrgState> = createState()

function createState(): Record<string, OrgState> {
  return Object.fromEntries(
    Object.entries(seedFarmData()).map(([orgId, seed]) => [orgId, { ...seed, idempotency: new Map(), saleSequence: 0 }]),
  )
}

export function resetFarmDb(): void {
  state = createState()
}

export function orgData(organizationId: string): OrgState | null {
  return state[organizationId] ?? null
}

/** Resultado de una regla: éxito con cuerpo o fallo con estado y Problem Details. */
export type RuleResult<T> =
  | { ok: true; status: number; body: T }
  | { ok: false; status: number; problem: Record<string, unknown> }

function fail(status: number, problem: Record<string, unknown>): RuleResult<never> {
  return { ok: false, status, problem }
}

function invalid(errors: Record<string, string[]>): RuleResult<never> {
  return fail(400, { errors })
}

export function etagOf(version: number): string {
  return `"${version}"`
}

/** Deduplica por Idempotency-Key: la misma clave devuelve la misma respuesta sin repetir efectos. */
export async function withIdempotency<T>(
  org: OrgState,
  scope: string,
  key: string,
  run: () => RuleResult<T> | Promise<RuleResult<T>>,
): Promise<RuleResult<T>> {
  const id = `${scope}:${key}`
  const previous = org.idempotency.get(id)
  if (previous) return { ok: true, status: previous.status, body: previous.body as T }
  const result = await run()
  if (result.ok) org.idempotency.set(id, { status: result.status, body: result.body })
  return result
}

function actorName(userId: string): string | null {
  return DEMO_USER_NAMES[userId] ?? null
}

function nowIso(): string {
  return new Date().toISOString()
}

/** Registra un movimiento y actualiza el saldo y la versión del artículo. */
function recordMovement(
  org: OrgState,
  item: InventoryItem,
  movement: Pick<InventoryMovement, 'movementType' | 'sourceType' | 'sourceId' | 'reason'> & { quantity: number; actorUserId: string },
  direction: 1 | -1,
): InventoryMovement {
  const before = toScaled(item.onHand) ?? 0
  const after = before + direction * movement.quantity
  item.onHand = fromScaled(after)
  item.version += 1
  const created: InventoryMovement = {
    id: newId('mov'),
    itemId: item.id,
    movementType: movement.movementType,
    quantity: fromScaled(movement.quantity),
    unit: item.unit,
    balanceAfter: fromScaled(after),
    occurredAt: nowIso(),
    actorUserId: movement.actorUserId,
    actorName: actorName(movement.actorUserId),
    reason: movement.reason,
    sourceType: movement.sourceType,
    sourceId: movement.sourceId,
  }
  org.movements.unshift(created)
  return created
}

function findCycleUnit(org: OrgState, cycleUnitId: string) {
  for (const cycle of org.cycles) {
    const unit = cycle.units.find((candidate) => candidate.cycleUnitId === cycleUnitId)
    if (unit) return { cycle, unit }
  }
  return null
}

function insufficientStock(item: InventoryItem, type: string, title: string, status = 409) {
  return fail(status, {
    type,
    title,
    detail: `Available ${item.onHand ?? '0.0000'} ${item.unit}.`,
    itemId: item.id,
    available: item.onHand ?? '0.0000',
    unit: item.unit,
  })
}

// ---------------------------------------------------------------- Consultas

export function cycleSummary(cycle: Cycle): CycleSummary {
  const crops = new Map<string, string>()
  for (const unit of cycle.units) for (const crop of unit.crops) crops.set(crop.cropId, crop.cropName)
  return {
    id: cycle.id,
    code: cycle.code,
    name: cycle.name,
    status: cycle.status,
    plannedStartDate: cycle.plannedStartDate,
    plannedEndDate: cycle.plannedEndDate,
    farmIds: [...new Set(cycle.units.map((unit) => unit.farmId))],
    crops: [...crops].map(([cropId, cropName]) => ({ cropId, cropName })),
    unitCount: cycle.units.length,
  }
}

function indicator(
  key: Indicator['key'],
  unit: string,
  value: number | null,
  formula: string | null,
  missingReason: string | null,
  missing: string[] = [],
  completeness?: Indicator['completeness'],
): Indicator {
  return {
    key,
    unit,
    value: value === null ? null : fromScaled(value),
    formula,
    completeness: completeness ?? (value === null ? 'insufficient' : 'complete'),
    missingReason: value === null ? missingReason : completeness === 'partial' ? missingReason : null,
    missing,
  }
}

export function dashboard(org: OrgState): Dashboard {
  const cycle = org.cycles.find((candidate) => candidate.status === 'activo' || candidate.status === 'en_cosecha') ?? null
  const cropId = cycle?.units[0]?.crops[0]?.cropId
  const product = org.items.find((item) => item.cropId === cropId) ?? null
  const unit: UnitCode = product?.unit ?? 'quintal_do'

  const harvests = org.harvests.filter((harvest) => harvest.cycleId === cycle?.id && harvest.status === 'confirmado')
  const production = harvests.length ? harvests.reduce((total, harvest) => total + (toScaled(harvest.produced.value) ?? 0), 0) : null

  const consumption = org.movements.filter((movement) => movement.movementType === 'consumo')
  const costs = consumption.length
    ? consumption.reduce((total, movement) => {
        const unitCost = toScaled(org.unitCosts[movement.itemId] ?? '0') ?? 0
        return total + multiplyScaled(toScaled(movement.quantity) ?? 0, unitCost)
      }, 0)
    : null

  const confirmedSales = org.sales.filter((sale) => sale.status === 'confirmado')
  const income = confirmedSales.length ? confirmedSales.reduce((total, sale) => total + (toScaled(sale.total.amount) ?? 0), 0) : null

  const costPerUnit = costs !== null && production !== null ? divideScaled(costs, production) : null
  const margin = income !== null && costs !== null ? income - costs : null
  const unsold = toScaled(product?.onHand) ?? 0
  const marginPartial = margin !== null && unsold > 0

  const fmt = (value: number | null) => (value === null ? '?' : (value / 10_000).toString())
  return {
    periodStart: cycle?.plannedStartDate ?? null,
    periodEnd: new Date().toISOString().slice(0, 10),
    activeCycle: cycle
      ? { id: cycle.id, name: cycle.name, status: cycle.status, plannedStartDate: cycle.plannedStartDate }
      : null,
    indicators: [
      indicator('production', unit, production, 'Suma de cosechas confirmadas', 'Aún no hay cosechas confirmadas en el ciclo.', production === null ? ['harvest'] : []),
      indicator('onHand', product?.unit ?? unit, product ? toScaled(product.onHand) : null, null, 'No hay saldo registrado del producto.'),
      indicator('costs', 'DOP', costs, 'Insumos consumidos × costo unitario', 'Aún no hay labores con insumos.', costs === null ? ['cost'] : []),
      indicator('income', 'DOP', income, 'Suma de ventas confirmadas', 'Aún no hay ventas confirmadas.', income === null ? ['sale'] : []),
      indicator(
        'costPerUnit',
        'DOP',
        costPerUnit,
        costPerUnit === null ? 'Costos ÷ producción' : `${fmt(costs)} ÷ ${fmt(production)}`,
        production === null ? 'Falta registrar una cosecha.' : 'Faltan costos registrados.',
        [...(production === null ? ['harvest'] : []), ...(costs === null ? ['cost'] : [])],
      ),
      indicator(
        'partialMargin',
        'DOP',
        margin,
        margin === null ? 'Ingresos − costos' : `${fmt(income)} − ${fmt(costs)}`,
        margin === null
          ? income === null
            ? 'Falta registrar una venta.'
            : 'Faltan costos registrados.'
          : `faltan ${fmt(unsold)} ${unitLabel(unit, unsold / 10_000)} por vender`,
        [...(income === null ? ['sale'] : []), ...(costs === null ? ['cost'] : []), ...(marginPartial ? ['sale'] : [])],
        margin === null ? 'insufficient' : marginPartial ? 'partial' : 'complete',
      ),
    ],
  }
}

// ---------------------------------------------------------------- Escrituras

export function createHarvest(org: OrgState, body: Partial<HarvestCreateRequest> | null, actorUserId: string): RuleResult<Harvest> {
  if (!body) return invalid({ body: ['El cuerpo de la solicitud es obligatorio.'] })
  const errors: Record<string, string[]> = {}
  const location = body.cycleUnitId ? findCycleUnit(org, body.cycleUnitId) : null
  if (!body.cycleUnitId) errors.cycleUnitId = ['Elige la unidad del ciclo.']
  else if (!location) return fail(404, { detail: 'Cycle unit not found in this organization.' })
  if (body.harvestType !== 'parcial' && body.harvestType !== 'final') errors.harvestType = ['Elige el tipo de cosecha.']
  if (!body.harvestedOn || !/^\d{4}-\d{2}-\d{2}$/.test(body.harvestedOn)) errors.harvestedOn = ['Escribe la fecha de cosecha.']

  const produced = toScaled(body.produced)
  const marketable = toScaled(body.marketable)
  const rejected = toScaled(body.rejected ?? '0')
  const waste = toScaled(body.waste ?? '0')
  if (produced === null || produced <= 0) errors.produced = ['La cantidad producida debe ser mayor que 0.']
  if (marketable === null || marketable < 0) errors.marketable = ['Escribe la cantidad comercializable.']
  if (rejected === null || rejected < 0) errors.rejected = ['El rechazo no puede ser negativo.']
  if (waste === null || waste < 0) errors.waste = ['La merma no puede ser negativa.']
  if (produced !== null && marketable !== null && rejected !== null && waste !== null && produced !== marketable + rejected + waste) {
    errors.produced = ['Producido debe ser igual a comercializable + rechazo + merma.']
  }
  if ((rejected ?? 0) > 0 && !body.rejectedReason?.trim()) errors.rejectedReason = ['Indica el motivo del rechazo.']
  if ((waste ?? 0) > 0 && !body.wasteReason?.trim()) errors.wasteReason = ['Indica el motivo de la merma.']

  const cropId = location?.unit.crops[0]?.cropId
  const item = org.items.find((candidate) => candidate.cropId === cropId) ?? null
  if (location && !item) return fail(409, { detail: 'Initial setup incomplete: the crop has no inventory item.' })
  if (item && body.unit !== item.unit) errors.unit = ['La unidad debe ser la del producto del cultivo.']
  if (Object.keys(errors).length || !location || !item) return invalid(errors)

  const harvestId = newId('harv')
  const movement =
    marketable! > 0
      ? recordMovement(
          org,
          item,
          { movementType: 'entrada_cosecha', sourceType: 'lote_cosecha', sourceId: harvestId, reason: null, quantity: marketable!, actorUserId },
          1,
        )
      : null
  const harvest: Harvest = {
    id: harvestId,
    cycleId: location.cycle.id,
    cycleUnitId: location.unit.cycleUnitId,
    harvestType: body.harvestType!,
    status: 'confirmado',
    harvestedOn: body.harvestedOn!,
    produced: { value: fromScaled(produced!), unit: item.unit },
    marketable: fromScaled(marketable!),
    rejected: fromScaled(rejected!),
    waste: fromScaled(waste!),
    rejectedReason: rejected! > 0 ? body.rejectedReason!.trim() : null,
    wasteReason: waste! > 0 ? body.wasteReason!.trim() : null,
    inventoryItemId: item.id,
    inventoryMovementId: movement?.id ?? null,
    createdAt: nowIso(),
  }
  org.harvests.unshift(harvest)
  const totals = location.cycle.totals
  totals.harvested = {
    value: fromScaled((toScaled(totals.harvested?.value) ?? 0) + produced!),
    unit: item.unit,
  }
  totals.harvestCount += 1
  return { ok: true, status: 201, body: harvest }
}

export function createActivity(
  org: OrgState,
  body: Partial<FieldActivityCreateRequest> | null,
  actorUserId: string,
): RuleResult<FieldActivity> {
  if (!body) return invalid({ body: ['El cuerpo de la solicitud es obligatorio.'] })
  const errors: Record<string, string[]> = {}
  const hasCycleUnit = Boolean(body.cycleUnitId)
  const hasUnit = Boolean(body.productionUnitId)
  if (hasCycleUnit === hasUnit) errors.cycleUnitId = ['Indica la unidad del ciclo o la unidad productiva, solo una.']
  const location = body.cycleUnitId ? findCycleUnit(org, body.cycleUnitId) : null
  if (body.cycleUnitId && !location) return fail(404, { detail: 'Cycle unit not found in this organization.' })
  if (body.productionUnitId && !org.productionUnits.some((unit) => unit.id === body.productionUnitId)) {
    return fail(404, { detail: 'Production unit not found in this organization.' })
  }
  const types = ['siembra', 'riego', 'fertilizacion', 'proteccion_cultivo', 'inspeccion', 'mantenimiento', 'cosecha', 'general']
  if (!body.activityType || !types.includes(body.activityType)) errors.activityType = ['Elige el tipo de labor.']
  if (!body.performedOn || !/^\d{4}-\d{2}-\d{2}$/.test(body.performedOn)) errors.performedOn = ['Escribe la fecha de la labor.']

  const inputs = Array.isArray(body.inputs) ? body.inputs : []
  const resolved: { item: InventoryItem; quantity: number }[] = []
  inputs.forEach((input, index) => {
    const item = org.items.find((candidate) => candidate.id === input.itemId)
    const quantity = toScaled(input.quantity)
    if (!item || item.itemType === 'producto_agricola') errors[`inputs[${index}].itemId`] = ['Elige un insumo de la lista.']
    else if (input.unit !== item.unit) errors[`inputs[${index}].unit`] = ['La unidad debe ser la del insumo.']
    if (quantity === null || quantity <= 0) errors[`inputs[${index}].quantity`] = ['La cantidad debe ser mayor que 0.']
    if (item && quantity !== null) resolved.push({ item, quantity })
  })
  if (Object.keys(errors).length) return invalid(errors)

  for (const { item, quantity } of resolved) {
    if ((toScaled(item.onHand) ?? 0) < quantity) {
      return insufficientStock(item, PROBLEM_TYPES.insufficientStock, 'Insufficient stock.')
    }
  }

  const activityId = newId('act')
  for (const { item, quantity } of resolved) {
    recordMovement(org, item, { movementType: 'consumo', sourceType: 'labor_campo', sourceId: activityId, reason: null, quantity, actorUserId }, -1)
  }
  const activity: FieldActivity = {
    id: activityId,
    activityType: body.activityType!,
    status: body.status ?? 'completado',
    cycleId: location?.cycle.id ?? null,
    cycleUnitId: body.cycleUnitId ?? null,
    productionUnitId: body.productionUnitId ?? null,
    performedOn: body.performedOn!,
    responsibleUserId: body.responsibleUserId ?? actorUserId,
    notes: body.notes?.trim() || null,
    inputs: resolved.map(({ item, quantity }) => ({ itemId: item.id, itemName: item.name, quantity: { value: fromScaled(quantity), unit: item.unit } })),
    createdAt: nowIso(),
  }
  org.activities.unshift(activity)
  if (location) {
    const totals = location.cycle.totals
    totals.activityCount += 1
    const cost = resolved.reduce(
      (total, { item, quantity }) => total + multiplyScaled(quantity, toScaled(org.unitCosts[item.id] ?? '0') ?? 0),
      0,
    )
    if (cost > 0) totals.costs = { amount: fromScaled((toScaled(totals.costs?.amount) ?? 0) + cost), currency: 'DOP' }
  }
  return { ok: true, status: 201, body: activity }
}

export function createSale(
  org: OrgState,
  body: Partial<SaleCreateRequest> | null,
  actorUserId: string,
  ifMatch: string | null,
): RuleResult<Sale> {
  if (!body) return invalid({ body: ['El cuerpo de la solicitud es obligatorio.'] })
  const errors: Record<string, string[]> = {}
  const buyer = org.buyers.find((candidate) => candidate.id === body.buyerId) ?? null
  if (!body.buyerId) errors.buyerId = ['Elige el comprador.']
  else if (!buyer) return fail(404, { detail: 'Buyer not found in this organization.' })
  if (!body.soldOn || !/^\d{4}-\d{2}-\d{2}$/.test(body.soldOn)) errors.soldOn = ['Escribe la fecha de la venta.']
  const lines = Array.isArray(body.lines) ? body.lines : []
  if (!lines.length) errors.lines = ['Añade al menos un producto.']

  const resolved: { item: InventoryItem; quantity: number; price: number }[] = []
  lines.forEach((line, index) => {
    const item = org.items.find((candidate) => candidate.id === line.itemId)
    const quantity = toScaled(line.quantity)
    const price = toScaled(line.unitPrice)
    if (!item || item.itemType === 'insumo') errors[`lines[${index}].itemId`] = ['Elige un producto de la lista.']
    if (quantity === null || quantity <= 0) errors[`lines[${index}].quantity`] = ['La cantidad debe ser mayor que 0.']
    if (price === null || price < 0) errors[`lines[${index}].unitPrice`] = ['Escribe el precio por unidad.']
    if (item && quantity !== null && price !== null) resolved.push({ item, quantity, price })
  })
  if (Object.keys(errors).length) return invalid(errors)

  for (const { item, quantity } of resolved) {
    if (ifMatch && ifMatch !== etagOf(item.version)) {
      return insufficientStock(item, PROBLEM_TYPES.stockChanged, 'Stock changed.', 412)
    }
    if ((toScaled(item.onHand) ?? 0) < quantity) {
      return insufficientStock(item, PROBLEM_TYPES.insufficientStock, 'Insufficient stock.')
    }
  }

  org.saleSequence += 1
  const saleId = newId('sale')
  const saleLines = resolved.map(({ item, quantity, price }) => {
    const movement = recordMovement(
      org,
      item,
      { movementType: 'despacho_venta', sourceType: 'detalle_venta', sourceId: saleId, reason: null, quantity, actorUserId },
      -1,
    )
    return {
      itemId: item.id,
      itemName: item.name,
      quantity: fromScaled(quantity),
      unit: item.unit,
      unitPrice: fromScaled(price),
      lineTotal: fromScaled(multiplyScaled(quantity, price)),
      inventoryMovementId: movement.id,
    }
  })
  const total = saleLines.reduce((sum, line) => sum + (toScaled(line.lineTotal) ?? 0), 0)
  const sale: Sale = {
    id: saleId,
    code: `V-${String(org.saleSequence).padStart(4, '0')}`,
    status: 'confirmado',
    documentClass: 'interno_no_fiscal',
    soldOn: body.soldOn!,
    buyerId: buyer!.id,
    buyerName: buyer!.name,
    lines: saleLines,
    total: { amount: fromScaled(total), currency: 'DOP' },
    createdAt: nowIso(),
  }
  org.sales.unshift(sale)
  const cycle = org.cycles.find((candidate) => candidate.status === 'activo' || candidate.status === 'en_cosecha')
  if (cycle) cycle.totals.income = { amount: fromScaled((toScaled(cycle.totals.income?.amount) ?? 0) + total), currency: 'DOP' }
  return { ok: true, status: 201, body: sale }
}
