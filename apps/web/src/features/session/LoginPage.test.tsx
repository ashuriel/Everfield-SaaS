import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { renderApp } from '../../test/renderApp.tsx'
import { setupMockApi } from '../../test/mockApi.ts'

const server = setupMockApi('all')

function problem(status: number, headers: Record<string, string> = {}) {
  return HttpResponse.json({ status, title: 'x', traceId: `trace-${status}` }, { status, headers: { 'Content-Type': 'application/problem+json', ...headers } })
}

async function fill(user: ReturnType<typeof userEvent.setup>, username: string, password: string) {
  if (username) await user.type(await screen.findByLabelText(/Usuario/), username)
  if (password) await user.type(screen.getByLabelText(/Contraseña/), password)
  await user.click(screen.getByRole('button', { name: 'Entrar' }))
}

describe('inicio de sesión', () => {
  it('renueva el token CSRF después del login (contrato de identidad, paso 4)', async () => {
    const user = userEvent.setup()
    const calls: string[] = []
    server.events.on('request:start', ({ request }) => {
      const path = new URL(request.url).pathname
      if (path === '/api/v1/identity/csrf' || path === '/api/v1/identity/login') calls.push(path.replace('/api/v1/identity/', ''))
    })
    renderApp('/iniciar-sesion')
    await fill(user, 'productor.demo', 'clave-de-simulacion')
    await screen.findByRole('heading', { name: /organización/i })
    expect(calls.slice(0, 3)).toEqual(['csrf', 'login', 'csrf'])
  })

  it('con campos vacíos marca el campo y no envía nada', async () => {
    const user = userEvent.setup()
    let calls = 0
    server.use(http.post('/api/v1/identity/login', () => { calls += 1; return new HttpResponse(null, { status: 204 }) }))
    renderApp('/iniciar-sesion')
    await fill(user, '', '')
    expect(await screen.findByText('Escribe tu usuario.')).toBeInTheDocument()
    expect(screen.getByLabelText(/Usuario/)).toHaveAttribute('aria-invalid', 'true')
    expect(calls).toBe(0)
  })

  it('401: "Usuario o contraseña incorrectos", conserva el usuario y vacía la contraseña', async () => {
    const user = userEvent.setup()
    renderApp('/iniciar-sesion')
    await fill(user, 'productor.demo', 'incorrecta')
    expect(await screen.findByText('Usuario o contraseña incorrectos')).toBeInTheDocument()
    expect(screen.getByLabelText(/Usuario/)).toHaveValue('productor.demo')
    expect(screen.getByLabelText(/Contraseña/)).toHaveValue('')
  })

  it('400 del servidor se muestra junto al campo', async () => {
    const user = userEvent.setup()
    server.use(
      http.post('/api/v1/identity/login', () =>
        HttpResponse.json({ status: 400, traceId: 't', errors: { Password: ['Required'] } }, { status: 400, headers: { 'Content-Type': 'application/problem+json' } }),
      ),
    )
    renderApp('/iniciar-sesion')
    await fill(user, 'productor.demo', 'x')
    expect(await screen.findByText('Escribe tu contraseña.')).toBeInTheDocument()
  })

  it('409: consulta la sesión vigente y continúa como un éxito', async () => {
    const user = userEvent.setup()
    let sessionCalls = 0
    server.use(
      http.post('/api/v1/identity/login', () => problem(409)),
      http.get('/api/v1/identity/session', () => {
        sessionCalls += 1
        return sessionCalls === 1 ? problem(401) : HttpResponse.json({ userId: 'user-3' })
      }),
      http.get('/api/v1/organizations', () => HttpResponse.json([{ id: 'org-2', name: 'Cooperativa del Valle', role: 'admin' }])),
    )
    const { router } = renderApp('/iniciar-sesion')
    await fill(user, 'administrador.demo', 'clave')
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/o\/org-2|^\/organizaciones/))
  })

  it('429 con Retry-After deshabilita "Entrar" y muestra la cuenta atrás; el traceId queda plegado', async () => {
    const user = userEvent.setup()
    server.use(http.post('/api/v1/identity/login', () => problem(429, { 'Retry-After': '42' })))
    renderApp('/iniciar-sesion')
    await fill(user, 'productor.demo', 'clave')
    expect(await screen.findByText(/en 42 segundos/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Entrar' })).toBeDisabled()
    expect(screen.getByText('trace-429')).not.toBeVisible()
  })

  it('429 sin Retry-After espera 30 segundos', async () => {
    const user = userEvent.setup()
    server.use(http.post('/api/v1/identity/login', () => problem(429)))
    renderApp('/iniciar-sesion')
    await fill(user, 'productor.demo', 'clave')
    expect(await screen.findByText(/en 30 segundos/)).toBeInTheDocument()
  })

  it('sin conexión muestra "Sin conexión" con "Reintentar" y conserva lo escrito', async () => {
    const user = userEvent.setup()
    server.use(http.post('/api/v1/identity/login', () => HttpResponse.error()))
    renderApp('/iniciar-sesion')
    await fill(user, 'productor.demo', 'clave')
    expect(await screen.findByText('Sin conexión')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument()
    expect(screen.getByLabelText(/Usuario/)).toHaveValue('productor.demo')
    expect(screen.getByLabelText(/Contraseña/)).toHaveValue('clave')
  })
})
