/**
 * Adaptador de inventario, movimientos y cosechas (agriculture.v1.json).
 *
 * - El disponible de un artículo es la suma de sus saldos (`inventory/balances`).
 * - Los movimientos se filtran por los saldos del artículo; su origen se deduce del tipo
 *   y de `originId` (lote de cosecha, detalle de venta o labor).
 * - Una cosecha se registra en dos pasos: borrador (`POST /harvests`) y confirmación
 *   (`POST /harvests/{id}/confirm` con If-Match), que crea la entrada por cosecha.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { agricultureClient, etagOf, idempotentHeaders, unwrap, versionedHeaders } from '../../api/client.ts'
import { isApiError } from '../../api/errors.ts'
import { queryKeys } from '../../api/queryClient.ts'
import {
  HARVEST_TYPES,
  INVENTORY_ITEM_TYPES,
  INVENTORY_MOVEMENT_TYPES,
  known,
  type HarvestDisposition,
  type HarvestType,
  type InventorySourceType,
} from '../../domain/contract.ts'
import { HARVEST_TYPE_LABELS, ITEM_TYPE_LABELS, MOVEMENT_TYPE_LABELS, SOURCE_TYPE_LABELS } from '../../domain/labels.ts'
import type { HarvestView, InventoryItemView, InventoryMovementView } from '../../domain/models.ts'
import { civilDate, toNumber } from '../../lib/format.ts'
import { loadCatalog, unitCodeOf, type Catalog, type S } from '../farm/api.ts'

const ORG = '/api/v1/organizations/{organizationId}' as const

export interface BalanceView {
  id: string
  itemId: string
  farmId: string
  locationId: string
  lotCode: string | null
  available: number
}

/**
 * Disponible que informa un 409 de existencias insuficientes o un 412. La API lo envía
 * como Quantity (`{ value, unitId }`); se acepta también un número o una cadena decimal.
 */
export function availableFrom(problem: Record<string, unknown> | null | undefined): number | null {
  const raw = problem?.available
  if (raw && typeof raw === 'object' && 'value' in raw) return toNumber((raw as { value: number | string }).value)
  return typeof raw === 'number' || typeof raw === 'string' ? toNumber(raw) : null
}

export function toBalanceView(dto: S['StockBalance']): BalanceView {
  return {
    id: dto.id,
    itemId: dto.itemId,
    farmId: dto.farmId,
    locationId: dto.locationId,
    lotCode: dto.lotCode,
    available: toNumber(dto.available) ?? 0,
  }
}

/** Disponible del artículo: null si no tiene ningún saldo registrado (nunca 0 por omisión). */
export function onHandOf(itemId: string, balances: BalanceView[]): number | null {
  const own = balances.filter((balance) => balance.itemId === itemId)
  return own.length ? own.reduce((sum, balance) => sum + balance.available, 0) : null
}

export function toInventoryItemView(
  catalog: Pick<Catalog, 'measurements'>,
  dto: S['ResourceOfInventoryItem'],
  balances: BalanceView[],
): InventoryItemView | null {
  if (!dto.data) return null
  const itemType = known(INVENTORY_ITEM_TYPES, dto.data.type, 'insumo')
  return {
    id: dto.id,
    cropId: dto.data.cropId ?? null,
    sku: dto.data.sku,
    name: dto.data.name,
    itemType,
    itemTypeLabel: ITEM_TYPE_LABELS[itemType],
    onHand: { value: onHandOf(dto.id, balances), unit: unitCodeOf(catalog, dto.data.unitId) },
    version: Number(dto.version),
  }
}

function sourceTypeOf(type: string, originIsFarm: boolean): InventorySourceType {
  switch (type) {
    case 'entrada_cosecha':
      return 'lote_cosecha'
    case 'despacho_venta':
      return 'detalle_venta'
    case 'consumo':
      return 'labor_campo'
    case 'reversion':
      return 'reversion'
    default:
      return originIsFarm ? 'saldo_inicial' : 'movimiento_manual'
  }
}

export interface MovementSources {
  /** lotId → id de la cosecha. */
  harvestByLot: Map<string, string>
  /** id del detalle de venta → id de la venta. */
  saleByDetail: Map<string, string>
  farmIds: Set<string>
}

export function toMovementView(catalog: Pick<Catalog, 'measurements'>, dto: S['StockMovement'], sources: MovementSources): InventoryMovementView {
  const movementType = known(INVENTORY_MOVEMENT_TYPES, dto.type, 'entrada')
  const sourceType = sourceTypeOf(dto.type, sources.farmIds.has(dto.originId))
  const delta = toNumber(dto.delta)
  const sourceId =
    sourceType === 'lote_cosecha'
      ? (sources.harvestByLot.get(dto.originId) ?? null)
      : sourceType === 'detalle_venta'
        ? (sources.saleByDetail.get(dto.originId) ?? null)
        : sourceType === 'labor_campo'
          ? dto.originId
          : null
  return {
    id: dto.id,
    sourceType,
    sourceLabel: SOURCE_TYPE_LABELS[sourceType],
    sourceId,
    movementType,
    movementTypeLabel: MOVEMENT_TYPE_LABELS[movementType],
    direction: delta === null || delta === 0 ? 'either' : delta > 0 ? 'in' : 'out',
    quantity: { value: delta === null ? null : Math.abs(delta), unit: unitCodeOf(catalog, dto.unitId) },
    balanceAfter: toNumber(dto.after),
    occurredAt: dto.at,
    actorName: null,
    reason: dto.reason,
  }
}

export function toHarvestView(catalog: Pick<Catalog, 'measurements'>, dto: S['TradeOfHarvest']): HarvestView | null {
  const harvest = dto.data
  if (!harvest) return null
  const data = harvest.harvestData
  const sum = (pick: (lot: S['HarvestLot']) => number | string | undefined) =>
    data.lots.reduce<number | null>((total, lot) => {
      const value = toNumber(pick(lot) ?? 0)
      return value === null || total === null ? null : total + value
    }, 0)
  const harvestType = known(HARVEST_TYPES, data.type, 'parcial')
  const reasons = data.lots.map((lot) => lot.reason).filter((reason): reason is string => Boolean(reason))
  return {
    id: dto.id,
    inventoryItemId: data.lots[0]?.itemId ?? null,
    inventoryMovementId: harvest.lines.find((line) => line.movementId)?.movementId ?? null,
    cycleId: data.cycleId,
    harvestType,
    harvestTypeLabel: HARVEST_TYPE_LABELS[harvestType],
    harvestedOn: civilDate(data.date) ?? data.date.slice(0, 10),
    produced: { value: toNumber(data.total.value), unit: unitCodeOf(catalog, data.total.unitId) },
    marketable: sum((lot) => lot.marketable),
    rejected: sum((lot) => lot.rejected),
    waste: sum((lot) => lot.waste),
    // La API guarda un único motivo por lote para el rechazo y la merma.
    rejectedReason: reasons[0] ?? null,
    wasteReason: reasons[0] ?? null,
  }
}

async function fetchBalances(organizationId: string, query: { itemId?: string; farmId?: string } = {}): Promise<BalanceView[]> {
  const rows = unwrap(await agricultureClient().GET(`${ORG}/inventory/balances`, { params: { path: { organizationId }, query } }))
  return rows.map(toBalanceView)
}

export function useInventoryItems(organizationId: string) {
  const queryClient = useQueryClient()
  return useQuery({
    queryKey: queryKeys.scoped(organizationId, 'inventory'),
    queryFn: async () => {
      const [catalog, items, balances] = await Promise.all([
        loadCatalog(queryClient, organizationId),
        agricultureClient().GET(`${ORG}/inventory/items`, { params: { path: { organizationId } } }).then(unwrap),
        fetchBalances(organizationId),
      ])
      return items.flatMap((item) => {
        const view = toInventoryItemView(catalog, item, balances)
        return view && item.data?.active !== false ? [view] : []
      })
    },
  })
}

/** Artículo con su ETag y sus saldos (la venta descuenta de un saldo concreto). */
export function useInventoryItem(organizationId: string, itemId: string | undefined) {
  const queryClient = useQueryClient()
  return useQuery({
    queryKey: queryKeys.scoped(organizationId, 'inventory', itemId),
    enabled: Boolean(itemId),
    queryFn: async () => {
      const [catalog, result, balances] = await Promise.all([
        loadCatalog(queryClient, organizationId),
        agricultureClient().GET(`${ORG}/inventory/items/{id}`, { params: { path: { organizationId, id: itemId! } } }),
        fetchBalances(organizationId, { itemId }),
      ])
      const dto = unwrap(result)
      const item = toInventoryItemView(catalog, dto, balances)
      if (!item) throw new Error('El artículo no tiene datos.')
      return { item, etag: etagOf(result.response, dto.version), balances: balances.filter((balance) => balance.available > 0) }
    },
  })
}

export function useMovements(organizationId: string, itemId: string) {
  const queryClient = useQueryClient()
  return useQuery({
    queryKey: queryKeys.scoped(organizationId, 'inventory', itemId, 'movements'),
    queryFn: async () => {
      const api = agricultureClient()
      const path = { organizationId }
      const [catalog, balances, movements, harvests, sales] = await Promise.all([
        loadCatalog(queryClient, organizationId),
        fetchBalances(organizationId, { itemId }),
        api.GET(`${ORG}/inventory/movements`, { params: { path } }).then(unwrap),
        api.GET(`${ORG}/harvests`, { params: { path } }).then(unwrap),
        // Ventas: solo administración. Sin acceso, los movimientos de venta quedan sin enlace.
        api
          .GET(`${ORG}/sales`, { params: { path } })
          .then(unwrap)
          .catch((error: unknown) => {
            if (isApiError(error) && error.status === 403) return [] as S['TradeOfSale'][]
            throw error
          }),
      ])
      const own = new Set(balances.map((balance) => balance.id))
      const sources: MovementSources = {
        harvestByLot: new Map(harvests.flatMap((harvest) => (harvest.data?.lines ?? []).map((line) => [line.lotId, harvest.id] as const))),
        saleByDetail: new Map(sales.flatMap((sale) => (sale.data?.details ?? []).map((detail) => [detail.id, sale.id] as const))),
        farmIds: new Set(catalog.farms.map((farm) => farm.id)),
      }
      return movements
        .filter((movement) => own.has(movement.balanceId))
        .sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id))
        .map((movement) => toMovementView(catalog, movement, sources))
    },
  })
}

export function useHarvests(organizationId: string, cycleId?: string) {
  const queryClient = useQueryClient()
  return useQuery({
    queryKey: queryKeys.scoped(organizationId, 'harvests', cycleId),
    queryFn: async () => {
      const [catalog, rows] = await Promise.all([
        loadCatalog(queryClient, organizationId),
        agricultureClient()
          .GET(`${ORG}/harvests`, { params: { path: { organizationId }, query: cycleId ? { cycleId } : {} } })
          .then(unwrap),
      ])
      return rows
        .filter((row) => row.state === 'confirmado')
        .flatMap((row) => {
          const view = toHarvestView(catalog, row)
          return view ? [view] : []
        })
    },
  })
}

/** Ubicaciones de inventario de una finca (cada finca nace con "Principal"). */
export function useLocations(organizationId: string, farmId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.scoped(organizationId, 'locations', farmId),
    enabled: Boolean(farmId),
    queryFn: async () =>
      unwrap(await agricultureClient().GET(`${ORG}/inventory/locations`, { params: { path: { organizationId }, query: { farmId } } }))
        .filter((row) => row.data?.active !== false)
        .map((row) => ({ id: row.id, name: row.data?.name ?? 'Ubicación' })),
  })
}

export interface HarvestInput {
  cycleId: string
  unitId: string
  cropId: string
  harvestType: HarvestType
  /** Instante de la cosecha (ISO 8601, no futuro). */
  date: string
  responsibleUserId: string
  /** UUID de la unidad de medida del total (la del cultivo). */
  totalUnitId: string
  lot: {
    code: string
    itemId: string
    locationId: string
    produced: string
    marketable: string
    rejected: string
    waste: string
    reason?: string
    disposition?: HarvestDisposition
  }
}

/** Claves de idempotencia del registro y de su confirmación; se reutilizan en los reintentos. */
export interface TwoStepKeys {
  create: string
  confirm: string
}

export function useCreateHarvest(organizationId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ input, keys }: { input: HarvestInput; keys: TwoStepKeys }) => {
      const api = agricultureClient()
      const { lot } = input
      const created = await api.POST(`${ORG}/harvests`, {
        params: { path: { organizationId }, header: idempotentHeaders(keys.create) },
        body: {
          cycleId: input.cycleId,
          unitId: input.unitId,
          cropId: input.cropId,
          type: input.harvestType,
          date: input.date,
          responsibleUserId: input.responsibleUserId,
          total: { value: lot.produced, unitId: input.totalUnitId },
          lots: [
            {
              code: lot.code,
              itemId: lot.itemId,
              locationId: lot.locationId,
              produced: lot.produced,
              marketable: lot.marketable,
              rejected: lot.rejected,
              waste: lot.waste,
              ...(lot.reason ? { reason: lot.reason, disposition: lot.disposition } : {}),
            },
          ],
        },
      })
      const draft = unwrap(created)
      const confirmed = unwrap(
        await api.POST(`${ORG}/harvests/{id}/confirm`, {
          params: { path: { organizationId, id: draft.id }, header: versionedHeaders(keys.confirm, etagOf(created.response, draft.version)) },
        }),
      )
      const catalog = await loadCatalog(queryClient, organizationId)
      const view = toHarvestView(catalog, confirmed)
      if (!view) throw new Error('La cosecha confirmada no tiene datos.')
      return view
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.org(organizationId) }),
  })
}
