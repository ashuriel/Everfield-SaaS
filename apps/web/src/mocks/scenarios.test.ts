import { http, HttpResponse } from 'msw'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { agricultureClient, idempotentHeaders, newIdempotencyKey, unwrap } from '../api/client.ts'
import { ApiError, OfflineError } from '../api/errors.ts'
import { createHandlers } from './handlers.ts'
import { createMockServer, resetMockData } from './node.ts'
import { signIn } from '../test/mockApi.ts'
import { SCENARIO_STORAGE_KEY, currentScenario } from './scenarios.ts'

const server = createMockServer('all')
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }))
beforeEach(() => signIn('productor.demo'))
afterEach(() => {
  server.resetHandlers()
  resetMockData()
  window.history.replaceState(null, '', '/')
})
afterAll(() => server.close())

const org1 = { organizationId: 'org-1' }
const listFarms = () => agricultureClient().GET('/api/v1/organizations/{organizationId}/farms', { params: { path: org1 } })

function force(scenario: string, via: 'url' | 'storage' = 'url') {
  if (via === 'url') window.history.replaceState(null, '', `/?escenario=${scenario}`)
  else localStorage.setItem(SCENARIO_STORAGE_KEY, scenario)
}

describe('modos de simulación', () => {
  it('scenarios deja solo el handler de escenarios: lo demás va a la API real', () => {
    expect(createHandlers('scenarios')).toHaveLength(1)
    expect(createHandlers('all').length).toBeGreaterThan(1)
  })
})

describe('escenarios forzados', () => {
  it('?escenario=403 produce un 403', async () => {
    force('403')
    const error = await listFarms().catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).status).toBe(403)
  })

  it.each(['404', '500'])('?escenario=%s produce ese estado', async (status) => {
    force(status)
    const error = (await listFarms().catch((caught: unknown) => caught)) as ApiError
    expect(error.status).toBe(Number(status))
    expect(error.traceId).toBeTruthy()
  })

  it('localStorage también fuerza el escenario', async () => {
    force('vacio', 'storage')
    expect(currentScenario()).toBe('vacio')
    expect(unwrap(await listFarms())).toEqual([])
  })

  it('sin-conexion produce un error de red', async () => {
    force('sin-conexion')
    await expect(listFarms()).rejects.toBeInstanceOf(OfflineError)
  })

  it('412 solo afecta a las escrituras', async () => {
    force('412')
    server.use(http.get('/api/v1/identity/csrf', () => HttpResponse.json({ token: 't' })))
    expect(unwrap(await listFarms())).toHaveLength(1)
    const error = (await agricultureClient()
      .POST('/api/v1/organizations/{organizationId}/sales', {
        params: { path: org1, header: idempotentHeaders(newIdempotencyKey()) },
        body: { buyerId: 'buyer-mercado', date: '2026-12-12T12:00:00-04:00', currency: 'DOP', responsibleUserId: 'user-1', lines: [{ balanceId: 'bal-platano-1', quantity: '1', unitPrice: '1' }] },
      })
      .catch((caught: unknown) => caught)) as ApiError
    expect(error.status).toBe(412)
  })

  it('vacio devuelve un panel sin indicadores', async () => {
    force('vacio')
    const panel = unwrap(await agricultureClient().GET('/api/v1/organizations/{organizationId}/dashboard', { params: { path: org1 } }))
    expect(panel).toMatchObject({ reportType: 'dashboard', totals: [] })
  })

  it('lento retrasa la respuesta y después responde normal', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] })
    force('lento')
    const pending = listFarms()
    await vi.advanceTimersByTimeAsync(2_000)
    expect(unwrap(await pending)).toHaveLength(1)
    vi.useRealTimers()
  })

  it('un valor desconocido no fuerza nada', async () => {
    force('cualquiera')
    expect(currentScenario()).toBeNull()
    expect(unwrap(await listFarms())).toHaveLength(1)
  })
})
