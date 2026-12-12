/** Adaptador de labores con insumos. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { farmClient, farmWriteHeaders, unwrap } from '../../api/client.ts'
import type { components } from '../../api/generated/farm-operations.ts'
import { queryKeys } from '../../api/queryClient.ts'
import { ACTIVITY_STATUS_LABELS, ACTIVITY_TYPE_LABELS } from '../../domain/labels.ts'
import type { FieldActivityType, UnitCode } from '../../domain/contract.ts'
import type { FieldActivityView } from '../../domain/models.ts'
import { toNumber } from '../../lib/format.ts'

type S = components['schemas']

export function toActivityView(dto: S['FieldActivity']): FieldActivityView {
  return {
    id: dto.id,
    activityType: dto.activityType,
    activityTypeLabel: ACTIVITY_TYPE_LABELS[dto.activityType],
    status: dto.status,
    statusLabel: ACTIVITY_STATUS_LABELS[dto.status],
    performedOn: dto.performedOn,
    notes: dto.notes,
    inputs: dto.inputs.map((input) => ({
      itemId: input.itemId,
      itemName: input.itemName,
      quantity: { value: toNumber(input.quantity.value), unit: input.quantity.unit },
    })),
  }
}

export function useActivities(organizationId: string, cycleId?: string) {
  return useQuery({
    queryKey: queryKeys.scoped(organizationId, 'activities', cycleId),
    queryFn: async () =>
      unwrap(
        await farmClient().GET('/organizations/{organizationId}/field-activities', {
          params: { path: { organizationId }, query: cycleId ? { cycleId } : {} },
        }),
      ).map(toActivityView),
  })
}

export interface ActivityInput {
  activityType: FieldActivityType
  cycleUnitId: string
  performedOn: string
  responsibleUserId?: string
  notes?: string
  inputs: { itemId: string; quantity: string; unit: UnitCode }[]
}

export function useCreateActivity(organizationId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ input, idempotencyKey }: { input: ActivityInput; idempotencyKey: string }) =>
      toActivityView(
        unwrap(
          await farmClient().POST('/organizations/{organizationId}/field-activities', {
            params: { path: { organizationId }, header: farmWriteHeaders(idempotencyKey) },
            body: {
              activityType: input.activityType,
              cycleUnitId: input.cycleUnitId,
              performedOn: input.performedOn,
              ...(input.responsibleUserId ? { responsibleUserId: input.responsibleUserId } : {}),
              ...(input.notes ? { notes: input.notes } : {}),
              inputs: input.inputs,
            },
          }),
        ),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.org(organizationId) }),
  })
}
