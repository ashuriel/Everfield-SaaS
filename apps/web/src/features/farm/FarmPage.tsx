import { useActiveOrganization } from '../../app/organizationContext.ts'
import { orgPath } from '../../app/paths.ts'
import { ErrorState } from '../../components/ErrorState.tsx'
import { Card, List, ListRow, PageHeader } from '../../components/Page.tsx'
import { Quantity } from '../../components/Quantity.tsx'
import { PageState } from '../../design-system/components/PageState.tsx'
import { StatusTag } from '../../design-system/components/StatusTag.tsx'
import { CYCLE_STATUS_TONES } from '../../domain/labels.ts'
import { formatDate } from '../../lib/format.ts'
import { useCycles, useFarms } from './api.ts'

const plural = (count: number, one: string, other: string) => `${count} ${count === 1 ? one : other}`

/** Finca y ciclos (M07, D04): fincas con localidad y área, y ciclos con su estado. */
export function FarmPage() {
  const { organization } = useActiveOrganization()
  const farms = useFarms(organization.id)
  const cycles = useCycles(organization.id)

  return (
    <div className="app-stack">
      <PageHeader eyebrow={organization.name} title="Finca y ciclos" />

      <Card title="Fincas">
        {farms.isPending ? (
          <PageState kind="loading" loadingLabel="Cargando fincas…" />
        ) : farms.isError ? (
          <ErrorState error={farms.error} onRetry={() => farms.refetch()} retrying={farms.isFetching} />
        ) : farms.data.length === 0 ? (
          <PageState kind="empty" title="Todavía no hay fincas" description="Las fincas de la organización aparecerán aquí." />
        ) : (
          <List label="Fincas">
            {farms.data.map((farm) => (
              <ListRow key={farm.id} to={orgPath(organization.id, 'fincas', farm.id)}>
                <strong>{farm.name}</strong>
                <span className="app-muted">
                  {farm.locality} · <Quantity value={farm.area} missing="Sin área registrada" />
                </span>
                <span className="app-muted">
                  {plural(farm.productionUnitCount, 'unidad productiva', 'unidades productivas')} ·{' '}
                  {plural(farm.activeCycleCount, 'ciclo activo', 'ciclos activos')}
                </span>
              </ListRow>
            ))}
          </List>
        )}
      </Card>

      <Card title="Ciclos">
        {cycles.isPending ? (
          <PageState kind="loading" loadingLabel="Cargando ciclos…" />
        ) : cycles.isError ? (
          <ErrorState error={cycles.error} onRetry={() => cycles.refetch()} retrying={cycles.isFetching} />
        ) : cycles.data.length === 0 ? (
          <PageState kind="empty" title="Todavía no hay ciclos" description="Los ciclos productivos de la organización aparecerán aquí." />
        ) : (
          <List label="Ciclos">
            {cycles.data.map((cycle) => (
              <ListRow
                key={cycle.id}
                to={orgPath(organization.id, 'ciclos', cycle.id)}
                trailing={<StatusTag tone={CYCLE_STATUS_TONES[cycle.status]}>{cycle.statusLabel}</StatusTag>}
              >
                <strong>{cycle.name}</strong>
                <span className="app-muted">
                  {cycle.cropNames.join(', ') || 'Sin cultivos asignados'} · {plural(cycle.unitCount, 'unidad', 'unidades')}
                </span>
                <span className="app-muted">
                  {cycle.plannedStartDate ? `Inicio previsto: ${formatDate(cycle.plannedStartDate)}` : 'Sin fecha de inicio prevista'}
                </span>
              </ListRow>
            ))}
          </List>
        )}
      </Card>
    </div>
  )
}
