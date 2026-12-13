/**
 * Adaptador de labores (agriculture.v1.json).
 *
 * Una labor ejecutada se registra en dos pasos: `POST /activities` en estado
 * `completado` y `POST /activities/{id}/confirm` (versión + idempotencyKey UUID), que
 * descuenta los insumos. Cada insumo se elige de `farms/{farmId}/activity-inputs`, cuyo
 * `id` es el saldo que se envía como `itemId`.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { agricultureClient, unwrap } from '../../api/client.ts'
import { isApiError } from '../../api/errors.ts'
import { queryKeys } from '../../api/queryClient.ts'
import { FIELD_ACTIVITY_STATUSES, FIELD_ACTIVITY_TYPES, known, type FieldActivityType, type UnitCode } from '../../domain/contract.ts'
import { ACTIVITY_STATUS_LABELS, ACTIVITY_TYPE_LABELS } from '../../domain/labels.ts'
import type { FieldActivityView } from '../../domain/models.ts'
import { civilDate, toNumber } from '../../lib/format.ts'
import { loadCatalog, unitCodeOf, type Catalog, type S } from '../farm/api.ts'

const ORG = '/api/v1/organizations/{organizationId}' as const

export function useActivityCycleUnits(organizationId: string, cycleId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.scoped(organizationId, 'activity-cycle-units', cycleId),
    enabled: Boolean(cycleId),
    queryFn: async () => {
      const cycle = unwrap(await agricultureClient().GET(`${ORG}/cycles/{cycleId}`, {
        params: { path: { organizationId, cycleId: cycleId! } },
      }))
      return cycle.data.units.map((unit) => unit.unitId)
    },
  })
}

export interface SupplyView {
  /** Saldo del insumo; se envía como `itemId` en la labor. */
  id: string
  name: string
  unitId: string
  unit: UnitCode
  available: number | null
}

export function toActivityView(
  catalog: Pick<Catalog, 'measurements'>,
  dto: S['FieldActivity'],
  supplyNames: Map<string, string>,
): FieldActivityView {
  const data = dto.data
  const activityType = known(FIELD_ACTIVITY_TYPES, data.type, 'general')
  const status = known(FIELD_ACTIVITY_STATUSES, data.state, 'completado')
  const start = data.actualStart ?? data.plannedStart ?? null
  return {
    id: dto.id,
    activityType,
    activityTypeLabel: ACTIVITY_TYPE_LABELS[activityType],
    status,
    statusLabel: ACTIVITY_STATUS_LABELS[status],
    performedOn: civilDate(start) ?? '',
    notes: data.notes ?? null,
    inputs: (data.inputs ?? []).map((input) => ({
      itemId: input.itemId,
      itemName: supplyNames.get(input.itemId) ?? 'Insumo',
      quantity: { value: toNumber(input.quantity.value), unit: unitCodeOf(catalog, input.quantity.unitId) },
    })),
  }
}

export function useActivities(organizationId: string, cycleId?: string) {
  const queryClient = useQueryClient()
  return useQuery({
    queryKey: queryKeys.scoped(organizationId, 'activities', cycleId),
    queryFn: async () => {
      const api = agricultureClient()
      const path = { organizationId }
      const [catalog, activities] = await Promise.all([
        loadCatalog(queryClient, organizationId),
        api.GET(`${ORG}/activities`, { params: { path, query: cycleId ? { cycleId } : {} } }).then(unwrap),
      ])
      const supplyNames = activities.some((activity) => activity.data.inputs?.length)
        ? await loadSupplyNames(organizationId) : new Map<string, string>()
      return activities.filter((activity) => activity.data.state !== 'cancelado').map((activity) => toActivityView(catalog, activity, supplyNames))
    },
  })
}

/** Insumos disponibles en la finca de la unidad elegida. */
export function useActivitySupplies(organizationId: string, farmId: string | undefined) {
  const queryClient = useQueryClient()
  return useQuery({
    queryKey: queryKeys.scoped(organizationId, 'activity-inputs', farmId),
    enabled: Boolean(farmId),
    queryFn: async () => {
      const [catalog, rows] = await Promise.all([
        loadCatalog(queryClient, organizationId),
        agricultureClient()
          .GET(`${ORG}/farms/{farmId}/activity-inputs`, { params: { path: { organizationId, farmId: farmId! } } })
          .then(unwrap),
      ])
      return rows.map(
        (row): SupplyView => ({ id: row.id, name: row.name, unitId: row.unitId, unit: unitCodeOf(catalog, row.unitId), available: toNumber(row.available) }),
      )
    },
  })
}

export interface ActivityInput {
  activityType: FieldActivityType
  cycleId: string
  unitId: string
  /** Instante de la labor (ISO 8601, no futuro). */
  performedAt: string
  responsibleUserId: string
  notes?: string
  inputs: { supplyId: string; quantity: string; unitId: string }[]
}

/**
 * Labor creada y todavía sin confirmar. Si la confirmación falla, el reintento confirma
 * esta misma labor en lugar de crear otra (la creación de labores no es idempotente).
 */
export interface PendingActivity {
  id: string
  version: number
  confirmKey: string
}

export function useCreateActivity(organizationId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ input, pending }: { input: ActivityInput; pending: { current: PendingActivity | null } }) => {
      const api = agricultureClient()
      const body: S['ActivityData'] = {
        unitId: input.unitId,
        cycleId: input.cycleId,
        type: input.activityType,
        state: 'completado',
        responsibleUserId: input.responsibleUserId,
        actualStart: input.performedAt,
        notes: input.notes || null,
        inputs: input.inputs.map((line) => ({ itemId: line.supplyId, quantity: { value: line.quantity, unitId: line.unitId } })),
      }
      if (!pending.current) {
        const created = unwrap(
          await api.POST(`${ORG}/activities`, { params: { path: { organizationId }, header: { 'X-CSRF-Token': '' } }, body }),
        )
        pending.current = { id: created.id, version: Number(created.version), confirmKey: crypto.randomUUID() }
      }
      const { id, version, confirmKey } = pending.current
      let confirmed: S['FieldActivity']
      try {
        confirmed = unwrap(
          await api.POST(`${ORG}/activities/{recordId}/confirm`, {
            params: { path: { organizationId, recordId: id }, header: { 'X-CSRF-Token': '' } },
            body: { version, idempotencyKey: confirmKey },
          }),
        )
      } catch (error) {
        // Rechazo de datos (por ejemplo, insumo insuficiente): se cancela la labor sin
        // confirmar para que el siguiente envío, con los datos corregidos, cree otra.
        if (isApiError(error) && error.status < 500) {
          pending.current = null
          await api
            .PUT(`${ORG}/activities/{recordId}`, {
              params: { path: { organizationId, recordId: id }, header: { 'X-CSRF-Token': '' } },
              body: { version, data: { ...body, state: 'cancelado' } },
            })
            .catch(() => undefined)
        }
        throw error
      }
      pending.current = null
      const catalog = await loadCatalog(queryClient, organizationId)
      const supplyNames = confirmed.data.inputs?.length ? await loadSupplyNames(organizationId) : new Map<string, string>()
      return toActivityView(catalog, confirmed, supplyNames)
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.org(organizationId) }),
  })
}

async function loadSupplyNames(organizationId: string) {
  const api = agricultureClient()
  const params = { path: { organizationId } }
  const [items, balances] = await Promise.all([
    api.GET(`${ORG}/inventory/items`, { params }).then(unwrap),
    api.GET(`${ORG}/inventory/balances`, { params }).then(unwrap),
  ])
  const names = new Map(items.map((item) => [item.id, item.data?.name ?? 'Insumo']))
  return new Map(balances.map((balance) => [balance.id, names.get(balance.itemId) ?? 'Insumo']))
}
