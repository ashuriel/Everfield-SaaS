import { useActiveOrganization } from '../../app/organizationContext.ts'
import { orgPath } from '../../app/paths.ts'
import { ErrorState } from '../../components/ErrorState.tsx'
import { Card, List, ListRow, PageHeader } from '../../components/Page.tsx'
import { Quantity } from '../../components/Quantity.tsx'
import { PageState } from '../../design-system/components/PageState.tsx'
import { StatusTag } from '../../design-system/components/StatusTag.tsx'
import { CYCLE_STATUS_TONES } from '../../domain/labels.ts'
import { TableList } from '../../components/TableList.tsx'
import type { CycleSummaryView, FarmView } from '../../domain/models.ts'
import { formatDate, formatQuantity } from '../../lib/format.ts'
import { useIsDesktop } from '../../lib/useMediaQuery.ts'
import { useCycles, useFarms } from './api.ts'

const plural = (count: number, one: string, other: string) => `${count} ${count === 1 ? one : other}`

/** Resumen lateral de escritorio (D17): totales de lo que ya muestra la página. */
function FarmSummary({ farms, cycles }: { farms: FarmView[]; cycles: CycleSummaryView[] }) {
  const units = farms.reduce((sum, farm) => sum + farm.productionUnitCount, 0)
  const open = cycles.filter((cycle) => cycle.status === 'activo' || cycle.status === 'en_cosecha').length
  const areaUnit = farms.find((farm) => farm.area)?.area?.unit
  const sameUnit = farms.every((farm) => !farm.area || farm.area.unit === areaUnit)
  const area = areaUnit && sameUnit ? farms.reduce((sum, farm) => sum + (farm.area?.value ?? 0), 0) : null
  return (
    <Card title="Resumen">
      <div className="app-summary">
        <dl>
          <div>
            <dt>Fincas</dt>
            <dd>{farms.length}</dd>
          </div>
          <div>
            <dt>Área registrada</dt>
            <dd>{area !== null && areaUnit ? formatQuantity(area, areaUnit) : <span className="app-muted">Sin área registrada</span>}</dd>
          </div>
          <div>
            <dt>Unidades productivas</dt>
            <dd>{units}</dd>
          </div>
          <div>
            <dt>Ciclos en curso</dt>
            <dd>
              {open} de {cycles.length}
            </dd>
          </div>
        </dl>
      </div>
    </Card>
  )
}

/** Finca y ciclos (M07, D04): fincas con localidad y área, y ciclos con su estado. */
export function FarmPage() {
  const { organization } = useActiveOrganization()
  const farms = useFarms(organization.id)
  const cycles = useCycles(organization.id)
  const desktop = useIsDesktop()

  const cards = (
    <>
      <Card title="Fincas">
        {farms.isPending ? (
          <PageState kind="loading" loadingLabel="Cargando fincas…" />
        ) : farms.isError ? (
          <ErrorState error={farms.error} onRetry={() => farms.refetch()} retrying={farms.isFetching} />
        ) : farms.data.length === 0 ? (
          <PageState kind="empty" title="Todavía no hay fincas" description="Las fincas de la organización aparecerán aquí." />
        ) : desktop ? (
          <TableList
            label="Fincas"
            columns={[
              { label: 'Finca', width: 'minmax(0, 1.4fr)' },
              { label: 'Localidad' },
              { label: 'Área', align: 'end' },
              { label: 'Unidades productivas', align: 'end' },
              { label: 'Ciclos activos', align: 'end' },
            ]}
            rows={farms.data.map((farm) => ({
              id: farm.id,
              to: orgPath(organization.id, 'fincas', farm.id),
              cells: [
                farm.name,
                farm.locality,
                <Quantity key="area" value={farm.area} missing="Sin área registrada" />,
                farm.productionUnitCount,
                farm.activeCycleCount,
              ],
            }))}
          />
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
        ) : desktop ? (
          <TableList
            label="Ciclos"
            columns={[
              { label: 'Ciclo', width: 'minmax(0, 1.4fr)' },
              { label: 'Cultivos' },
              { label: 'Unidades', align: 'end', width: '7rem' },
              { label: 'Inicio previsto', width: '9rem' },
              { label: 'Estado', width: '10rem' },
            ]}
            rows={cycles.data.map((cycle) => ({
              id: cycle.id,
              to: orgPath(organization.id, 'ciclos', cycle.id),
              cells: [
                cycle.name,
                cycle.cropNames.join(', ') || 'Sin cultivos asignados',
                cycle.unitCount,
                formatDate(cycle.plannedStartDate) ?? 'Sin fecha',
                <StatusTag key="estado" tone={CYCLE_STATUS_TONES[cycle.status]}>
                  {cycle.statusLabel}
                </StatusTag>,
              ],
            }))}
          />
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
    </>
  )

  return (
    <div className="app-stack">
      <PageHeader eyebrow={organization.name} title="Finca y ciclos" />
      {desktop && farms.data && cycles.data ? (
        <div className="app-with-aside">
          <div className="app-stack">{cards}</div>
          <aside aria-label="Resumen de la finca">
            <FarmSummary farms={farms.data} cycles={cycles.data} />
          </aside>
        </div>
      ) : (
        cards
      )}
    </div>
  )
}
