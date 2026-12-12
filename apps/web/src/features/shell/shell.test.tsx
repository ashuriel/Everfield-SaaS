import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { saveDraft } from '../../lib/drafts.ts'
import { renderApp } from '../../test/renderApp.tsx'
import { setupMockApi, signIn } from '../../test/mockApi.ts'

setupMockApi('all')

describe('estructura de la aplicación', () => {
  it('marca la sección activa en la barra inferior y en las pestañas', async () => {
    await signIn('productor.demo')
    renderApp('/o/org-1/inventario')
    const bottom = await screen.findByRole('navigation', { name: 'Navegación inferior' })
    expect(within(bottom).getByRole('link', { name: 'Inventario' })).toHaveAttribute('aria-current', 'page')
    expect(within(bottom).getByRole('link', { name: 'Inicio' })).not.toHaveAttribute('aria-current')
    const tabs = screen.getByRole('navigation', { name: 'Navegación principal' })
    expect(within(tabs).getByRole('link', { name: 'Inventario' })).toHaveAttribute('aria-current', 'page')
    expect(within(tabs).queryByRole('link', { name: 'Reportes' })).toBeNull()
  })

  it('las rutas de detalle activan su sección', async () => {
    await signIn('productor.demo')
    renderApp('/o/org-1/ciclos/cycle-platano-2026')
    const bottom = await screen.findByRole('navigation', { name: 'Navegación inferior' })
    expect(within(bottom).getByRole('link', { name: 'Finca' })).toHaveAttribute('aria-current', 'page')
  })

  it('"Registrar" ofrece Labor, Cosecha y Venta', async () => {
    const user = userEvent.setup()
    await signIn('productor.demo')
    renderApp('/o/org-1/cuenta')
    const bottom = await screen.findByRole('navigation', { name: 'Navegación inferior' })
    await user.click(within(bottom).getByRole('button', { name: 'Registrar' }))
    const sheet = await screen.findByRole('dialog', { name: '¿Qué quieres registrar?' })
    expect(within(sheet).getByRole('link', { name: /Labor/ })).toHaveAttribute('href', '/o/org-1/registrar/labor')
    expect(within(sheet).getByRole('link', { name: /Cosecha/ })).toHaveAttribute('href', '/o/org-1/registrar/cosecha')
    expect(within(sheet).getByRole('link', { name: /Venta/ })).toHaveAttribute('href', '/o/org-1/ventas/nueva')
  })

  it('"Miembros" aparece en Cuenta con rol admin y no con rol member', async () => {
    await signIn('productor.demo')
    const first = renderApp('/o/org-1/cuenta')
    expect(await screen.findByRole('link', { name: 'Miembros' })).toHaveAttribute('href', '/o/org-1/miembros')
    first.unmount()

    renderApp('/o/org-2/cuenta')
    await screen.findByText('Tu rol: Miembro')
    expect(screen.queryByRole('link', { name: 'Miembros' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Cambiar de organización' })).toBeInTheDocument()
  })
})

describe('cierre de sesión y conexión', () => {
  it('cerrar sesión no deja consultas en caché ni borradores y lleva a iniciar sesión', async () => {
    const user = userEvent.setup()
    await signIn('productor.demo')
    saveDraft({ userId: 'user-1', organizationId: 'org-1' }, 'cosecha', { produced: '3' })
    const { router, queryClient } = renderApp('/o/org-1/cuenta')
    await user.click(await screen.findByRole('button', { name: 'Cerrar sesión' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/iniciar-sesion'))
    expect(queryClient.getQueryCache().findAll({ queryKey: ['org'] })).toHaveLength(0)
    expect(Object.keys(sessionStorage).filter((key) => key.startsWith('everfield.borrador.'))).toEqual([])
  })

  it('el aviso "Sin conexión" aparece y desaparece con los eventos del navegador', async () => {
    await signIn('productor.demo')
    renderApp('/o/org-1/cuenta')
    await screen.findByRole('heading', { name: 'Tu cuenta' })
    const online = vi.spyOn(navigator, 'onLine', 'get')
    online.mockReturnValue(false)
    act(() => {
      window.dispatchEvent(new Event('offline'))
    })
    expect(screen.getByText('Sin conexión.')).toBeInTheDocument()
    online.mockReturnValue(true)
    act(() => {
      window.dispatchEvent(new Event('online'))
    })
    expect(screen.queryByText('Sin conexión.')).toBeNull()
  })
})
