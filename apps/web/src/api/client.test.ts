import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { agricultureClient, csrfHeader, identityClient, idempotentHeaders, newIdempotencyKey, unwrap, versionedHeaders } from './client.ts'
import { ApiError, OfflineError, isApiError } from './errors.ts'
import { messageFor } from './messages.ts'

const server = setupServer()
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }))
afterEach(() => server.resetHandlers())
afterAll(() => server.close())

const calls: string[] = []
afterEach(() => {
  calls.length = 0
})

function csrfHandler(token = 'tok-123') {
  return http.get('/api/v1/identity/csrf', () => {
    calls.push('csrf')
    return HttpResponse.json({ token })
  })
}

function problem(status: number, extra: Record<string, unknown> = {}, headers: Record<string, string> = {}) {
  return HttpResponse.json(
    { title: `Problema ${status}`, status, detail: 'Detalle técnico del servidor', traceId: `trace-${status}`, ...extra },
    { status, headers: { 'Content-Type': 'application/problem+json', ...headers } },
  )
}

describe('cliente de API', () => {
  it('usa rutas relativas del mismo origen bajo /api/v1', async () => {
    let url = ''
    server.use(
      http.get('/api/v1/identity/session', ({ request }) => {
        url = request.url
        return HttpResponse.json({ userId: 'user-1' })
      }),
    )
    const session = unwrap(await identityClient().GET('/identity/session'))
    expect(session.userId).toBe('user-1')
    expect(new URL(url).origin).toBe(window.location.origin)
    expect(new URL(url).pathname).toBe('/api/v1/identity/session')
  })

  it('pide el token CSRF justo antes de cada escritura y lo envía en X-CSRF-Token', async () => {
    let sentToken: string | null = null
    server.use(
      csrfHandler('tok-logout'),
      http.post('/api/v1/identity/logout', ({ request }) => {
        calls.push('logout')
        sentToken = request.headers.get('X-CSRF-Token')
        return new HttpResponse(null, { status: 204 })
      }),
    )
    await identityClient().POST('/identity/logout', { params: { header: csrfHeader() } })
    expect(calls).toEqual(['csrf', 'logout'])
    expect(sentToken).toBe('tok-logout')
  })

  it('las consultas GET no piden token CSRF', async () => {
    server.use(
      csrfHandler(),
      http.get('/api/v1/organizations', () => {
        calls.push('organizations')
        return HttpResponse.json([])
      }),
    )
    await identityClient().GET('/organizations')
    expect(calls).toEqual(['organizations'])
  })

  it('las escrituras de membresías también llevan token CSRF', async () => {
    let sentToken: string | null = null
    server.use(
      csrfHandler('tok-memb'),
      http.post('/api/v1/organizations/:organizationId/memberships', ({ request }) => {
        sentToken = request.headers.get('X-CSRF-Token')
        return HttpResponse.json({ id: 'm-9', userId: 'user-2', role: 'member', active: true }, { status: 201 })
      }),
    )
    await identityClient().POST('/organizations/{organizationId}/memberships', {
      params: { path: { organizationId: 'org-1' }, header: csrfHeader() },
      body: { userId: 'user-2', role: 'member' },
    })
    expect(sentToken).toBe('tok-memb')
  })

  it('las escrituras agrícolas envían Idempotency-Key y la repiten en el reintento', async () => {
    const keys: (string | null)[] = []
    let attempt = 0
    server.use(
      csrfHandler(),
      http.post('/api/v1/organizations/:organizationId/sales', ({ request }) => {
        keys.push(request.headers.get('Idempotency-Key'))
        attempt += 1
        if (attempt === 1) return HttpResponse.error()
        return HttpResponse.json({ id: 'sale-1' }, { status: 201 })
      }),
    )
    const key = newIdempotencyKey()
    const body = { buyerId: 'b-1', date: '2026-12-12T12:00:00-04:00', currency: 'DOP', responsibleUserId: 'user-1', lines: [{ balanceId: 'bal-1', quantity: '2', unitPrice: '1500' }] }
    const send = () =>
      agricultureClient().POST('/api/v1/organizations/{organizationId}/sales', {
        params: { path: { organizationId: 'org-1' }, header: idempotentHeaders(key) },
        body,
      })
    await expect(send()).rejects.toBeInstanceOf(OfflineError)
    await send()
    expect(keys).toEqual([key, key])
  })

  it('la confirmación agrícola envía If-Match con la versión del borrador', async () => {
    let ifMatch: string | null = null
    server.use(
      csrfHandler(),
      http.post('/api/v1/organizations/:organizationId/sales/:id/confirm', ({ request }) => {
        ifMatch = request.headers.get('If-Match')
        return HttpResponse.json({ id: 'sale-1', version: 2, state: 'confirmado' })
      }),
    )
    await agricultureClient().POST('/api/v1/organizations/{organizationId}/sales/{id}/confirm', {
      params: { path: { organizationId: 'org-1', id: 'sale-1' }, header: versionedHeaders(newIdempotencyKey(), '"1"') },
    })
    expect(ifMatch).toBe('"1"')
  })

  it.each([400, 401, 403, 404, 409, 412, 429, 500])('convierte un %i en ApiError con estado, problema y traceId', async (status) => {
    server.use(http.get('/api/v1/organizations', () => problem(status, status === 400 ? { errors: { name: ['Obligatorio'] } } : {})))
    const error = await identityClient()
      .GET('/organizations')
      .catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(ApiError)
    const apiError = error as ApiError
    expect(apiError.status).toBe(status)
    expect(apiError.traceId).toBe(`trace-${status}`)
    expect(apiError.problem?.detail).toBe('Detalle técnico del servidor')
    if (status === 400) expect(apiError.fieldErrors).toEqual({ name: ['Obligatorio'] })
    const message = messageFor(apiError)
    expect(message.title).not.toContain('Detalle técnico')
    expect(message.description).not.toContain('Detalle técnico')
  })

  it('lee Retry-After en un 429 del inicio de sesión', async () => {
    server.use(
      csrfHandler(),
      http.post('/api/v1/identity/login', () => problem(429, {}, { 'Retry-After': '42' })),
    )
    const error = await identityClient()
      .POST('/identity/login', {
        params: { header: csrfHeader() },
        body: { username: 'productor.demo', password: 'x' },
      })
      .catch((caught: unknown) => caught)
    expect(isApiError(error) && error.retryAfter).toBe(42)
    expect(messageFor(error, 'login').title).toBe('Demasiados intentos')
  })

  it('un error sin cuerpo JSON se convierte igualmente en ApiError', async () => {
    server.use(http.get('/api/v1/organizations', () => new HttpResponse('Bad gateway', { status: 502 })))
    const error = await identityClient()
      .GET('/organizations')
      .catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).traceId).toBeNull()
    expect(messageFor(error).retry).toBe(true)
  })

  it('un fallo de red se convierte en OfflineError con mensaje "Sin conexión"', async () => {
    server.use(http.get('/api/v1/organizations', () => HttpResponse.error()))
    const error = await identityClient()
      .GET('/organizations')
      .catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(OfflineError)
    expect(messageFor(error)).toMatchObject({ title: 'Sin conexión', retry: true })
  })

  it('si el token CSRF no se obtiene, la escritura no sale', async () => {
    let wrote = false
    server.use(
      http.get('/api/v1/identity/csrf', () => problem(500)),
      http.post('/api/v1/identity/logout', () => {
        wrote = true
        return new HttpResponse(null, { status: 204 })
      }),
    )
    await expect(identityClient().POST('/identity/logout', { params: { header: csrfHeader() } })).rejects.toBeInstanceOf(ApiError)
    expect(wrote).toBe(false)
  })
})

describe('mensajes por operación', () => {
  it('el 401 del inicio de sesión no revela si la cuenta existe', () => {
    const message = messageFor(new ApiError(401, { status: 401 }), 'login')
    expect(message.title).toBe('Usuario o contraseña incorrectos')
  })

  it('el 409 de membresías explica que la persona ya es miembro', () => {
    expect(messageFor(new ApiError(409, { status: 409 }), 'membershipWrite').title).toBe('Ya es miembro')
  })

  it('el 403 no ofrece reintentar', () => {
    expect(messageFor(new ApiError(403, { status: 403 })).retry).toBe(false)
  })
})
