import { useEffect } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import { useActiveOrganization } from '../../app/organizationContext.ts'
import { orgPath } from '../../app/paths.ts'
import { ErrorState } from '../../components/ErrorState.tsx'
import { Card, PageHeader } from '../../components/Page.tsx'
import { Figure } from '../../design-system/components/Figure.tsx'
import { PageState } from '../../design-system/components/PageState.tsx'
import { Icon } from '../../design-system/icons/Icon.tsx'
import type { InventoryMovementView } from '../../domain/models.ts'
import { formatDate, formatQuantity } from '../../lib/format.ts'
import { useActivities } from '../activity/api.ts'
import { useHarvests, useInventoryItem, useMovements } from './api.ts'
import styles from './ItemDetailPage.module.css'

function sign(movement: InventoryMovementView): string {
  return movement.direction === 'in' ? '+' : movement.direction === 'out' ? '−' : ''
}

/** Detalle de un artículo con sus movimientos (M16). */
export function ItemDetailPage() {
  const { organization } = useActiveOrganization()
  const { itemId = '' } = useParams()
  const { hash } = useLocation()
  const item = useInventoryItem(organization.id, itemId)
  const movements = useMovements(organization.id, itemId)
  const harvests = useHarvests(organization.id)
  const activities = useActivities(organization.id)
  const back = { to: orgPath(organization.id, 'inventario'), label: 'Inventario' }

  // Enlace desde la confirmación de cosecha: llevar el foco al movimiento.
  useEffect(() => {
    if (!hash || !movements.data) return
    document.getElementById(hash.slice(1))?.focus()
  }, [hash, movements.data])

  if (item.isPending) return <PageState kind="loading" loadingLabel="Cargando el artículo…" />
  if (item.isError) {
    return (
      <>
        <PageHeader title="Artículo" back={back} />
        <ErrorState error={item.error} onRetry={() => item.refetch()} retrying={item.isFetching} />
      </>
    )
  }
  const { item: data } = item.data

  function origin(movement: InventoryMovementView) {
    if (!movement.sourceId) return <span>{movement.sourceLabel}</span>
    if (movement.sourceType === 'lote_cosecha') {
      const harvest = harvests.data?.find((candidate) => candidate.id === movement.sourceId)
      return harvest ? (
        <Link to={orgPath(organization.id, 'ciclos', harvest.cycleId)} className="app-link">
          Cosecha del {formatDate(harvest.harvestedOn)}
        </Link>
      ) : (
        <span>{movement.sourceLabel}</span>
      )
    }
    if (movement.sourceType === 'detalle_venta') {
      return (
        <Link to={`${orgPath(organization.id, 'ventas')}#venta-${movement.sourceId}`} className="app-link">
          Ver la venta
        </Link>
      )
    }
    if (movement.sourceType === 'labor_campo') {
      const activity = activities.data?.find((candidate) => candidate.id === movement.sourceId)
      return activity ? <span>{`${activity.activityTypeLabel} del ${formatDate(activity.performedOn)}`}</span> : <span>{movement.sourceLabel}</span>
    }
    return <span>{movement.sourceLabel}</span>
  }

  return (
    <div className="app-stack">
      <PageHeader eyebrow={data.itemTypeLabel} title={data.name} back={back} description={`Código ${data.sku}`} />
      <Card>
        <Figure label="Disponible" value={data.onHand.value} format="quantity" unit={data.onHand.unit} missingReason="No hay saldo registrado." />
      </Card>
      <Card title="Movimientos">
        {movements.isPending ? (
          <PageState kind="loading" loadingLabel="Cargando movimientos…" />
        ) : movements.isError ? (
          <ErrorState error={movements.error} onRetry={() => movements.refetch()} />
        ) : movements.data.length === 0 ? (
          <p className="app-muted">Este artículo todavía no tiene movimientos.</p>
        ) : (
          <ol className={styles.movements} aria-label="Movimientos">
            {movements.data.map((movement) => (
              <li key={movement.id} id={`mov-${movement.id}`} tabIndex={-1} className={styles.movement}>
                <span className={styles.icon} data-direction={movement.direction}>
                  <Icon name={movement.direction === 'in' ? 'cosecha' : movement.direction === 'out' ? 'ventas' : 'reintentar'} />
                </span>
                <span className={styles.main}>
                  <strong>{movement.movementTypeLabel}</strong>
                  <span className="app-muted">
                    {formatDate(movement.occurredAt)}
                    {movement.actorName ? ` · ${movement.actorName}` : ''}
                  </span>
                  <span>Origen: {origin(movement)}</span>
                </span>
                <span className={styles.amount}>
                  <strong>
                    {sign(movement)}
                    {formatQuantity(movement.quantity.value, movement.quantity.unit)}
                  </strong>
                  <span className="app-muted">Saldo {formatQuantity(movement.balanceAfter, movement.quantity.unit) ?? 'sin dato'}</span>
                </span>
              </li>
            ))}
          </ol>
        )}
      </Card>
    </div>
  )
}
