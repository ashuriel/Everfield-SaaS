import { useParams } from 'react-router'
import { useActiveOrganization } from '../../app/organizationContext.ts'
import { orgPath } from '../../app/paths.ts'
import { ErrorState } from '../../components/ErrorState.tsx'
import { Card, List, ListRow, PageHeader } from '../../components/Page.tsx'
import { Quantity } from '../../components/Quantity.tsx'
import { PageState } from '../../design-system/components/PageState.tsx'
import { useFarm, useProductionUnits } from './api.ts'

/** Detalle de finca con sus unidades productivas (M23, D18). */
export function FarmDetailPage() {
  const { organization } = useActiveOrganization()
  const { farmId = '' } = useParams()
  const farm = useFarm(organization.id, farmId)
  const units = useProductionUnits(organization.id, farmId)
  const back = { to: orgPath(organization.id, 'finca'), label: 'Finca y ciclos' }

  if (farm.isPending) return <PageState kind="loading" loadingLabel="Cargando la finca…" />
  if (farm.isError) {
    return (
      <>
        <PageHeader title="Finca" back={back} />
        <ErrorState error={farm.error} onRetry={() => farm.refetch()} retrying={farm.isFetching} />
      </>
    )
  }

  return (
    <div className="app-stack">
      <PageHeader
        eyebrow="Finca"
        title={farm.data.name}
        back={back}
        description={
          <>
            {farm.data.locality} · <Quantity value={farm.data.area} missing="Sin área registrada" />
          </>
        }
      />
      <Card title="Unidades productivas">
        {units.isPending ? (
          <PageState kind="loading" loadingLabel="Cargando unidades productivas…" />
        ) : units.isError ? (
          <ErrorState error={units.error} onRetry={() => units.refetch()} retrying={units.isFetching} />
        ) : units.data.length === 0 ? (
          <PageState kind="empty" title="Esta finca no tiene unidades productivas" description="Parcelas, lotes o viveros aparecerán aquí." />
        ) : (
          <List label="Unidades productivas">
            {units.data.map((unit) => (
              <ListRow
                key={unit.id}
                trailing={
                  <span className="app-muted">
                    {unit.activeCycleCount} {unit.activeCycleCount === 1 ? 'ciclo activo' : 'ciclos activos'}
                  </span>
                }
              >
                <strong>{unit.name}</strong>
                <span>
                  {unit.unitClassLabel} · {unit.unitTypeLabel}
                </span>
                <span className="app-muted">
                  Código {unit.code} · <Quantity value={unit.area} missing="Sin área registrada" />
                </span>
              </ListRow>
            ))}
          </List>
        )}
      </Card>
    </div>
  )
}
