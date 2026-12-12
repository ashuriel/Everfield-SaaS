import { Link } from 'react-router'
import { useActiveOrganization } from '../../app/organizationContext.ts'
import { orgPath } from '../../app/paths.ts'
import { ErrorState } from '../../components/ErrorState.tsx'
import { Card, PageHeader } from '../../components/Page.tsx'
import { Money } from '../../components/Quantity.tsx'
import { TableList } from '../../components/TableList.tsx'
import { PageState } from '../../design-system/components/PageState.tsx'
import type { SaleView } from '../../domain/models.ts'
import { formatDate, formatMoney, formatQuantity } from '../../lib/format.ts'
import { useIsDesktop } from '../../lib/useMediaQuery.ts'
import { useSales } from './api.ts'
import { INTERNAL_RECEIPT } from './receipt.ts'
import styles from './SalesPage.module.css'

/** Resumen lateral de escritorio (D17): sumas de las ventas listadas. */
function SalesSummary({ sales }: { sales: SaleView[] }) {
  const totals = sales.map((sale) => sale.total).filter((value): value is number => value !== null)
  const byBuyer = new Map<string, number>()
  for (const sale of sales) byBuyer.set(sale.buyerName, (byBuyer.get(sale.buyerName) ?? 0) + (sale.total ?? 0))
  const top = [...byBuyer.entries()].sort((a, b) => b[1] - a[1])[0]
  return (
    <Card title="Resumen">
      <div className="app-summary">
        <dl>
          <div>
            <dt>Total vendido</dt>
            <dd>{totals.length ? formatMoney(totals.reduce((sum, value) => sum + value, 0)) : <span className="app-muted">Sin importe calculado</span>}</dd>
          </div>
          <div>
            <dt>Ventas registradas</dt>
            <dd>{sales.length}</dd>
          </div>
          <div>
            <dt>Comprador principal</dt>
            <dd>{top ? top[0] : 'Sin compradores'}</dd>
          </div>
          <div>
            <dt>Última venta</dt>
            <dd>{formatDate(sales[0]?.soldOn) ?? 'Sin fecha'}</dd>
          </div>
        </dl>
      </div>
    </Card>
  )
}

/** Ventas (M17, D08): de la más reciente a la más antigua. */
export function SalesPage() {
  const { organization } = useActiveOrganization()
  const sales = useSales(organization.id)
  const desktop = useIsDesktop()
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

  const title = `${sales.data.length} ${sales.data.length === 1 ? 'venta' : 'ventas'}`
  if (desktop) {
    return (
      <div className="app-stack">
        {header}
        <div className="app-with-aside">
          <Card title={title}>
            <TableList
              label="Ventas"
              columns={[
                { label: 'Fecha', width: '7.5rem' },
                { label: 'Producto', width: 'minmax(0, 1.2fr)' },
                { label: 'Cantidad', align: 'end', width: '6rem' },
                { label: 'Comprador', width: 'minmax(0, 1.2fr)' },
                { label: 'Comprobante', width: 'minmax(0, 1fr)' },
                { label: 'Importe', align: 'end', width: '9.5rem' },
              ]}
              rows={sales.data.map((sale) => ({
                id: sale.id,
                anchorId: `venta-${sale.id}`,
                cells: [
                  formatDate(sale.soldOn),
                  sale.lines.map((line) => line.itemName).join(', '),
                  sale.lines.map((line) => formatQuantity(line.quantity.value, line.quantity.unit)).join(', '),
                  sale.buyerName,
                  <span key="comprobante" className={styles.receiptCell}>
                    {sale.code}
                    <span className="app-muted">{INTERNAL_RECEIPT}</span>
                  </span>,
                  <strong key="importe">
                    <Money value={sale.total} />
                  </strong>,
                ],
              }))}
            />
          </Card>
          <aside aria-label="Resumen de ventas">
            <SalesSummary sales={sales.data} />
          </aside>
        </div>
      </div>
    )
  }

  return (
    <div className="app-stack">
      {header}
      <Card title={title}>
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
