/** Adaptador de inventario, movimientos y cosechas. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { farmClient, farmWriteHeaders, unwrap } from '../../api/client.ts'
import type { components } from '../../api/generated/farm-operations.ts'
import { queryKeys } from '../../api/queryClient.ts'
import { HARVEST_TYPE_LABELS, ITEM_TYPE_LABELS, MOVEMENT_DIRECTION, MOVEMENT_TYPE_LABELS, SOURCE_TYPE_LABELS } from '../../domain/labels.ts'
import type { HarvestType, UnitCode } from '../../domain/contract.ts'
import type { HarvestView, InventoryItemView, InventoryMovementView } from '../../domain/models.ts'
import { toNumber } from '../../lib/format.ts'

type S = components['schemas']

export function toInventoryItemView(dto: S['InventoryItem']): InventoryItemView {
  return {
    id: dto.id,
    cropId: dto.cropId,
    sku: dto.sku,
    name: dto.name,
    itemType: dto.itemType,
    itemTypeLabel: ITEM_TYPE_LABELS[dto.itemType],
    onHand: { value: toNumber(dto.onHand), unit: dto.unit },
    version: dto.version,
  }
}

export function toMovementView(dto: S['InventoryMovement']): InventoryMovementView {
  return {
    id: dto.id,
    sourceType: dto.sourceType,
    sourceLabel: SOURCE_TYPE_LABELS[dto.sourceType],
    sourceId: dto.sourceId,
    movementType: dto.movementType,
    movementTypeLabel: MOVEMENT_TYPE_LABELS[dto.movementType],
    direction: MOVEMENT_DIRECTION[dto.movementType],
    quantity: { value: toNumber(dto.quantity), unit: dto.unit },
    balanceAfter: toNumber(dto.balanceAfter),
    occurredAt: dto.occurredAt,
    actorName: dto.actorName,
    reason: dto.reason,
  }
}

export function toHarvestView(dto: S['Harvest']): HarvestView {
  return {
    id: dto.id,
    inventoryItemId: dto.inventoryItemId,
    inventoryMovementId: dto.inventoryMovementId,
    cycleId: dto.cycleId,
    harvestType: dto.harvestType,
    harvestTypeLabel: HARVEST_TYPE_LABELS[dto.harvestType],
    harvestedOn: dto.harvestedOn,
    produced: { value: toNumber(dto.produced.value), unit: dto.produced.unit },
    marketable: toNumber(dto.marketable),
    rejected: toNumber(dto.rejected),
    waste: toNumber(dto.waste),
    rejectedReason: dto.rejectedReason,
    wasteReason: dto.wasteReason,
  }
}

export function useInventoryItems(organizationId: string) {
  return useQuery({
    queryKey: queryKeys.scoped(organizationId, 'inventory'),
    queryFn: async () =>
      unwrap(await farmClient().GET('/organizations/{organizationId}/inventory/items', { params: { path: { organizationId } } })).map(
        toInventoryItemView,
      ),
  })
}

/** Artículo con su ETag (If-Match de la venta). */
export function useInventoryItem(organizationId: string, itemId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.scoped(organizationId, 'inventory', itemId),
    enabled: Boolean(itemId),
    queryFn: async () => {
      const result = await farmClient().GET('/organizations/{organizationId}/inventory/items/{itemId}', {
        params: { path: { organizationId, itemId: itemId! } },
      })
      const item = toInventoryItemView(unwrap(result))
      return { item, etag: result.response.headers.get('ETag') ?? `"${item.version}"` }
    },
  })
}

export function useMovements(organizationId: string, itemId: string) {
  return useQuery({
    queryKey: queryKeys.scoped(organizationId, 'inventory', itemId, 'movements'),
    queryFn: async () =>
      unwrap(
        await farmClient().GET('/organizations/{organizationId}/inventory/items/{itemId}/movements', {
          params: { path: { organizationId, itemId } },
        }),
      ).map(toMovementView),
  })
}

export function useHarvests(organizationId: string, cycleId?: string) {
  return useQuery({
    queryKey: queryKeys.scoped(organizationId, 'harvests', cycleId),
    queryFn: async () =>
      unwrap(
        await farmClient().GET('/organizations/{organizationId}/harvests', {
          params: { path: { organizationId }, query: cycleId ? { cycleId } : {} },
        }),
      ).map(toHarvestView),
  })
}

export interface HarvestInput {
  cycleUnitId: string
  harvestType: HarvestType
  harvestedOn: string
  unit: UnitCode
  produced: string
  marketable: string
  rejected: string
  waste: string
  rejectedReason?: string
  wasteReason?: string
}

/** Escritura de cosecha: la clave de idempotencia la aporta el formulario. */
export function useCreateHarvest(organizationId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ input, idempotencyKey }: { input: HarvestInput; idempotencyKey: string }) =>
      toHarvestView(
        unwrap(
          await farmClient().POST('/organizations/{organizationId}/harvests', {
            params: { path: { organizationId }, header: farmWriteHeaders(idempotencyKey) },
            body: input,
          }),
        ),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.org(organizationId) }),
  })
}
