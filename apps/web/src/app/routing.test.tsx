import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { renderApp } from '../test/renderApp.tsx'
import { setupMockApi, signIn } from '../test/mockApi.ts'
import { safeReturnPath } from './paths.ts'

setupMockApi('all')

describe('guarda de sesión', () => {
  it('sin sesión redirige a /iniciar-sesion?volver=… y, tras entrar, vuelve al enlace', async () => {
    const user = userEvent.setup()
    const { router } = renderApp('/o/org-1/cuenta')
    await screen.findByRole('heading', { name: 'Iniciar sesión' })
    expect(router.state.location.pathname).toBe('/iniciar-sesion')
    expect(router.state.location.search).toBe(`?volver=${encodeURIComponent('/o/org-1/cuenta')}`)

    await user.type(screen.getByLabelText(/Usuario/), 'productor.demo')
    await user.type(screen.getByLabelText(/Contraseña/), 'clave-de-simulacion')
    await user.click(screen.getByRole('button', { name: 'Entrar' }))
    await screen.findByRole('heading', { name: 'Tu cuenta' })
    expect(router.state.location.pathname).toBe('/o/org-1/cuenta')
  })

  it('ignora volver=https://ejemplo.com y continúa al selector', async () => {
    const user = userEvent.setup()
    const { router } = renderApp(`/iniciar-sesion?volver=${encodeURIComponent('https://ejemplo.com')}`)
    await user.type(await screen.findByLabelText(/Usuario/), 'productor.demo')
    await user.type(screen.getByLabelText(/Contraseña/), 'clave-de-simulacion')
    await user.click(screen.getByRole('button', { name: 'Entrar' }))
    await screen.findByRole('heading', { name: 'Elige una organización' })
    expect(router.state.location.pathname).toBe('/organizaciones')
  })

  it('una ruta inexistente muestra "No encontrado"', async () => {
    await signIn('productor.demo')
    renderApp('/no-existe')
    expect(await screen.findByRole('heading', { name: 'No encontrado' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ir a mis organizaciones' })).toHaveAttribute('href', '/organizaciones')
  })

  it('una ruta inexistente dentro de la organización ofrece volver al inicio', async () => {
    await signIn('productor.demo')
    renderApp('/o/org-1/no-existe')
    expect(await screen.findByRole('heading', { name: 'No encontrado' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Volver al inicio' })).toHaveAttribute('href', '/o/org-1')
  })
})

describe('saneamiento de ?volver=', () => {
  it.each([
    ['/o/org-1', '/o/org-1'],
    ['/organizaciones', '/organizaciones'],
    ['/o/org-1/ventas?x=1', '/o/org-1/ventas?x=1'],
    ['https://ejemplo.com', null],
    ['//ejemplo.com/o/x', null],
    ['/\\ejemplo.com', null],
    ['/iniciar-sesion', null],
    ['javascript:alert(1)', null],
    ['', null],
  ])('%s → %s', (input, expected) => {
    expect(safeReturnPath(input)).toBe(expected)
  })
})

describe('sesión vencida', () => {
  it('un 401 en una consulta lleva a iniciar sesión recordando la ruta', async () => {
    await signIn('productor.demo')
    const { router } = renderApp('/o/org-1/cuenta')
    await screen.findByRole('heading', { name: 'Tu cuenta' })
    // La sesión vence en el servidor: la siguiente consulta responde 401.
    await fetch('/api/v1/identity/csrf')
      .then((response) => response.json())
      .then(({ token }: { token: string }) => fetch('/api/v1/identity/logout', { method: 'POST', headers: { 'X-CSRF-Token': token } }))
    await router.navigate('/o/org-1/miembros')
    await waitFor(() => expect(router.state.location.pathname).toBe('/iniciar-sesion'))
    expect(router.state.location.search).toContain(encodeURIComponent('/o/org-1/miembros'))
  })
})
