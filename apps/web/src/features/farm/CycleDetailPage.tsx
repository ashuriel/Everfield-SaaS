import { useParams } from 'react-router'
import { useActiveOrganization } from '../../app/organizationContext.ts'
import { orgPath } from '../../app/paths.ts'
import { ErrorState } from '../../components/ErrorState.tsx'
import { Card, List, ListRow, PageHeader } from '../../components/Page.tsx'
import { Quantity } from '../../components/Quantity.tsx'
import { Figure } from '../../design-system/components/Figure.tsx'
import { PageState } from '../../design-system/components/PageState.tsx'
import { StatusTag } from '../../design-system/components/StatusTag.tsx'
import { CYCLE_STATUS_TONES } from '../../domain/labels.ts'
import type { CycleUnitView } from '../../domain/models.ts'
import { formatDate, formatNumber, formatQuantity } from '../../lib/format.ts'
import { useActivities } from '../activity/api.ts'
import { useHarvests } from '../inventory/api.ts'
import { useCycle } from './api.ts'
import styles from './CycleDetailPage.module.css'

function allocation(crop: CycleUnitView['crops'][number]): string {
  if (crop.allocatedArea && crop.allocatedArea.value !== null) return formatQuantity(crop.allocatedArea.value, crop.allocatedArea.unit) ?? ''
  if (crop.allocatedFraction !== null) return `${formatNumber(crop.allocatedFraction * 100, { maximumFractionDigits: 0 })} % de la unidad`
  return 'Sin área registrada'
}

/** Detalle del ciclo (M09, D05): unidades con cultivos, labores, cosechas y totales. */
export function CycleDetailPage() {
  const { organization } = useActiveOrganization()
  const { cycleId = '' } = useParams()
  const cycle = useCycle(organization.id, cycleId)
  const activities = useActivities(organization.id, cycleId)
  const harvests = useHarvests(organization.id, cycleId)
  const back = { to: orgPath(organization.id, 'finca'), label: 'Finca y ciclos' }

  if (cycle.isPending) return <PageState kind="loading" loadingLabel="Cargando el ciclo…" />
  if (cycle.isError) {
    return (
      <>
        <PageHeader title="Ciclo" back={back} />
        <ErrorState error={cycle.error} onRetry={() => cycle.refetch()} retrying={cycle.isFetching} />
      </>
    )
  }
  const data = cycle.data

  return (
    <div className="app-stack">
      <PageHeader
        eyebrow="Ciclo"
        title={data.name}
        back={back}
        actions={<StatusTag tone={CYCLE_STATUS_TONES[data.status]}>{data.statusLabel}</StatusTag>}
        description={
          <>
            {data.plannedStartDate ? `Del ${formatDate(data.plannedStartDate)}` : 'Sin inicio previsto'}
            {data.plannedEndDate ? ` al ${formatDate(data.plannedEndDate)}` : ''}
            {data.statusReason ? ` · Motivo: ${data.statusReason}` : ''}
          </>
        }
      />

      <div className={styles.totals}>
        <Card>
          <Figure
            label="Cosechado"
            value={data.totals.harvested?.value ?? null}
            format="quantity"
            unit={data.totals.harvested?.unit}
            missingReason="Aún no hay cosechas en este ciclo."
          />
        </Card>
        <Card>
          <Figure label="Costos · RD$" value={data.totals.costs} format="money" missingReason="Aún no hay costos registrados." />
        </Card>
        <Card>
          <Figure label="Ingresos · RD$" value={data.totals.income} format="money" missingReason="Aún no hay ventas." />
        </Card>
      </div>

      <Card title="Unidades y cultivos">
        <List label="Unidades del ciclo">
          {data.units.map((unit) => (
            <ListRow key={unit.cycleUnitId}>
              <strong>{unit.productionUnitName}</strong>
              <span className="app-muted">
                {unit.farmName} · {unit.unitClassLabel}
              </span>
              <ul className={styles.crops} aria-label={`Cultivos de ${unit.productionUnitName}`}>
                {unit.crops.map((crop) => (
                  <li key={crop.cycleUnitCropId}>
                    {crop.cropName}
                    {crop.varietyName ? ` (${crop.varietyName})` : ''} · {allocation(crop)}
                  </li>
                ))}
              </ul>
            </ListRow>
          ))}
        </List>
      </Card>

      <Card title={`Labores (${data.totals.activityCount})`}>
        {activities.isPending ? (
          <PageState kind="loading" loadingLabel="Cargando labores…" />
        ) : activities.isError ? (
          <ErrorState error={activities.error} onRetry={() => activities.refetch()} />
        ) : activities.data.length === 0 ? (
          <p className="app-muted">Aún no hay labores en este ciclo.</p>
        ) : (
          <List label="Labores">
            {activities.data.map((activity) => (
              <ListRow key={activity.id} trailing={<span className="app-muted">{formatDate(activity.performedOn)}</span>}>
                <strong>{activity.activityTypeLabel}</strong>
                <span className="app-muted">
                  {activity.inputs.length
                    ? activity.inputs.map((input) => `${input.itemName}: ${formatQuantity(input.quantity.value, input.quantity.unit) ?? ''}`).join(' · ')
                    : 'Sin insumos'}
                </span>
              </ListRow>
            ))}
          </List>
        )}
      </Card>

      <Card title={`Cosechas (${data.totals.harvestCount})`}>
        {harvests.isPending ? (
          <PageState kind="loading" loadingLabel="Cargando cosechas…" />
        ) : harvests.isError ? (
          <ErrorState error={harvests.error} onRetry={() => harvests.refetch()} />
        ) : harvests.data.length === 0 ? (
          <p className="app-muted">Aún no hay cosechas en este ciclo.</p>
        ) : (
          <List label="Cosechas">
            {harvests.data.map((harvest) => (
              <ListRow key={harvest.id} trailing={<span className="app-muted">{formatDate(harvest.harvestedOn)}</span>}>
                <strong>
                  <Quantity value={harvest.produced} /> · {harvest.harvestTypeLabel}
                </strong>
                <span className="app-muted">
                  Comercializable {formatQuantity(harvest.marketable, harvest.produced.unit)} · rechazo{' '}
                  {formatQuantity(harvest.rejected, harvest.produced.unit)} · merma {formatQuantity(harvest.waste, harvest.produced.unit)}
                </span>
              </ListRow>
            ))}
          </List>
        )}
      </Card>
    </div>
  )
}
