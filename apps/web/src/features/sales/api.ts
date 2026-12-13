/**
 * Adaptador de compradores y ventas (agriculture.v1.json; solo administración).
 *
 * Una venta se registra en dos pasos: borrador (`POST /sales`, líneas por `balanceId`)
 * y confirmación (`POST /sales/{id}/confirm` con If-Match), que descuenta el inventario.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { agricultureClient, etagOf, idempotentHeaders, unwrap, versionedHeaders } from '../../api/client.ts'
import { queryKeys } from '../../api/queryClient.ts'
import { BUYER_TYPES, SALE_STATUSES, known } from '../../domain/contract.ts'
import { BUYER_TYPE_LABELS, SALE_STATUS_LABELS } from '../../domain/labels.ts'
import type { BuyerView, SaleView } from '../../domain/models.ts'
import { civilDate, toNumber } from '../../lib/format.ts'
import { loadCatalog, unitCodeOf, type Catalog, type S } from '../farm/api.ts'
import type { TwoStepKeys } from '../inventory/api.ts'

const ORG = '/api/v1/organizations/{organizationId}' as const

/** Referencia corta y estable de la venta (la API no asigna número de comprobante). */
export function saleReference(id: string): string {
  return `V-${id.replaceAll('-', '').slice(-6).toUpperCase()}`
}

export function toSaleView(
  catalog: Pick<Catalog, 'measurements'>,
  dto: S['TradeOfSale'],
  names: { buyers: Map<string, string>; items: Map<string, string> },
): SaleView | null {
  const sale = dto.data
  if (!sale) return null
  const status = known(SALE_STATUSES, dto.state, 'borrador')
  return {
    id: dto.id,
    code: saleReference(dto.id),
    status,
    statusLabel: SALE_STATUS_LABELS[status],
    soldOn: civilDate(sale.saleData.date) ?? sale.saleData.date.slice(0, 10),
    buyerName: names.buyers.get(sale.saleData.buyerId) ?? 'Comprador',
    lines: sale.details.map((detail, index) => {
      const line = sale.saleData.lines[index]
      return {
        itemId: detail.itemId,
        itemName: names.items.get(detail.itemId) ?? 'Producto',
        quantity: { value: toNumber(line?.quantity), unit: unitCodeOf(catalog, detail.unitId) },
        unitPrice: toNumber(line?.unitPrice),
        lineTotal: toNumber(detail.subtotal),
      }
    }),
    total: toNumber(sale.total),
  }
}

export function toBuyerView(dto: S['ResourceOfBuyer']): BuyerView | null {
  if (!dto.data) return null
  const type = known(BUYER_TYPES, dto.data.type, 'otro')
  return { id: dto.id, name: dto.data.name, buyerTypeLabel: BUYER_TYPE_LABELS[type] }
}

export function useSales(organizationId: string, options: { enabled?: boolean } = {}) {
  const queryClient = useQueryClient()
  return useQuery({
    enabled: options.enabled ?? true,
    queryKey: queryKeys.scoped(organizationId, 'sales'),
    queryFn: async () => {
      const api = agricultureClient()
      const path = { organizationId }
      const [catalog, sales, buyers, items] = await Promise.all([
        loadCatalog(queryClient, organizationId),
        api.GET(`${ORG}/sales`, { params: { path } }).then(unwrap),
        api.GET(`${ORG}/buyers`, { params: { path } }).then(unwrap),
        api.GET(`${ORG}/inventory/items`, { params: { path } }).then(unwrap),
      ])
      const names = {
        buyers: new Map(buyers.map((buyer) => [buyer.id, buyer.data?.name ?? 'Comprador'])),
        items: new Map(items.map((item) => [item.id, item.data?.name ?? 'Producto'])),
      }
      // Los borradores son pasos intermedios de un registro sin confirmar: no se listan.
      return sales
        .filter((sale) => sale.state !== 'borrador')
        .sort((a, b) => (b.data?.saleData.date ?? '').localeCompare(a.data?.saleData.date ?? ''))
        .flatMap((sale) => {
          const view = toSaleView(catalog, sale, names)
          return view ? [view] : []
        })
    },
  })
}

export function useBuyers(organizationId: string) {
  return useQuery({
    queryKey: queryKeys.scoped(organizationId, 'buyers'),
    queryFn: async () =>
      unwrap(await agricultureClient().GET(`${ORG}/buyers`, { params: { path: { organizationId }, query: { active: true } } })).flatMap(
        (buyer) => {
          const view = toBuyerView(buyer)
          return view ? [view] : []
        },
      ),
  })
}

export interface SaleInput {
  buyerId: string
  /** Instante de la venta (ISO 8601, no futuro). */
  date: string
  responsibleUserId: string
  lines: { balanceId: string; quantity: string; unitPrice: string }[]
}

/** Reparte la cantidad entre los saldos del artículo, del mayor al menor. */
export function allocateToBalances(
  balances: { id: string; available: number }[],
  quantity: number,
): { balanceId: string; quantity: number }[] | null {
  const lines: { balanceId: string; quantity: number }[] = []
  let pending = Math.round(quantity * 10_000)
  for (const balance of [...balances].sort((a, b) => b.available - a.available)) {
    if (pending <= 0) break
    const take = Math.min(pending, Math.round(balance.available * 10_000))
    if (take > 0) {
      lines.push({ balanceId: balance.id, quantity: take / 10_000 })
      pending -= take
    }
  }
  return pending > 0 ? null : lines
}

export function useCreateSale(organizationId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ input, keys }: { input: SaleInput; keys: TwoStepKeys }) => {
      const api = agricultureClient()
      const created = await api.POST(`${ORG}/sales`, {
        params: { path: { organizationId }, header: idempotentHeaders(keys.create) },
        body: { buyerId: input.buyerId, date: input.date, currency: 'DOP', responsibleUserId: input.responsibleUserId, lines: input.lines },
      })
      const draft = unwrap(created)
      const confirmed = unwrap(
        await api.POST(`${ORG}/sales/{id}/confirm`, {
          params: { path: { organizationId, id: draft.id }, header: versionedHeaders(keys.confirm, etagOf(created.response, draft.version)) },
        }),
      )
      const [catalog, buyers, items] = await Promise.all([
        loadCatalog(queryClient, organizationId),
        api.GET(`${ORG}/buyers`, { params: { path: { organizationId } } }).then(unwrap),
        api.GET(`${ORG}/inventory/items`, { params: { path: { organizationId } } }).then(unwrap),
      ])
      const view = toSaleView(catalog, confirmed, {
        buyers: new Map(buyers.map((buyer) => [buyer.id, buyer.data?.name ?? 'Comprador'])),
        items: new Map(items.map((item) => [item.id, item.data?.name ?? 'Producto'])),
      })
      if (!view) throw new Error('La venta confirmada no tiene datos.')
      return view
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.org(organizationId) }),
  })
}
