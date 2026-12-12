/** Handlers de las rutas del contrato borrador de operaciones agrícolas. */
import { http, type HttpResponseResolver, type PathParams } from 'msw'
import {
  createActivity,
  createHarvest,
  createSale,
  cycleSummary,
  dashboard,
  etagOf,
  orgData,
  withIdempotency,
  type RuleResult,
} from './farmDb.ts'
import { API, csrfProblem, hasValidCsrf, json, problem, readBody } from './http.ts'
import { activeMembership, sessionUserId } from './identityDb.ts'
import { UNITS_OF_MEASURE } from './seeds.ts'
import type { FieldActivityCreateRequest, HarvestCreateRequest, MockMode, SaleCreateRequest } from './types.ts'

const ORG = `${API}/organizations/:organizationId`

/** Actor de las escrituras en el modo `farm`: la sesión real no es visible para la simulación. */
const REAL_SESSION_ACTOR = 'sesion-real'

type OrgParams = PathParams<'organizationId'> & Record<string, string>

export function farmHandlers(mode: MockMode) {
  /** Resuelve la organización y el acceso: 401 sin sesión (modo all) y 404 fuera de ámbito. */
  function scoped(
    resolver: (context: {
      org: NonNullable<ReturnType<typeof orgData>>
      params: OrgParams
      request: Request
      actor: string
    }) => Response | Promise<Response>,
  ): HttpResponseResolver<OrgParams> {
    return ({ params, request }) => {
      const organizationId = String(params.organizationId)
      let actor = REAL_SESSION_ACTOR
      if (mode === 'all') {
        const userId = sessionUserId()
        if (!userId) return problem(401)
        if (!activeMembership(organizationId, userId)) return problem(404)
        actor = userId
      }
      const org = orgData(organizationId)
      if (!org) return problem(404)
      return resolver({ org, params, request, actor })
    }
  }

  /** Escritura: exige X-CSRF-Token e Idempotency-Key y deduplica por clave. */
  function write<T>(scope: string, run: (context: Parameters<Parameters<typeof scoped>[0]>[0]) => Promise<RuleResult<T>>) {
    return scoped(async (context) => {
      if (!hasValidCsrf(context.request, mode)) return csrfProblem()
      const key = context.request.headers.get('Idempotency-Key')?.trim()
      if (!key) return problem(400, { errors: { 'Idempotency-Key': ['La cabecera Idempotency-Key es obligatoria.'] } })
      const result = await withIdempotency(context.org, scope, key, () => run(context))
      if (!result.ok) return problem(result.status, result.problem)
      return json(result.body as object, { status: result.status })
    })
  }

  return [
    http.get(`${ORG}/units-of-measure`, scoped(() => json(UNITS_OF_MEASURE))),

    http.get(`${ORG}/farms`, scoped(({ org }) => json(org.farms))),

    http.get(
      `${ORG}/farms/:farmId`,
      scoped(({ org, params }) => {
        const farm = org.farms.find((candidate) => candidate.id === params.farmId)
        return farm ? json(farm, { headers: { ETag: etagOf(1) } }) : problem(404)
      }),
    ),

    http.get(
      `${ORG}/farms/:farmId/production-units`,
      scoped(({ org, params }) => {
        if (!org.farms.some((farm) => farm.id === params.farmId)) return problem(404)
        return json(org.productionUnits.filter((unit) => unit.farmId === params.farmId))
      }),
    ),

    http.get(`${ORG}/crops`, scoped(({ org }) => json(org.crops))),

    http.get(
      `${ORG}/cycles`,
      scoped(({ org, request }) => {
        const url = new URL(request.url)
        const farmId = url.searchParams.get('farmId')
        const status = url.searchParams.get('status')
        const cycles = org.cycles
          .map(cycleSummary)
          .filter((cycle) => (!farmId || cycle.farmIds.includes(farmId)) && (!status || cycle.status === status))
        return json(cycles)
      }),
    ),

    http.get(
      `${ORG}/cycles/:cycleId`,
      scoped(({ org, params }) => {
        const cycle = org.cycles.find((candidate) => candidate.id === params.cycleId)
        return cycle ? json(cycle, { headers: { ETag: etagOf(cycle.version) } }) : problem(404)
      }),
    ),

    http.get(
      `${ORG}/field-activities`,
      scoped(({ org, request }) => {
        const cycleId = new URL(request.url).searchParams.get('cycleId')
        return json(org.activities.filter((activity) => !cycleId || activity.cycleId === cycleId))
      }),
    ),

    http.post(
      `${ORG}/field-activities`,
      write('field-activities', async ({ org, request, actor }) =>
        createActivity(org, await readBody<FieldActivityCreateRequest>(request), actor),
      ),
    ),

    http.get(
      `${ORG}/harvests`,
      scoped(({ org, request }) => {
        const cycleId = new URL(request.url).searchParams.get('cycleId')
        return json(org.harvests.filter((harvest) => !cycleId || harvest.cycleId === cycleId))
      }),
    ),

    http.post(
      `${ORG}/harvests`,
      write('harvests', async ({ org, request, actor }) => createHarvest(org, await readBody<HarvestCreateRequest>(request), actor)),
    ),

    http.get(`${ORG}/inventory/items`, scoped(({ org }) => json(org.items))),

    http.get(
      `${ORG}/inventory/items/:itemId`,
      scoped(({ org, params }) => {
        const item = org.items.find((candidate) => candidate.id === params.itemId)
        return item ? json(item, { headers: { ETag: etagOf(item.version) } }) : problem(404)
      }),
    ),

    http.get(
      `${ORG}/inventory/items/:itemId/movements`,
      scoped(({ org, params }) => {
        if (!org.items.some((item) => item.id === params.itemId)) return problem(404)
        return json(org.movements.filter((movement) => movement.itemId === params.itemId))
      }),
    ),

    http.get(`${ORG}/buyers`, scoped(({ org }) => json(org.buyers))),

    http.get(`${ORG}/sales`, scoped(({ org }) => json(org.sales))),

    http.post(
      `${ORG}/sales`,
      write('sales', async ({ org, request, actor }) =>
        createSale(org, await readBody<SaleCreateRequest>(request), actor, request.headers.get('If-Match')),
      ),
    ),

    http.get(`${ORG}/dashboard`, scoped(({ org }) => json(dashboard(org)))),
  ]
}
