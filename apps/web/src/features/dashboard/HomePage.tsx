import { Link } from 'react-router'
import { isApiError } from '../../api/errors.ts'
import { useActiveOrganization } from '../../app/organizationContext.ts'
import { orgPath } from '../../app/paths.ts'
import { ErrorState } from '../../components/ErrorState.tsx'
import { Card, List, ListRow } from '../../components/Page.tsx'
import { PageState } from '../../design-system/components/PageState.tsx'
import { StatusTag } from '../../design-system/components/StatusTag.tsx'
import { CYCLE_STATUS_TONES } from '../../domain/labels.ts'
import { formatDate, unitLabel } from '../../lib/format.ts'
import { openCycles, useCycles } from '../farm/api.ts'
import { useIsDesktop } from '../../lib/useMediaQuery.ts'
import { useDashboard } from './api.ts'
import { HomeDesktop } from './HomeDesktop.tsx'
import { IndicatorFigure } from './IndicatorFigure.tsx'
import styles from './HomePage.module.css'

/** Inicio (M05, D03): ciclo activo y cifras del panel. */
export function HomePage() {
  const { organization } = useActiveOrganization()
  const dashboard = useDashboard(organization.id)
  const cycles = useCycles(organization.id)
  const desktop = useIsDesktop()

  // Se espera también a los ciclos para no pintar el Inicio en dos tiempos.
  if (dashboard.isPending || cycles.isPending) return <PageState kind="loading" loadingLabel="Cargando el inicio…" />
  if (dashboard.isError && isApiError(dashboard.error) && dashboard.error.status === 404) {
    return (
      <PageState
        kind="empty"
        title="Panel no disponible"
        description="Puedes continuar con la configuración de la finca, las unidades productivas y los cultivos."
        action={
          <Link to={orgPath(organization.id, 'configurar')} className="app-button-link" data-variant="primary">
            Abrir la configuración
          </Link>
        }
      />
    )
  }
  if (dashboard.isError) return <ErrorState error={dashboard.error} onRetry={() => dashboard.refetch()} retrying={dashboard.isFetching} />

  const { activeCycle, indicators } = dashboard.data
  if (!activeCycle) {
    return (
      <PageState
        kind="empty"
        title="Todavía no hay un ciclo en curso"
        description="Cuando la organización tenga un ciclo activo, aquí verás su producción, existencias, costos e ingresos. Una organización nueva empieza vacía: crea la finca, la unidad productiva, el cultivo y el ciclo."
        action={
          <Link to={orgPath(organization.id, 'configurar')} className="app-button-link" data-variant="primary">
            Completar la configuración
          </Link>
        }
      />
    )
  }

  if (desktop) return <HomeDesktop view={dashboard.data} cycles={cycles.data ?? []} />

  const productionUnit = indicators.production?.unit
  const perUnit = productionUnit && productionUnit !== 'DOP' ? unitLabel(productionUnit, 1) : 'unidad'
  const open = cycles.data ? openCycles(cycles.data) : []

  return (
    <div className="app-stack">
      <h1 className="visually-hidden">Inicio de {organization.name}</h1>
      <section className={styles.band} aria-label="Ciclo actual">
        <div className={styles.bandText}>
          <p className={styles.eyebrow}>
            {activeCycle
              ? `Ciclo actual${activeCycle.plannedStartDate ? ` · desde ${formatDate(activeCycle.plannedStartDate)}` : ''}`
              : 'Sin ciclo activo'}
          </p>
          <p className={styles.headline}>{activeCycle ? activeCycle.name : 'No hay un ciclo en curso'}</p>
          {activeCycle ? (
            <p className={styles.status}>
              Estado: <strong>{activeCycle.statusLabel}</strong> ·{' '}
              <Link to={orgPath(organization.id, 'ciclos', activeCycle.id)} className={styles.bandLink}>
                Ver detalle del ciclo
              </Link>
            </p>
          ) : null}
        </div>
        <div className={styles.bandFigures}>
          <IndicatorFigure label="Producción" indicator={indicators.production} onDark size="m" />
          <IndicatorFigure label="Disponible" indicator={indicators.onHand} onDark size="m" />
        </div>
      </section>

      <div className={styles.figures}>
        <Card>
          <IndicatorFigure label="Costos registrados · RD$" indicator={indicators.costs} />
        </Card>
        <Card>
          <IndicatorFigure label="Ingresos · RD$" indicator={indicators.income} />
        </Card>
        <Card>
          <IndicatorFigure label={`Costo por ${perUnit} · RD$`} indicator={indicators.costPerUnit} />
        </Card>
        <Card>
          <IndicatorFigure label="Margen · RD$" indicator={indicators.partialMargin} accent />
        </Card>
      </div>

      {open.length ? (
        <Card title="Ciclos activos" action={<Link to={orgPath(organization.id, 'finca')} className="app-link">Ver todos</Link>}>
          <List label="Ciclos activos">
            {open.map((cycle) => (
              <ListRow
                key={cycle.id}
                to={orgPath(organization.id, 'ciclos', cycle.id)}
                trailing={<StatusTag tone={CYCLE_STATUS_TONES[cycle.status]}>{cycle.statusLabel}</StatusTag>}
              >
                <strong>{cycle.name}</strong>
                <span className="app-muted">
                  {cycle.cropNames.join(', ')}
                  {cycle.plannedStartDate ? ` · desde ${formatDate(cycle.plannedStartDate)}` : ''}
                </span>
              </ListRow>
            ))}
          </List>
        </Card>
      ) : null}
    </div>
  )
}
