/**
 * Adaptador del Inicio sobre getAgriculturalDashboard (agriculture.v1.json).
 *
 * La API devuelve `totals` como indicadores con `code` (produced, closing, cost, income,
 * costPerMarketableUnit…), `formula`, `missing` y `sourceIds`. Aquí se eligen los que
 * muestra el Inicio y se traduce el motivo de un valor nulo; nunca se convierte en 0.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { agricultureClient, unwrap } from '../../api/client.ts'
import { queryKeys } from '../../api/queryClient.ts'
import { CYCLE_STATUSES, known, type IndicatorKey } from '../../domain/contract.ts'
import { CYCLE_STATUS_LABELS } from '../../domain/labels.ts'
import type { DashboardView, IndicatorView } from '../../domain/models.ts'
import { formatQuantity, toNumber } from '../../lib/format.ts'
import { fetchCycles, firstIndicator, loadCatalog, type S } from '../farm/api.ts'

/** Motivos de `Indicator.missing` en español. */
export const MISSING_REASONS: Readonly<Record<string, string>> = {
  sin_cosecha_confirmada: 'Falta registrar una cosecha.',
  sin_ventas: 'Aún no hay ventas confirmadas.',
  sin_costos_confirmados: 'Aún no hay costos registrados.',
  sin_cantidad_comercializable: 'La cosecha no tiene cantidad comercializable.',
  sin_produccion_positiva: 'No hay producción positiva en el período.',
  requiere_conversion_unidades_mixtas: 'Las cosechas usan unidades distintas.',
  costo_sin_asignacion: 'Hay costos sin asignar a un ciclo.',
}

export function missingReason(code: string | null | undefined): string | null {
  if (!code) return null
  return MISSING_REASONS[code] ?? 'El indicador no se puede calcular con los datos registrados.'
}

function indicator(key: IndicatorKey, dto: S['Indicator'] | null, fallbackReason: string, unit?: string): IndicatorView {
  const value = toNumber(dto?.value)
  return {
    key,
    value,
    unit: unit ?? dto?.unit ?? '',
    formula: dto?.formula ?? null,
    completeness: value === null ? 'insufficient' : 'complete',
    missingReason: value === null ? (missingReason(dto?.missing) ?? fallbackReason) : null,
  }
}

const OPEN_STATES = new Set(['activo', 'en_cosecha'])

export function toDashboardView(
  report: S['AgriculturalReport'],
  cycles: S['CycleResponse'][],
  productItemIds: Set<string>,
): DashboardView {
  const totals = report.totals
  const active = cycles
    .filter((cycle) => OPEN_STATES.has(cycle.state))
    .sort((a, b) => (b.data.plannedStart ?? '').localeCompare(a.data.plannedStart ?? ''))[0]

  // Existencias de productos: saldo al cierre de los artículos que no son insumos.
  const closing = totals.filter((row) => row.code === 'closing' && row.itemId && productItemIds.has(row.itemId))
  const closingUnit = closing.find((row) => toNumber(row.value) !== null)?.unit
  const closingSum = closing
    .filter((row) => row.unit === closingUnit)
    .reduce<number | null>((sum, row) => {
      const value = toNumber(row.value)
      return value === null ? sum : (sum ?? 0) + value
    }, null)
  const onHand: IndicatorView = {
    key: 'onHand',
    value: closingSum,
    unit: closingUnit ?? '',
    formula: closing[0]?.formula ?? null,
    completeness: closingSum === null ? 'insufficient' : 'complete',
    missingReason: closingSum === null ? 'Aún no hay existencias de productos.' : null,
  }

  const costs = indicator('costs', firstIndicator(totals, 'cost'), 'Aún no hay costos registrados.')
  const income = indicator('income', firstIndicator(totals, 'income'), 'Aún no hay ventas confirmadas.')
  const unitCost = firstIndicator(totals, 'costPerMarketableUnit', (row) => !active || row.cycleId === active.id)
  const costPerUnit = indicator('costPerUnit', unitCost, 'Falta registrar una cosecha.', 'DOP')

  // Margen parcial = ingresos − costos (misma moneda). Parcial mientras quede producto sin vender.
  let partialMargin: IndicatorView
  if (income.value !== null && costs.value !== null && income.unit === costs.unit) {
    const unsold = onHand.value !== null && onHand.value > 0
    partialMargin = {
      key: 'partialMargin',
      value: income.value - costs.value,
      unit: income.unit,
      formula: 'Ingresos − costos registrados',
      completeness: unsold ? 'partial' : 'complete',
      missingReason: unsold ? `quedan ${formatQuantity(onHand.value, onHand.unit) ?? 'existencias'} por vender` : null,
    }
  } else {
    partialMargin = {
      key: 'partialMargin',
      value: null,
      unit: 'DOP',
      formula: 'Ingresos − costos registrados',
      completeness: 'insufficient',
      missingReason: income.value === null ? 'Falta registrar una venta.' : 'Faltan costos registrados.',
    }
  }

  const status = active ? known(CYCLE_STATUSES, active.state, 'activo') : null
  return {
    periodStart: report.filters.from,
    periodEnd: report.filters.to ?? report.generatedAt.slice(0, 10),
    activeCycle:
      active && status
        ? { id: active.id, name: active.data.name, statusLabel: CYCLE_STATUS_LABELS[status], plannedStartDate: active.data.plannedStart ?? null }
        : null,
    indicators: {
      production: indicator('production', firstIndicator(totals, 'produced'), 'Falta registrar una cosecha.'),
      onHand,
      costs,
      income,
      costPerUnit,
      partialMargin,
    },
  }
}

export function useDashboard(organizationId: string) {
  const queryClient = useQueryClient()
  return useQuery({
    queryKey: queryKeys.scoped(organizationId, 'dashboard'),
    queryFn: async () => {
      const api = agricultureClient()
      const path = { organizationId }
      const [report, cycles, items] = await Promise.all([
        api.GET('/api/v1/organizations/{organizationId}/dashboard', { params: { path } }).then(unwrap),
        fetchCycles(organizationId),
        api.GET('/api/v1/organizations/{organizationId}/inventory/items', { params: { path } }).then(unwrap),
        loadCatalog(queryClient, organizationId),
      ])
      const products = new Set(items.filter((item) => item.data && item.data.type !== 'insumo').map((item) => item.id))
      return toDashboardView(report, cycles, products)
    },
  })
}
