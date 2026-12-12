/** Adaptador del panel de inicio (propuesta de contrato: getDashboard). */
import { useQuery } from '@tanstack/react-query'
import { farmClient, unwrap } from '../../api/client.ts'
import type { components } from '../../api/generated/farm-operations.ts'
import { queryKeys } from '../../api/queryClient.ts'
import { CYCLE_STATUS_LABELS } from '../../domain/labels.ts'
import type { DashboardView, IndicatorView } from '../../domain/models.ts'
import { toNumber } from '../../lib/format.ts'

type S = components['schemas']

export function toIndicatorView(dto: S['Indicator']): IndicatorView {
  return {
    key: dto.key,
    // Un indicador incalculable llega como null y así se queda: nunca se convierte en 0.
    value: dto.completeness === 'insufficient' ? null : toNumber(dto.value),
    unit: dto.unit,
    formula: dto.formula,
    completeness: dto.completeness,
    missingReason: dto.missingReason,
  }
}

export function toDashboardView(dto: S['Dashboard']): DashboardView {
  const indicators: DashboardView['indicators'] = {}
  for (const indicator of dto.indicators) indicators[indicator.key] = toIndicatorView(indicator)
  return {
    periodStart: dto.periodStart,
    periodEnd: dto.periodEnd,
    activeCycle: dto.activeCycle
      ? {
          id: dto.activeCycle.id,
          name: dto.activeCycle.name,
          statusLabel: CYCLE_STATUS_LABELS[dto.activeCycle.status],
          plannedStartDate: dto.activeCycle.plannedStartDate,
        }
      : null,
    indicators,
  }
}

export function useDashboard(organizationId: string) {
  return useQuery({
    queryKey: queryKeys.scoped(organizationId, 'dashboard'),
    queryFn: async () =>
      toDashboardView(unwrap(await farmClient().GET('/organizations/{organizationId}/dashboard', { params: { path: { organizationId } } }))),
  })
}
