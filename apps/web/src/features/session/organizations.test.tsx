import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { renderApp } from '../../test/renderApp.tsx'
import { setupMockApi, signIn } from '../../test/mockApi.ts'

setupMockApi('all')

describe('selector de organización', () => {
  it('con varias organizaciones muestra una tarjeta por organización con su rol en español', async () => {
    await signIn('productor.demo')
    renderApp('/organizaciones')
    const list = await screen.findByRole('list', { name: 'Organizaciones' })
    expect(within(list).getByRole('button', { name: /Finca Los Pinos.*Rol: Administrador/ })).toBeInTheDocument()
    expect(within(list).getByRole('button', { name: /Cooperativa del Valle.*Rol: Miembro/ })).toBeInTheDocument()
  })

  it('con una sola organización abre su inicio sin paso intermedio', async () => {
    await signIn('administrador.demo')
    const { router } = renderApp('/organizaciones')
    await waitFor(() => expect(router.state.location.pathname).toBe('/o/org-2'))
  })

  it('sin organizaciones explica la invitación y ofrece cerrar sesión, sin "Crear organización"', async () => {
    await signIn('sin-organizaciones.demo')
    renderApp('/organizaciones')
    expect(await screen.findByRole('heading', { name: 'Sin organizaciones' })).toBeInTheDocument()
    expect(screen.getByText(/pide a quien administra la organización/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cerrar sesión' })).toBeInTheDocument()
    expect(screen.queryByText(/Crear organización/)).toBeNull()
  })
})

describe('guarda y cambio de organización', () => {
  it('una organización ajena muestra "No encontrado o sin acceso" con "Cambiar de organización"', async () => {
    await signIn('administrador.demo')
    renderApp('/o/org-1/cuenta')
    expect(await screen.findByRole('heading', { name: 'No encontrado o sin acceso' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Cambiar de organización' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Reintentar' })).toBeNull()
  })

  it('recargar el inicio de org-1 vuelve a org-1 sin pasar por el selector', async () => {
    await signIn('productor.demo')
    const { router } = renderApp('/o/org-1/cuenta')
    expect(await screen.findByText('Finca Los Pinos', { selector: 'p' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/o/org-1/cuenta')
  })

  it('al cambiar a org-2 desde la barra superior no queda ningún dato de org-1', async () => {
    const user = userEvent.setup()
    await signIn('productor.demo')
    const { router, queryClient } = renderApp('/o/org-1/cuenta')
    await screen.findByText('Finca Los Pinos', { selector: 'p' })

    await user.click(screen.getByRole('link', { name: /Organización.*Finca Los Pinos.*Cambiar de organización/ }))
    await user.click(await screen.findByRole('button', { name: /Cooperativa del Valle/ }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/o/org-2'))
    await screen.findByRole('link', { name: /Organización.*Cooperativa del Valle/ })
    expect(screen.queryByText(/Finca Los Pinos/)).toBeNull()
    expect(queryClient.getQueryCache().findAll({ queryKey: ['org', 'org-1'] })).toHaveLength(0)
  })
})
