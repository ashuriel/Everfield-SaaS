import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { agricultureClient, csrfHeader, identityClient, unwrap } from '../api/client.ts'
import { ApiError } from '../api/errors.ts'
import { MAX_FAILED_LOGINS, WRONG_PASSWORD } from './identityDb.ts'
import { createMockServer, resetMockData } from './node.ts'

const server = createMockServer('all')
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }))
afterEach(() => {
  server.resetHandlers()
  resetMockData()
})
afterAll(() => server.close())

const api = () => identityClient()
/** Contraseña de la simulación: cualquiera salvo "incorrecta" (no es una credencial real). */
const SIMULATED_PASSWORD = 'clave-de-simulacion'

async function signIn(username: string, password = SIMULATED_PASSWORD) {
  return api().POST('/identity/login', { params: { header: csrfHeader() }, body: { username, password } })
}

async function errorOf(promise: Promise<unknown>): Promise<ApiError> {
  const error = await promise.catch((caught: unknown) => caught)
  expect(error).toBeInstanceOf(ApiError)
  return error as ApiError
}

describe('identidad simulada', () => {
  it('csrf → login → session → organizations → logout', async () => {
    expect((await signIn('productor.demo')).response.status).toBe(204)
    expect(unwrap(await api().GET('/identity/session'))).toEqual({ userId: 'user-1' })
    expect(unwrap(await api().GET('/organizations'))).toEqual([
      { id: 'org-1', name: 'Finca Los Pinos', role: 'admin' },
      { id: 'org-2', name: 'Cooperativa del Valle', role: 'member' },
    ])
    expect(unwrap(await api().GET('/organizations/{organizationId}', { params: { path: { organizationId: 'org-1' } } })).role).toBe('admin')
    expect((await api().POST('/identity/logout', { params: { header: csrfHeader() } })).response.status).toBe(204)
    expect((await errorOf(api().GET('/identity/session'))).status).toBe(401)
  })

  it('sin-organizaciones.demo recibe [] y 404 en org-1', async () => {
    await signIn('sin-organizaciones.demo')
    expect(unwrap(await api().GET('/organizations'))).toEqual([])
    const error = await errorOf(api().GET('/organizations/{organizationId}', { params: { path: { organizationId: 'org-1' } } }))
    expect(error.status).toBe(404)
  })

  it('login: 401 con credencial inválida, 409 con sesión abierta y 429 tras varios fallos', async () => {
    expect((await errorOf(signIn('productor.demo', WRONG_PASSWORD))).status).toBe(401)
    expect((await errorOf(signIn('nadie.demo'))).status).toBe(401)

    await signIn('productor.demo')
    expect((await errorOf(signIn('administrador.demo'))).status).toBe(409)
    await api().POST('/identity/logout', { params: { header: csrfHeader() } })

    for (let attempt = 0; attempt < MAX_FAILED_LOGINS; attempt += 1) await errorOf(signIn('productor.demo', WRONG_PASSWORD))
    const locked = await errorOf(signIn('productor.demo'))
    expect(locked.status).toBe(429)
    expect(locked.retryAfter).toBeGreaterThan(0)
  })

  it('el login sin token CSRF responde 400', async () => {
    const response = await fetch('/api/v1/identity/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'productor.demo', password: SIMULATED_PASSWORD }),
    })
    expect(response.status).toBe(400)
  })

  it('sin sesión, las rutas agrícolas responden 401', async () => {
    const error = await errorOf(agricultureClient().GET('/api/v1/organizations/{organizationId}/farms', { params: { path: { organizationId: 'org-1' } } }))
    expect(error.status).toBe(401)
  })

  it('una persona sin membresía recibe 404 en las rutas agrícolas de esa organización', async () => {
    await signIn('administrador.demo')
    const error = await errorOf(agricultureClient().GET('/api/v1/organizations/{organizationId}/farms', { params: { path: { organizationId: 'org-1' } } }))
    expect(error.status).toBe(404)
  })
})

describe('membresías simuladas', () => {
  const org1 = { organizationId: 'org-1' }

  it('alta → cambio de rol → desactivación de user-2 en org-1', async () => {
    await signIn('productor.demo')
    const created = await api().POST('/organizations/{organizationId}/memberships', {
      params: { path: org1, header: csrfHeader() },
      body: { userId: 'user-2', role: 'member' },
    })
    expect(created.response.status).toBe(201)
    const membership = unwrap(created)
    expect(created.response.headers.get('Location')).toBe(`/api/v1/organizations/org-1/memberships/${membership.id}`)

    const duplicate = await errorOf(
      api().POST('/organizations/{organizationId}/memberships', {
        params: { path: org1, header: csrfHeader() },
        body: { userId: 'user-2', role: 'member' },
      }),
    )
    expect(duplicate.status).toBe(409)

    const changed = unwrap(
      await api().PUT('/organizations/{organizationId}/memberships/{membershipId}/role', {
        params: { path: { ...org1, membershipId: membership.id }, header: csrfHeader() },
        body: { role: 'admin' },
      }),
    )
    expect(changed.role).toBe('admin')

    const removed = await api().DELETE('/organizations/{organizationId}/memberships/{membershipId}', {
      params: { path: { ...org1, membershipId: membership.id }, header: csrfHeader() },
    })
    expect(removed.response.status).toBe(204)

    const list = unwrap(await api().GET('/organizations/{organizationId}/memberships', { params: { path: org1 } }))
    expect(list.find((item) => item.userId === 'user-2')).toMatchObject({ active: false, role: 'admin' })
  })

  it('un member recibe 403 en las rutas agrícolas (solo admin y farm_manager)', async () => {
    await signIn('productor.demo')
    const error = await errorOf(
      agricultureClient().GET('/api/v1/organizations/{organizationId}/farms', { params: { path: { organizationId: 'org-2' } } }),
    )
    expect(error.status).toBe(403)
  })

  it('acepta el rol farm_manager al asignar una membresía', async () => {
    await signIn('productor.demo')
    const created = unwrap(
      await api().POST('/organizations/{organizationId}/memberships', {
        params: { path: org1, header: csrfHeader() },
        body: { userId: 'user-2', role: 'farm_manager' },
      }),
    )
    expect(created.role).toBe('farm_manager')
  })

  it('un member recibe 403 al listar membresías', async () => {
    await signIn('productor.demo')
    const error = await errorOf(
      api().GET('/organizations/{organizationId}/memberships', { params: { path: { organizationId: 'org-2' } } }),
    )
    expect(error.status).toBe(403)
  })

  it('el alta de un usuario inexistente responde 400 con el campo userId', async () => {
    await signIn('productor.demo')
    const error = await errorOf(
      api().POST('/organizations/{organizationId}/memberships', {
        params: { path: org1, header: csrfHeader() },
        body: { userId: 'user-99', role: 'member' },
      }),
    )
    expect(error.status).toBe(400)
    expect(error.fieldErrors.userId).toBeDefined()
  })
})
