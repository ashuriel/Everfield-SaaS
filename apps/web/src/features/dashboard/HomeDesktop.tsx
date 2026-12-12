import { Link } from 'react-router'
import { useActiveOrganization } from '../../app/organizationContext.ts'
import { orgPath } from '../../app/paths.ts'
import { Card } from '../../components/Page.tsx'
import { Icon } from '../../design-system/icons/Icon.tsx'
import { StatusTag } from '../../design-system/components/StatusTag.tsx'
import { Surcos } from '../../design-system/components/Surcos.tsx'
import { CYCLE_STATUS_TONES } from '../../domain/labels.ts'
import type { CycleSummaryView, DashboardView } from '../../domain/models.ts'
import { formatDate, formatMoney, formatQuantity, unitLabel } from '../../lib/format.ts'
import { useActivities } from '../activity/api.ts'
import { openCycles, useCatalog } from '../farm/api.ts'
import { useHarvests } from '../inventory/api.ts'
import { useSales } from '../sales/api.ts'
import { COST_CATEGORY_ORDER, cyclesExportHref } from './api.ts'
import styles from './HomeDesktop.module.css'
import { IndicatorFigure } from './IndicatorFigure.tsx'
import { cycleSummary, greeting, groupByDay, moneyPhrase, percentOf, type LogEntry } from './summary.ts'

const SETUP_STEP_LABELS: Record<string, string> = { farm: 'la finca', productionUnit: 'la unidad productiva', crop: 'el cultivo' }

/** Color por categoría, fijo (la serie sigue a la categoría, no a su posición). */
function seriesColor(category: string): string {
  const index = (COST_CATEGORY_ORDER as readonly string[]).indexOf(category)
  return `var(--color-series-${index === -1 ? 5 : index + 1})`
}

function CycleAccount({ view }: { view: DashboardView }) {
  const { income, costs, partialMargin, costPerUnit, production } = view.indicators
  const productionUnit = production?.unit
  const perUnit = productionUnit && productionUnit !== 'DOP' ? unitLabel(productionUnit, 1) : 'unidad'
  return (
    <Card title="La cuenta del ciclo">
      <div className={styles.equation}>
        <IndicatorFigure label="Ingresos · RD$" indicator={income} />
        <span className={styles.operator} aria-hidden="true">−</span>
        <span className="visually-hidden">menos</span>
        <IndicatorFigure label="Costos · RD$" indicator={costs} />
        <span className={styles.operator} aria-hidden="true">=</span>
        <span className="visually-hidden">igual a</span>
        <IndicatorFigure label="Margen · RD$" indicator={partialMargin} accent />
      </div>
      <div className={styles.secondary}>
        <IndicatorFigure label={`Costo por ${perUnit} · RD$`} indicator={costPerUnit} size="m" />
      </div>
    </Card>
  )
}

function MoneyBreakdown({ view }: { view: DashboardView }) {
  const slices = view.costBreakdown
  const total = slices.reduce((sum, slice) => sum + slice.value, 0)
  return (
    <Card title="En qué se va el dinero">
      <p className={styles.phrase}>{moneyPhrase(slices)}</p>
      {slices.length ? (
        <>
          <div className={styles.bar} aria-hidden="true">
            {slices.map((slice) => (
              <span
                key={slice.category}
                className={styles.segment}
                style={{ flexGrow: slice.value, background: seriesColor(slice.category) }}
                title={`${slice.label}: ${formatMoney(slice.value)} (${percentOf(slice.value, total)} %)`}
              />
            ))}
          </div>
          <ul className={styles.legend} aria-label="Costos por categoría">
            {slices.map((slice) => (
              <li key={slice.category}>
                <span className={styles.swatch} style={{ background: seriesColor(slice.category) }} aria-hidden="true" />
                <span className={styles.legendLabel}>{slice.label}</span>
                <span className={styles.legendValue}>
                  {formatMoney(slice.value)} · {percentOf(slice.value, total)} %
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </Card>
  )
}

function CyclesTable({ cycles }: { cycles: CycleSummaryView[] }) {
  const { organization } = useActiveOrganization()
  return (
    <Card title="Ciclos en curso" action={<Link to={orgPath(organization.id, 'finca')} className="app-link">Ver todos</Link>}>
      {cycles.length ? (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <caption className="visually-hidden">Ciclos activos o en cosecha</caption>
            <thead>
              <tr>
                <th scope="col">Ciclo</th>
                <th scope="col">Cultivos</th>
                <th scope="col">Unidades</th>
                <th scope="col">Inicio</th>
                <th scope="col">Estado</th>
              </tr>
            </thead>
            <tbody>
              {cycles.map((cycle) => (
                <tr key={cycle.id}>
                  <th scope="row">
                    <Link to={orgPath(organization.id, 'ciclos', cycle.id)} className="app-link">
                      {cycle.name}
                    </Link>
                  </th>
                  <td>{cycle.cropNames.join(', ') || 'Sin cultivos'}</td>
                  <td className={styles.numeric}>{cycle.unitCount}</td>
                  <td>{formatDate(cycle.plannedStartDate) ?? 'Sin fecha'}</td>
                  <td>
                    <StatusTag tone={CYCLE_STATUS_TONES[cycle.status]}>{cycle.statusLabel}</StatusTag>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="app-muted">No hay ciclos activos.</p>
      )}
    </Card>
  )
}

interface AttentionItem {
  id: string
  text: string
  to: string
  action: string
}

function Attention({ view }: { view: DashboardView }) {
  const { organization } = useActiveOrganization()
  const admin = organization.role === 'admin'
  const items: AttentionItem[] = []
  if (view.setupMissing.length) {
    items.push({
      id: 'setup',
      text: `Falta completar la configuración: ${view.setupMissing.map((step) => SETUP_STEP_LABELS[step] ?? step).join(', ')}.`,
      to: orgPath(organization.id, 'configurar'),
      action: 'Completar la configuración',
    })
  }
  if (view.cropsWithoutProduct.length) {
    items.push({
      id: 'products',
      text: `${view.cropsWithoutProduct.join(', ')} no ${view.cropsWithoutProduct.length === 1 ? 'tiene' : 'tienen'} producto de inventario: su cosecha no podría entrar al inventario.`,
      to: orgPath(organization.id, 'configurar'),
      action: 'Revisar la configuración',
    })
  }
  const onHand = view.indicators.onHand
  if (onHand?.value != null && onHand.value > 0) {
    items.push({
      id: 'unsold',
      text: `Quedan ${formatQuantity(onHand.value, onHand.unit)} de producto sin vender.`,
      to: admin ? orgPath(organization.id, 'ventas', 'nueva') : orgPath(organization.id, 'inventario'),
      action: admin ? 'Registrar venta' : 'Ver inventario',
    })
  }
  for (const cycle of view.cyclesWithoutCosts) {
    items.push({
      id: `costs-${cycle.id}`,
      text: `${cycle.name} no tiene costos registrados: el costo por unidad y el margen no se pueden calcular.`,
      to: orgPath(organization.id, 'ciclos', cycle.id),
      action: 'Ver el ciclo',
    })
  }
  return (
    <Card title="Pide tu atención" tone="aviso">
      {items.length ? (
        <ul className={styles.attention} aria-label="Pendientes">
          {items.map((item) => (
            <li key={item.id}>
              <Icon name="alerta" />
              <div>
                <p>{item.text}</p>
                <Link to={item.to} className="app-link">
                  {item.action}
                </Link>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="app-muted">Nada pendiente por ahora.</p>
      )}
    </Card>
  )
}

function Logbook() {
  const { organization } = useActiveOrganization()
  const activities = useActivities(organization.id)
  const harvests = useHarvests(organization.id)
  const sales = useSales(organization.id, { enabled: organization.role === 'admin' })
  const entries: LogEntry[] = [
    ...(activities.data ?? []).map((activity) => ({
      id: `labor-${activity.id}`,
      day: activity.performedOn,
      kind: 'labor' as const,
      kindLabel: 'Labor',
      text: `${activity.activityTypeLabel}${activity.inputs.length ? ` con ${activity.inputs.map((input) => input.itemName).join(', ')}` : ''}`,
    })),
    ...(harvests.data ?? []).map((harvest) => ({
      id: `cosecha-${harvest.id}`,
      day: harvest.harvestedOn,
      kind: 'cosecha' as const,
      kindLabel: 'Cosecha',
      text: `${harvest.harvestTypeLabel}: ${formatQuantity(harvest.produced.value, harvest.produced.unit) ?? 'sin cantidad'}`,
      to: orgPath(organization.id, 'ciclos', harvest.cycleId),
    })),
    ...(sales.data ?? []).map((sale) => ({
      id: `venta-${sale.id}`,
      day: sale.soldOn,
      kind: 'venta' as const,
      kindLabel: 'Venta',
      text: `${sale.lines.map((line) => formatQuantity(line.quantity.value, line.quantity.unit)).join(', ')} a ${sale.buyerName} · ${formatMoney(sale.total) ?? 'importe sin calcular'}`,
      to: `${orgPath(organization.id, 'ventas')}#venta-${sale.id}`,
    })),
  ]
  const days = groupByDay(entries)
  const loading = activities.isPending || harvests.isPending
  return (
    <Card title="Bitácora de la finca">
      {loading ? (
        <p className="app-muted">Cargando la bitácora…</p>
      ) : days.length === 0 ? (
        <p className="app-muted">Aún no hay labores, cosechas ni ventas registradas.</p>
      ) : (
        <div className={styles.logbook}>
          {days.map((day) => (
            <section key={day.day} aria-label={day.label}>
              <h3 className={styles.logDay}>{day.label}</h3>
              <ul className={styles.logList}>
                {day.entries.map((entry) => (
                  <li key={entry.id} className={styles.logEntry} data-kind={entry.kind}>
                    <span className={styles.logKind}>{entry.kindLabel}</span>
                    {entry.to ? (
                      <Link to={entry.to} className={styles.logText}>
                        {entry.text}
                      </Link>
                    ) : (
                      <span className={styles.logText}>{entry.text}</span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </Card>
  )
}

/** Inicio de escritorio (≥ 1024 px, D16): banda con resumen y dos columnas. */
export function HomeDesktop({ view, cycles }: { view: DashboardView; cycles: CycleSummaryView[] }) {
  const { organization } = useActiveOrganization()
  const catalog = useCatalog(organization.id)
  const farms = catalog.data?.farms ?? []
  const place = farms.length === 1 ? farms[0]!.data.name : organization.name
  const active = view.activeCycle
  return (
    <div className="app-stack">
      <h1 className="visually-hidden">Inicio de {organization.name}</h1>
      <section className={`${styles.band} surcos-host`} aria-label="Ciclo actual">
        <Surcos tono="oscuro" />
        <div className={styles.bandText}>
          <p className={styles.greeting}>
            {greeting()}. Así va {place}
          </p>
          <p className={styles.summary}>{cycleSummary(view)}</p>
          {active ? (
            <p className={styles.cycleLine}>
              Ciclo actual: <strong>{active.name}</strong> · {active.statusLabel}
              {active.plannedStartDate ? ` · desde ${formatDate(active.plannedStartDate)}` : ''} ·{' '}
              <Link to={orgPath(organization.id, 'ciclos', active.id)} className={styles.bandLink}>
                Ver detalle del ciclo
              </Link>
            </p>
          ) : null}
          <div className={styles.bandFigures}>
            <IndicatorFigure label="Producción" indicator={view.indicators.production} onDark size="m" />
            <IndicatorFigure label="Disponible" indicator={view.indicators.onHand} onDark size="m" />
          </div>
        </div>
        <a href={cyclesExportHref(organization.id)} className={styles.export} download>
          <Icon name="descargar" />
          Exportar resumen (Excel)
        </a>
      </section>

      <div className={styles.columns}>
        <div className={styles.mainColumn}>
          <CycleAccount view={view} />
          <MoneyBreakdown view={view} />
          <CyclesTable cycles={openCycles(cycles)} />
        </div>
        <aside className={styles.sideColumn} aria-label="Pendientes y bitácora">
          <Attention view={view} />
          <Logbook />
        </aside>
      </div>
    </div>
  )
}
