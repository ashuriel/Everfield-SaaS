import { Link } from 'react-router'
import { useActiveOrganization } from '../../app/organizationContext.ts'
import { orgPath } from '../../app/paths.ts'
import { ErrorState } from '../../components/ErrorState.tsx'
import { Card, PageHeader } from '../../components/Page.tsx'
import { Money } from '../../components/Quantity.tsx'
import { PageState } from '../../design-system/components/PageState.tsx'
import { formatDate, formatQuantity } from '../../lib/format.ts'
import { useSales } from './api.ts'
import { INTERNAL_RECEIPT } from './receipt.ts'
import styles from './SalesPage.module.css'


/** Ventas (M17, D08): de la más reciente a la más antigua. */
export function SalesPage() {
  const { organization } = useActiveOrganization()
  const sales = useSales(organization.id)
  const newSale = (
    <Link to={orgPath(organization.id, 'ventas', 'nueva')} className="app-button-link" data-variant="primary">
      Registrar venta
    </Link>
  )
  const header = <PageHeader eyebrow={organization.name} title="Ventas" actions={sales.data?.length ? newSale : undefined} />

  if (sales.isPending) {
    return (
      <>
        {header}
        <PageState kind="loading" loadingLabel="Cargando ventas…" />
      </>
    )
  }
  if (sales.isError) {
    return (
      <>
        {header}
        <ErrorState error={sales.error} onRetry={() => sales.refetch()} retrying={sales.isFetching} />
      </>
    )
  }
  if (sales.data.length === 0) {
    return (
      <>
        {header}
        <PageState
          kind="empty"
          title="Aún no hay ventas"
          description="Aquí aparecen las ventas registradas, con su producto, cantidad, comprador e importe."
          action={newSale}
        />
      </>
    )
  }

  return (
    <div className="app-stack">
      {header}
      <Card title={`${sales.data.length} ${sales.data.length === 1 ? 'venta' : 'ventas'}`}>
        <ul className={styles.list} aria-label="Ventas">
          {sales.data.map((sale) => (
            <li key={sale.id} id={`venta-${sale.id}`} className={styles.sale}>
              <div className={styles.main}>
                <strong>{sale.lines.map((line) => line.itemName).join(', ')}</strong>
                <span>
                  {sale.lines.map((line) => formatQuantity(line.quantity.value, line.quantity.unit)).join(', ')} · {sale.buyerName}
                </span>
                <span className="app-muted">
                  {formatDate(sale.soldOn)} · {sale.code} · {INTERNAL_RECEIPT}
                </span>
              </div>
              <strong className={styles.total}>
                <Money value={sale.total} />
              </strong>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  )
}
