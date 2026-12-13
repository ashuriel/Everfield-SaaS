import type { RouteObject } from 'react-router'
import { ActivityPage } from '../features/activity/ActivityPage.tsx'
import { HomePage } from '../features/dashboard/HomePage.tsx'
import { CycleDetailPage } from '../features/farm/CycleDetailPage.tsx'
import { FarmDetailPage } from '../features/farm/FarmDetailPage.tsx'
import { FarmPage } from '../features/farm/FarmPage.tsx'
import { HarvestPage } from '../features/harvest/HarvestPage.tsx'
import { InventoryPage } from '../features/inventory/InventoryPage.tsx'
import { ItemDetailPage } from '../features/inventory/ItemDetailPage.tsx'
import { NewSalePage } from '../features/sales/NewSalePage.tsx'
import { SalesPage } from '../features/sales/SalesPage.tsx'
import { SetupPage } from '../features/setup/SetupPage.tsx'

/** Rutas del recorrido agrícola bajo /o/:organizationId (D6). */
export const farmRoutes: RouteObject[] = [
  { index: true, element: <HomePage /> },
  { path: 'finca', element: <FarmPage /> },
  { path: 'fincas/:farmId', element: <FarmDetailPage /> },
  { path: 'ciclos/:cycleId', element: <CycleDetailPage /> },
  { path: 'registrar/labor', element: <ActivityPage /> },
  { path: 'registrar/cosecha', element: <HarvestPage /> },
  { path: 'inventario', element: <InventoryPage /> },
  { path: 'inventario/:itemId', element: <ItemDetailPage /> },
  { path: 'ventas', element: <SalesPage /> },
  { path: 'ventas/nueva', element: <NewSalePage /> },
  { path: 'configurar', element: <SetupPage /> },
]
