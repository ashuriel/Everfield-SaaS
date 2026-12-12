/** Handlers de docs/openapi/agriculture.v1.json para Vitest y Playwright (modo `all`). */
import { http, type HttpResponseResolver, type PathParams } from 'msw'
import {
  activitySupplies,
  confirmActivity,
  confirmHarvest,
  confirmSale,
  createActivity,
  createBuyer,
  createCrop,
  createCycle,
  createFarm,
  createHarvest,
  createItem,
  createSale,
  createUnit,
  cycleResponse,
  cycleState,
  dashboard,
  fail,
  idempotent,
  ok,
  publicBalance,
  setupProgress,
  tenant,
  transitionCycle,
  updateActivity,
  type Outcome,
  type Tenant,
} from './agriDb.ts'
import { API, csrfProblem, hasValidCsrf, json, problem, readBody } from './http.ts'
import { activeMembership, sessionUserId } from './identityDb.ts'

const ORG = `${API}/organizations/:organizationId`

type Params = PathParams<string> & Record<string, string>

interface Context {
  t: Tenant
  organizationId: string
  params: Params
  request: Request
  url: URL
  actor: string
  admin: boolean
}

function respond(outcome: Outcome): Response {
  if (!outcome.ok) return problem(outcome.status, outcome.problem)
  return json(outcome.body as object, { status: outcome.status, headers: outcome.etag ? { ETag: outcome.etag } : {} })
}

/** Sesión (401), membresía (404) y rol agrícola: admin o farm_manager (403 para member). */
function scoped(resolver: (context: Context) => Response | Promise<Response>, options: { write?: boolean; adminOnly?: boolean } = {}): HttpResponseResolver<Params> {
  return async ({ params, request }) => {
    const organizationId = String(params.organizationId)
    const actor = sessionUserId()
    if (!actor) return problem(401)
    const membership = activeMembership(organizationId, actor)
    if (!membership) return problem(404)
    if (membership.role !== 'admin' && membership.role !== 'farm_manager') return problem(403)
    if (options.adminOnly && membership.role !== 'admin') return problem(403)
    if (options.write && !hasValidCsrf(request)) return csrfProblem()
    return resolver({ t: tenant(organizationId), organizationId, params, request, url: new URL(request.url), actor, admin: membership.role === 'admin' })
  }
}

const key = (request: Request) => request.headers.get('Idempotency-Key')?.trim() ?? null
const ifMatch = (request: Request) => request.headers.get('If-Match')
const query = (url: URL, name: string) => url.searchParams.get(name)

function tagged<T extends { version: number }>(row: T | undefined): Response {
  return row ? json(row, { headers: { ETag: `"${row.version}"` } }) : problem(404)
}

export function agriHandlers() {
  return [
    http.get(`${ORG}/setup`, scoped(({ t }) => json(setupProgress(t)))),
    http.get(`${ORG}/measurement-units`, scoped(({ t }) => json(t.measurements))),
    http.get(`${ORG}/dashboard`, scoped(({ t, organizationId, url, admin }) => json(dashboard(t, organizationId, query(url, 'cycleId'), admin)))),

    // Estructura
    http.get(`${ORG}/farms`, scoped(({ t }) => json(t.farms))),
    http.post(`${ORG}/farms`, scoped(async ({ t, request, actor }) => respond(createFarm(t, await readBody(request), actor)), { write: true, adminOnly: true })),
    http.get(`${ORG}/farms/:farmId`, scoped(({ t, params }) => {
      const farm = t.farms.find((row) => row.id === params.farmId)
      return farm ? json(farm) : problem(404)
    })),
    http.get(`${ORG}/farms/:farmId/production-units`, scoped(({ t, params }) => {
      if (!t.farms.some((farm) => farm.id === params.farmId)) return problem(404)
      return json(t.units.filter((unit) => unit.farmId === params.farmId).map(({ farmId: _farmId, ...unit }) => (void _farmId, unit)))
    })),
    http.post(`${ORG}/farms/:farmId/production-units`, scoped(async ({ t, params, request }) => respond(createUnit(t, params.farmId!, await readBody(request))), { write: true })),
    http.get(`${ORG}/farms/:farmId/activity-inputs`, scoped(({ t, params }) =>
      t.farms.some((farm) => farm.id === params.farmId) ? json(activitySupplies(t, params.farmId!)) : problem(404),
    )),
    http.get(`${ORG}/crops`, scoped(({ t }) => json(t.crops))),
    http.post(`${ORG}/crops`, scoped(async ({ t, request }) => respond(createCrop(t, await readBody(request))), { write: true, adminOnly: true })),
    http.get(`${ORG}/cycles`, scoped(({ t, url }) => {
      const state = query(url, 'state')
      return json(t.cycles.filter((cycle) => !state || cycleState(cycle) === state).map(cycleResponse))
    })),
    http.post(`${ORG}/cycles`, scoped(async ({ t, request, actor }) => respond(createCycle(t, await readBody(request), actor)), { write: true })),
    http.get(`${ORG}/cycles/:cycleId`, scoped(({ t, params }) => {
      const cycle = t.cycles.find((row) => row.id === params.cycleId)
      return cycle ? json(cycleResponse(cycle)) : problem(404)
    })),
    http.get(`${ORG}/cycles/:cycleId/events`, scoped(({ t, params }) => {
      const cycle = t.cycles.find((row) => row.id === params.cycleId)
      return cycle ? json(cycle.events) : problem(404)
    })),
    http.post(`${ORG}/cycles/:cycleId/transitions`, scoped(async ({ t, params, request, actor }) => respond(transitionCycle(t, params.cycleId!, await readBody(request), actor)), { write: true })),

    // Inventario
    http.get(`${ORG}/inventory/items`, scoped(({ t }) => json(t.items))),
    http.post(`${ORG}/inventory/items`, scoped(async ({ t, request }) => {
      const body = await readBody(request)
      return respond(idempotent(t, 'item.create', key(request), () => createItem(t, body)))
    }, { write: true, adminOnly: true })),
    http.get(`${ORG}/inventory/items/:id`, scoped(({ t, params }) => tagged(t.items.find((row) => row.id === params.id)))),
    http.get(`${ORG}/inventory/locations`, scoped(({ t, url }) => {
      const farmId = query(url, 'farmId')
      return json(t.locations.filter((row) => !farmId || row.data.farmId === farmId))
    })),
    http.get(`${ORG}/inventory/balances`, scoped(({ t, url }) => {
      const [farmId, itemId] = [query(url, 'farmId'), query(url, 'itemId')]
      return json(t.balances.filter((b) => (!farmId || b.farmId === farmId) && (!itemId || b.itemId === itemId)).map(publicBalance))
    })),
    http.get(`${ORG}/inventory/movements`, scoped(({ t, url }) => {
      const balanceId = query(url, 'balanceId')
      return json(t.movements.filter((m) => !balanceId || m.balanceId === balanceId))
    }, { adminOnly: true })),

    // Cosechas
    http.get(`${ORG}/harvests`, scoped(({ t, url }) => {
      const [cycleId, state] = [query(url, 'cycleId'), query(url, 'state')]
      return json(t.harvests.filter((h) => (!cycleId || h.data.harvestData.cycleId === cycleId) && (!state || h.state === state)))
    })),
    http.post(`${ORG}/harvests`, scoped(async ({ t, request, actor }) => {
      const body = await readBody(request)
      return respond(idempotent(t, 'harvest.create', key(request), () => createHarvest(t, body, actor)))
    }, { write: true })),
    http.post(`${ORG}/harvests/:id/confirm`, scoped(({ t, params, request, actor }) =>
      respond(idempotent(t, `harvest.confirm.${params.id}`, key(request), () => confirmHarvest(t, params.id!, ifMatch(request), actor))),
    { write: true })),

    // Compradores y ventas (solo administración)
    http.get(`${ORG}/buyers`, scoped(({ t, url }) => {
      const active = query(url, 'active')
      return json(t.buyers.filter((buyer) => active === null || String(buyer.data.active !== false) === active))
    }, { adminOnly: true })),
    http.post(`${ORG}/buyers`, scoped(async ({ t, request }) => {
      const body = await readBody(request)
      return respond(idempotent(t, 'buyer.create', key(request), () => createBuyer(t, body)))
    }, { write: true, adminOnly: true })),
    http.get(`${ORG}/sales`, scoped(({ t }) => json(t.sales), { adminOnly: true })),
    http.post(`${ORG}/sales`, scoped(async ({ t, request, actor }) => {
      const body = await readBody(request)
      return respond(idempotent(t, 'sale.create', key(request), () => createSale(t, body, actor)))
    }, { write: true, adminOnly: true })),
    http.post(`${ORG}/sales/:id/confirm`, scoped(({ t, params, request, actor }) =>
      respond(idempotent(t, `sale.confirm.${params.id}`, key(request), () => confirmSale(t, params.id!, ifMatch(request), actor))),
    { write: true, adminOnly: true })),

    // Labores
    http.get(`${ORG}/activities`, scoped(({ t, url }) => {
      const cycleId = query(url, 'cycleId')
      return json(t.activities.filter((activity) => !cycleId || activity.data.cycleId === cycleId))
    })),
    http.post(`${ORG}/activities`, scoped(async ({ t, request, actor }) => respond(createActivity(t, await readBody(request), actor)), { write: true })),
    http.put(`${ORG}/activities/:recordId`, scoped(async ({ t, params, request, actor }) => respond(updateActivity(t, params.recordId!, await readBody(request), actor)), { write: true })),
    http.post(`${ORG}/activities/:recordId/confirm`, scoped(async ({ t, params, request, actor }) => respond(confirmActivity(t, params.recordId!, await readBody(request), actor)), { write: true })),

    // Rutas del contrato sin pantalla en el Alpha: respuesta explícita para detectar usos inesperados.
    http.all(`${ORG}/reports/*`, scoped(() => respond(fail(404, { detail: 'Reportes no simulados.' })))),
  ]
}

/** Para pruebas: respuesta correcta genérica. */
export const okResponse = (body: unknown) => respond(ok(200, body))
