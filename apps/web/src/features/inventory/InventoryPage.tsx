import { Link } from 'react-router'
import { useActiveOrganization } from '../../app/organizationContext.ts'
import { orgPath } from '../../app/paths.ts'
import { ErrorState } from '../../components/ErrorState.tsx'
import { Card, List, ListRow, PageHeader } from '../../components/Page.tsx'
import { Quantity } from '../../components/Quantity.tsx'
import { TableList } from '../../components/TableList.tsx'
import { PageState } from '../../design-system/components/PageState.tsx'
import type { InventoryItemView } from '../../domain/models.ts'
import { useIsDesktop } from '../../lib/useMediaQuery.ts'
import { useInventoryItems } from './api.ts'

function ItemList({ items, label }: { items: InventoryItemView[]; label: string }) {
  const { organization } = useActiveOrganization()
  const desktop = useIsDesktop()
  if (desktop) {
    return (
      <TableList
        label={label}
        columns={[
          { label: label === 'Productos' ? 'Producto' : 'Insumo', width: 'minmax(0, 1.6fr)' },
          { label: 'Tipo' },
          { label: 'SKU' },
          { label: 'Disponible', align: 'end' },
        ]}
        rows={items.map((item) => ({
          id: item.id,
          to: orgPath(organization.id, 'inventario', item.id),
          cells: [
            item.name,
            item.itemTypeLabel,
            item.sku,
            <strong key="saldo">
              <Quantity value={item.onHand.value === null ? null : item.onHand} missing="Sin saldo registrado" />
            </strong>,
          ],
        }))}
      />
    )
  }
  return (
    <List label={label}>
      {items.map((item) => (
        <ListRow
          key={item.id}
          to={orgPath(organization.id, 'inventario', item.id)}
          trailing={
            <strong>
              <Quantity value={item.onHand.value === null ? null : item.onHand} missing="Sin saldo registrado" />
            </strong>
          }
        >
          <strong>{item.name}</strong>
          <span className="app-muted">
            {item.itemTypeLabel} · {item.sku}
          </span>
        </ListRow>
      ))}
    </List>
  )
}

/** Resumen lateral de escritorio (D17). */
function InventorySummary({ products, supplies }: { products: InventoryItemView[]; supplies: InventoryItemView[] }) {
  const { organization } = useActiveOrganization()
  const withStock = products.filter((item) => (item.onHand.value ?? 0) > 0).length
  const empty = supplies.filter((item) => !item.onHand.value).length
  return (
    <Card title="Resumen">
      <div className="app-summary">
        <dl>
          <div>
            <dt>Productos con existencias</dt>
            <dd>
              {withStock} de {products.length}
            </dd>
          </div>
          <div>
            <dt>Insumos</dt>
            <dd>{supplies.length}</dd>
          </div>
          <div>
            <dt>Insumos sin saldo</dt>
            <dd>{empty}</dd>
          </div>
        </dl>
        <Link to={orgPath(organization.id, 'registrar', 'cosecha')} className="app-button-link">
          Registrar cosecha
        </Link>
      </div>
    </Card>
  )
}

/** Inventario (M15, D07): existencias de productos e insumos. */
export function InventoryPage() {
  const { organization } = useActiveOrganization()
  const items = useInventoryItems(organization.id)
  const desktop = useIsDesktop()
  const header = <PageHeader eyebrow={organization.name} title="Inventario" />

  if (items.isPending) {
    return (
      <>
        {header}
        <PageState kind="loading" loadingLabel="Cargando el inventario…" />
      </>
    )
  }
  if (items.isError) {
    return (
      <>
        {header}
        <ErrorState error={items.error} onRetry={() => items.refetch()} retrying={items.isFetching} />
      </>
    )
  }
  if (items.data.length === 0) {
    return (
      <>
        {header}
        <PageState
          kind="empty"
          title="El inventario está vacío"
          description="Las existencias aparecen al registrar una cosecha: la parte comercializable entra al inventario."
          action={
            <Link to={orgPath(organization.id, 'registrar', 'cosecha')} className="app-button-link" data-variant="primary">
              Registrar cosecha
            </Link>
          }
        />
      </>
    )
  }

  const products = items.data.filter((item) => item.itemType !== 'insumo')
  const supplies = items.data.filter((item) => item.itemType === 'insumo')
  const cards = (
    <>
      {products.length ? (
        <Card title="Productos">
          <ItemList items={products} label="Productos" />
        </Card>
      ) : null}
      {supplies.length ? (
        <Card title="Insumos">
          <ItemList items={supplies} label="Insumos" />
        </Card>
      ) : null}
    </>
  )
  return (
    <div className="app-stack">
      {header}
      {desktop ? (
        <div className="app-with-aside">
          <div className="app-stack">{cards}</div>
          <aside aria-label="Resumen del inventario">
            <InventorySummary products={products} supplies={supplies} />
          </aside>
        </div>
      ) : (
        cards
      )}
    </div>
  )
}
