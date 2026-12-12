/** Adaptador de compradores y ventas. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { farmClient, farmWriteHeaders, unwrap } from '../../api/client.ts'
import type { components } from '../../api/generated/farm-operations.ts'
import { queryKeys } from '../../api/queryClient.ts'
import { BUYER_TYPE_LABELS, SALE_STATUS_LABELS } from '../../domain/labels.ts'
import type { BuyerView, SaleView } from '../../domain/models.ts'
import { toNumber } from '../../lib/format.ts'

type S = components['schemas']

export function toSaleView(dto: S['Sale']): SaleView {
  return {
    id: dto.id,
    code: dto.code,
    status: dto.status,
    statusLabel: SALE_STATUS_LABELS[dto.status],
    soldOn: dto.soldOn,
    buyerName: dto.buyerName,
    lines: dto.lines.map((line) => ({
      itemId: line.itemId,
      itemName: line.itemName,
      quantity: { value: toNumber(line.quantity), unit: line.unit },
      unitPrice: toNumber(line.unitPrice),
      lineTotal: toNumber(line.lineTotal),
    })),
    total: toNumber(dto.total.amount),
  }
}

export function toBuyerView(dto: S['Buyer']): BuyerView {
  return { id: dto.id, name: dto.name, buyerTypeLabel: BUYER_TYPE_LABELS[dto.buyerType] }
}

export function useSales(organizationId: string) {
  return useQuery({
    queryKey: queryKeys.scoped(organizationId, 'sales'),
    queryFn: async () =>
      unwrap(await farmClient().GET('/organizations/{organizationId}/sales', { params: { path: { organizationId } } })).map(toSaleView),
  })
}

export function useBuyers(organizationId: string) {
  return useQuery({
    queryKey: queryKeys.scoped(organizationId, 'buyers'),
    queryFn: async () =>
      unwrap(await farmClient().GET('/organizations/{organizationId}/buyers', { params: { path: { organizationId } } })).map(toBuyerView),
  })
}

export interface SaleInput {
  buyerId: string
  soldOn: string
  itemId: string
  quantity: string
  unitPrice: string
}

/** Venta simple de una línea, con If-Match del artículo tal como se mostró el disponible. */
export function useCreateSale(organizationId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ input, idempotencyKey, etag }: { input: SaleInput; idempotencyKey: string; etag?: string }) =>
      toSaleView(
        unwrap(
          await farmClient().POST('/organizations/{organizationId}/sales', {
            params: {
              path: { organizationId },
              header: { ...farmWriteHeaders(idempotencyKey), ...(etag ? { 'If-Match': etag } : {}) },
            },
            body: {
              buyerId: input.buyerId,
              soldOn: input.soldOn,
              lines: [{ itemId: input.itemId, quantity: input.quantity, unitPrice: input.unitPrice }],
            },
          }),
        ),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.org(organizationId) }),
  })
}
