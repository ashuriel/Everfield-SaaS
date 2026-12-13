/**
 * Configuración inicial de una organización vacía (agriculture.v1.json).
 *
 * GET /setup indica los pasos que faltan para registrar labores (finca, unidad productiva
 * y cultivo). Para el recorrido de demostración se añaden tres pasos que la API no
 * cuenta en /setup pero que la cosecha y la venta necesitan: el producto de inventario
 * del cultivo, un ciclo activo y un comprador.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { agricultureClient, idempotentHeaders, newIdempotencyKey, unwrap } from '../../api/client.ts'
import { isApiError } from '../../api/errors.ts'
import { queryKeys } from '../../api/queryClient.ts'
import { SETUP_STEPS, type BuyerType, type ProductionUnitClass, type SetupStep } from '../../domain/contract.ts'
import { fetchCycles, loadCatalog, unitIdOf, type Catalog, type S } from '../farm/api.ts'

const ORG = '/api/v1/organizations/{organizationId}' as const

export type DemoStep = SetupStep | 'product' | 'cycle' | 'buyer'
export const DEMO_STEPS: readonly DemoStep[] = [...SETUP_STEPS, 'product', 'cycle', 'buyer']

export interface SetupView {
  /** Estado de GET /setup ("borrador" o "completado"). */
  status: string
  canRegisterActivities: boolean
  /** Pasos pendientes, en orden. */
  missing: DemoStep[]
  unavailable: DemoStep[]
  catalog: Catalog
  /** Cultivos sin producto de inventario asociado. */
  cropsWithoutProduct: { id: string; name: string; code: string; productionUnitId: string }[]
  activeCycleName: string | null
  buyerNames: string[]
}

/** Código de catálogo a partir de un nombre: minúsculas, números y guion bajo. */
export function codeFrom(name: string): string {
  const code = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40)
  return code || 'registro'
}

export function useSetup(organizationId: string) {
  const queryClient = useQueryClient()
  return useQuery({
    queryKey: queryKeys.scoped(organizationId, 'setup'),
    queryFn: async (): Promise<SetupView> => {
      const api = agricultureClient()
      const path = { organizationId }
      const [setup, catalog, cycles, items] = await Promise.all([
        api.GET(`${ORG}/setup`, { params: { path } }).then(unwrap),
        loadCatalog(queryClient, organizationId),
        optionalSetupData(fetchCycles(organizationId)),
        optionalSetupData(api.GET(`${ORG}/inventory/items`, { params: { path } }).then(unwrap)),
      ])
      // Compradores: solo administración. Un encargado de finca no ve ni crea compradores.
      const buyers = await optionalSetupData(api
        .GET(`${ORG}/buyers`, { params: { path, query: { active: true } } })
        .then(unwrap), true)
      const products = new Set((items ?? []).filter((item) => item.data && item.data.type !== 'insumo').map((item) => item.data!.cropId))
      const cropsWithoutProduct = catalog.crops
        .filter((crop) => crop.data.active !== false && !products.has(crop.id))
        .map((crop) => ({ id: crop.id, name: crop.data.name, code: crop.data.code, productionUnitId: crop.data.productionUnitId }))
      const active = cycles?.find((cycle) => cycle.state === 'activo' || cycle.state === 'en_cosecha')
      const missing: DemoStep[] = SETUP_STEPS.filter((step) => setup.missingSteps.includes(step))
      const unavailable: DemoStep[] = []
      if (items === null) unavailable.push('product')
      else if (catalog.crops.length > 0 && cropsWithoutProduct.length > 0) missing.push('product')
      if (cycles === null) unavailable.push('cycle')
      else if (!active) missing.push('cycle')
      if (buyers === null) unavailable.push('buyer')
      if (buyers !== null && buyers.length === 0) missing.push('buyer')
      return {
        status: setup.status,
        canRegisterActivities: setup.canRegisterActivities,
        missing,
        unavailable,
        catalog,
        cropsWithoutProduct,
        activeCycleName: active?.data.name ?? null,
        buyerNames: (buyers ?? []).flatMap((buyer) => (buyer.data ? [buyer.data.name] : [])),
      }
    },
  })
}

async function optionalSetupData<T>(request: Promise<T>, allowForbidden = false): Promise<T | null> {
  try {
    return await request
  } catch (error) {
    if (isApiError(error) && (error.status === 404 || (allowForbidden && error.status === 403))) return null
    throw error
  }
}

function useSetupMutation<T>(organizationId: string, run: (input: T) => Promise<unknown>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: run,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.org(organizationId) }),
  })
}

const csrf = { 'X-CSRF-Token': '' }

export interface AreaInput {
  value: string
  unitId: string
}

export function useCreateFarm(organizationId: string) {
  return useSetupMutation(organizationId, async (input: { name: string; locality: string; responsibleUserId: string; area?: AreaInput }) =>
    unwrap(
      await agricultureClient().POST(`${ORG}/farms`, {
        params: { path: { organizationId }, header: csrf },
        body: { name: input.name, locality: input.locality, responsibleUserId: input.responsibleUserId, area: input.area ?? null },
      }),
    ),
  )
}

export function useCreateProductionUnit(organizationId: string) {
  return useSetupMutation(
    organizationId,
    async (input: { farmId: string; name: string; unitClass: ProductionUnitClass; type: string; area?: AreaInput }) =>
      unwrap(
        await agricultureClient().POST(`${ORG}/farms/{farmId}/production-units`, {
          params: { path: { organizationId, farmId: input.farmId }, header: csrf },
          body: { code: codeFrom(input.name), name: input.name, unitClass: input.unitClass, type: input.type, area: input.area ?? null },
        }),
      ),
  )
}

async function createProduct(organizationId: string, crop: { id: string; name: string; code: string; productionUnitId: string }) {
  return unwrap(
    await agricultureClient().POST(`${ORG}/inventory/items`, {
      params: { path: { organizationId }, header: idempotentHeaders(newIdempotencyKey()) },
      body: {
        sku: `prod_${crop.code}`,
        name: crop.name,
        type: 'producto_agricola',
        category: 'cosecha',
        unitId: crop.productionUnitId,
        cropId: crop.id,
      },
    }),
  )
}

/** Crea el cultivo y su producto de inventario (necesario para cosechar). */
export function useCreateCrop(organizationId: string, inventoryAvailable: boolean) {
  return useSetupMutation(organizationId, async (input: { name: string; productionUnitId: string }) => {
    const crop = unwrap(
      await agricultureClient().POST(`${ORG}/crops`, {
        params: { path: { organizationId }, header: csrf },
        body: { code: codeFrom(input.name), name: input.name, productionUnitId: input.productionUnitId },
      }),
    )
    if (inventoryAvailable)
      await createProduct(organizationId, { id: crop.id, name: input.name, code: codeFrom(input.name), productionUnitId: input.productionUnitId })
    return crop
  })
}

export function useCreateProduct(organizationId: string) {
  return useSetupMutation(organizationId, (crop: { id: string; name: string; code: string; productionUnitId: string }) =>
    createProduct(organizationId, crop),
  )
}

export interface CycleSetupInput {
  name: string
  unitId: string
  cropId: string
  establishmentDate: string
  method: string
  estimatedHarvestDate: string
}

/** Crea el ciclo (borrador) y lo lleva a planificado y activo para poder registrar. */
export function useCreateActiveCycle(organizationId: string) {
  return useSetupMutation(organizationId, async (input: CycleSetupInput) => {
    const api = agricultureClient()
    const created: S['CycleResponse'] = unwrap(
      await api.POST(`${ORG}/cycles`, {
        params: { path: { organizationId }, header: csrf },
        body: {
          code: `${codeFrom(input.name)}_${input.establishmentDate.replaceAll('-', '')}`.slice(0, 60),
          name: input.name,
          expectsHarvest: true,
          plannedStart: input.establishmentDate,
          units: [
            {
              unitId: input.unitId,
              crops: [
                {
                  cropId: input.cropId,
                  establishmentDate: input.establishmentDate,
                  method: input.method,
                  estimatedHarvestDate: input.estimatedHarvestDate,
                },
              ],
            },
          ],
        },
      }),
    )
    let cycle = created
    for (const target of ['planificado', 'activo']) {
      cycle = unwrap(
        await api.POST(`${ORG}/cycles/{cycleId}/transitions`, {
          params: { path: { organizationId, cycleId: cycle.id }, header: csrf },
          body: { version: cycle.version, target },
        }),
      )
    }
    return cycle
  })
}

export function useCreateBuyer(organizationId: string) {
  return useSetupMutation(organizationId, async (input: { name: string; type: BuyerType }) =>
    unwrap(
      await agricultureClient().POST(`${ORG}/buyers`, {
        params: { path: { organizationId }, header: idempotentHeaders(newIdempotencyKey()) },
        body: { code: codeFrom(input.name), name: input.name, type: input.type },
      }),
    ),
  )
}

/** UUID de una unidad de medida por código (las unidades son propias de cada organización). */
export function measurementId(catalog: Pick<Catalog, 'measurements'>, code: Parameters<typeof unitIdOf>[1]): string | null {
  return unitIdOf(catalog, code)
}
